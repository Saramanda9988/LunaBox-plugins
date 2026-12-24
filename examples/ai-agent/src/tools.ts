// 交给 AI 的工具：查询与整理游戏库、刮削网页、按元数据入库、执行命令。
// 工具抛出的异常会被 pi 当作 isError 的工具结果交回模型，所以这里出错直接 throw。
import type { Context, Game, GameMetadataSource, GamePatch, MetadataUpdateField } from 'lunabox';
import {
  captureDeletedGame,
  captureGameBeforePatch,
  captureGameMetadataSnapshot,
  newMutationId,
  type DeletedGameSnapshot,
  type UndoMutation,
} from './undo';

export interface ToolResult {
  content: Array<{ type: 'text'; text: string }>;
  details: unknown;
}

export interface LibraryTool {
  name: string;
  /** 界面上显示的工具名与图标（宿主内置的 MDI 图标） */
  label: string;
  icon: string;
  description: string;
  parameters: Record<string, unknown>;
  execute: (toolCallId: string, params: any, signal?: AbortSignal) => Promise<ToolResult>;
}

const MAX_RESULT_CHARS = 20000;

export function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  return text.slice(0, max) + `\n…（已截断，共 ${text.length} 字符）`;
}

function ok(data: unknown): ToolResult {
  const text = typeof data === 'string' ? data : JSON.stringify(data, null, 1);
  return { content: [{ type: 'text', text: clip(text ?? 'null', MAX_RESULT_CHARS) }], details: data };
}

const STATUS_VALUES = ['not_started', 'want_to_play', 'playing', 'completed', 'on_hold', 'dropped'];
const METADATA_UPDATE_FIELDS: MetadataUpdateField[] = [
  'name',
  'aliases',
  'cover',
  'company',
  'summary',
  'rating',
  'release_date',
  'tags',
];
export const STATUS_LABELS: Record<string, string> = {
  not_started: '未开始',
  want_to_play: '想玩',
  playing: '游玩中',
  completed: '已通关',
  on_hold: '搁置',
  dropped: '弃坑',
};

function asArray<T>(v: unknown): T[] {
  return Array.isArray(v) ? (v as T[]) : [];
}

/** 发给模型的游戏摘要：去掉封面路径、时间戳等噪音，节省上下文 */
function brief(g: Game) {
  const primarySource = g.source_type ? `${g.source_type}:${g.source_id || ''}` : undefined;
  const linkedSources = asArray<GameMetadataSource>(g.metadata_sources)
    .filter((s) => s?.source_type && s?.source_id)
    .map((s) => `${s.source_type}:${s.source_id}`);
  const showSources =
    linkedSources.length > 1 || (linkedSources.length === 1 && linkedSources[0] !== primarySource);
  return {
    id: g.id,
    name: g.name,
    aliases: g.aliases?.length ? g.aliases : undefined,
    company: g.company || undefined,
    status: g.status,
    rating: g.rating || undefined,
    release_date: g.release_date || undefined,
    path: g.path || undefined,
    source: primarySource,
    metadata_sources: showSources ? linkedSources : undefined,
    last_played_at: g.last_played_at || undefined,
  };
}

const str = (description: string) => ({ type: 'string', description });
const num = (description: string) => ({ type: 'number', description });
const strArray = (description: string) => ({ type: 'array', items: { type: 'string' }, description });

const GAME_FIELDS = {
  name: str('游戏名称'),
  aliases: strArray('别名列表'),
  company: str('开发商 / 品牌'),
  summary: str('简介'),
  rating: num('评分，10 分制'),
  release_date: str('发售日期，如 2024-05-31'),
  status: { type: 'string', enum: STATUS_VALUES, description: '游玩状态' },
  path: str('启动程序的完整路径'),
  game_directory: str('游戏根目录'),
  save_path: str('存档目录'),
  process_name: str('实际游戏进程名（启动器与游戏进程不同时）'),
  launch_mode: { type: 'string', enum: ['normal', 'admin', 'steam', 'compatibility'], description: '启动方式' },
  use_locale_emulator: { type: 'boolean', description: '是否用 Locale Emulator 转区启动' },
  use_magpie: { type: 'boolean', description: '是否用 Magpie 缩放' },
  is_nsfw: { type: 'boolean', description: '是否为 NSFW' },
  cover_url: str('封面图片地址（http/https）'),
};

/** 元数据结果的字段在 Go 侧没有 json tag，大小写两种都兼容 */
function pickMeta(r: any) {
  const game = r?.Game ?? r?.game ?? {};
  const tags = (r?.Tags ?? r?.tags ?? []).map((t: any) => t?.Name ?? t?.name).filter(Boolean);
  return { source: r?.Source ?? r?.source ?? game.source_type, game, tags };
}

export interface ToolApproval {
  callId: string;
  kind: 'library' | 'category' | 'delete' | 'command';
  title: string;
  detail: string;
  reason?: string;
  cwd?: string;
}

export function createTools(
  ctx: Context,
  fullAccess: boolean,
  request: (item: ToolApproval) => Promise<boolean>,
  onMutation?: (mutation: UndoMutation) => void,
): LibraryTool[] {
  const record = (m: UndoMutation) => {
    try {
      onMutation?.(m);
    } catch {
      /* ignore observer errors */
    }
  };
  async function confirm(item: ToolApproval) {
    if (fullAccess) return;
    const allowed = await request(item);
    if (!allowed) throw new Error('用户拒绝了这个操作。不要重试，请询问用户接下来怎么做。');
  }

  async function getGame(id: string) {
    const game = await ctx.games.get(id);
    if (!game || !game.id) throw new Error(`找不到游戏 ${id}`);
    return game;
  }

  const describePatch = (patch: Record<string, unknown>) =>
    Object.entries(patch)
      .map(([k, v]) => `${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`)
      .join('\n');

  return [
    {
      name: 'search_games',
      label: '搜索游戏库',
      icon: 'magnify',
      description: '在本地游戏库中按关键字、状态、标签或元数据来源筛选游戏，返回精简信息（含 id 与 source）。不传筛选条件时按最近游玩排序列出。',
      parameters: {
        type: 'object',
        properties: {
          query: str('名称 / 别名 / 开发商关键字'),
          status: { type: 'string', enum: STATUS_VALUES, description: '只看某个游玩状态' },
          tag: str('只看带有该标签的游戏'),
          source: str('按元数据来源筛选，如 bangumi、vndb、ymgal、dlsite、steam、local 等'),
          exclude_source: { type: 'boolean', description: '与 source 配合使用，为 true 时排除该来源的游戏' },
          limit: num('返回条数，默认 20，最多 100'),
          offset: num('分页偏移'),
        },
      },
      async execute(_id, p) {
        const limit = Math.min(Math.max(Number(p.limit) || 20, 1), 100);
        const source = typeof p.source === 'string' ? p.source.trim().toLowerCase() : '';
        const res = await ctx.games.list({
          search_query: p.query || '',
          status: p.status || undefined,
          tags: p.tag ? [p.tag] : undefined,
          metadata_source: source || undefined,
          exclude_metadata_source: source && p.exclude_source ? true : undefined,
          limit,
          offset: Number(p.offset) || 0,
        });
        return ok({ total: res?.total ?? 0, games: asArray<Game>(res?.games).map(brief) });
      },
    },
    {
      name: 'get_game',
      label: '查看游戏详情',
      icon: 'gamepad-variant-outline',
      description: '读取一个游戏的完整信息：基本字段、关联元数据来源、标签、所在收藏夹、游玩记录汇总、进度与评价。',
      parameters: { type: 'object', properties: { id: str('游戏 id') }, required: ['id'] },
      async execute(_id, p) {
        const game = await getGame(p.id);
        const [rawTags, rawCategories, rawSources, rawSessions, progress, review] = await Promise.all([
          ctx.games.tags?.list ? ctx.games.tags.list(game.id).catch(() => []) : Promise.resolve([]),
          ctx.categories?.listByGame ? ctx.categories.listByGame(game.id).catch(() => []) : Promise.resolve([]),
          ctx.games.sources?.list ? ctx.games.sources.list(game.id).catch(() => []) : Promise.resolve(game.metadata_sources || []),
          ctx.games.sessions?.list ? ctx.games.sessions.list(game.id).catch(() => []) : Promise.resolve([]),
          ctx.games.progress?.get ? ctx.games.progress.get(game.id).catch(() => null) : Promise.resolve(null),
          ctx.games.review?.get ? ctx.games.review.get(game.id).catch(() => null) : Promise.resolve(null),
        ]);
        const tags = asArray<{ name: string; source: string }>(rawTags);
        const categories = asArray<{ id: string; name: string }>(rawCategories);
        const sources = asArray<GameMetadataSource>(rawSources);
        const sessions = asArray<{ duration?: number }>(rawSessions);
        const totalSeconds = sessions.reduce((n, s) => n + (Number(s?.duration) || 0), 0);
        return ok({
          ...game,
          cover_url: undefined,
          metadata_sources: sources
            .filter((s) => s?.source_type && s?.source_id)
            .map((s) => ({ source: s.source_type, source_id: s.source_id })),
          tags: tags.map((t) => (t.source === 'user' ? t.name : `${t.name}（${t.source}）`)),
          categories: categories.map((c) => ({ id: c.id, name: c.name })),
          play: { sessions: sessions.length, total_hours: Math.round((totalSeconds / 3600) * 10) / 10 },
          progress,
          review,
        });
      },
    },
    {
      name: 'update_game',
      label: '修改游戏',
      icon: 'pencil-outline',
      description: '修改一个游戏的字段，只传需要修改的字段。如需绑定/切换元数据来源或重新拉取元数据，请使用 update_game_metadata。',
      parameters: {
        type: 'object',
        properties: { id: str('游戏 id'), patch: { type: 'object', properties: GAME_FIELDS, description: '要修改的字段' } },
        required: ['id', 'patch'],
      },
      async execute(callId, p) {
        const game = await getGame(p.id);
        const patch = (p.patch || {}) as GamePatch;
        if (!Object.keys(patch).length) throw new Error('patch 为空');
        await confirm({ callId, kind: 'library', title: `允许修改《${game.name}》吗？`, detail: describePatch(patch as Record<string, unknown>) });
        const before = captureGameBeforePatch(game, patch);
        const updated = await ctx.games.update(game.id, patch);
        record({
          id: newMutationId(),
          callId,
          kind: 'update_game',
          reversible: true,
          summary: `修改《${game.name}》(${Object.keys(patch).join(', ')})`,
          gameId: game.id,
          gameName: game.name,
          before,
          after: JSON.parse(JSON.stringify(patch)),
          at: Date.now(),
        });
        return ok(brief(updated));
      },
    },
    {
      name: 'create_game',
      label: '添加游戏',
      icon: 'plus-circle-outline',
      description:
        '手动把一个游戏加入游戏库（例如根据 web_fetch 从官网整理出的信息）。能在元数据源中找到时优先用 add_game_from_metadata。',
      parameters: {
        type: 'object',
        properties: {
          ...GAME_FIELDS,
          tags: strArray('用户标签'),
          category_ids: strArray('加入的收藏夹 id'),
        },
        required: ['name'],
      },
      async execute(callId, p) {
        const { cover_url, ...input } = p;
        await confirm({ callId, kind: 'library', title: `允许将《${p.name}》添加到游戏库吗？`, detail: describePatch(p) });
        const game = await ctx.games.create(input);
        record({
          id: newMutationId(),
          callId,
          kind: 'create_game',
          reversible: true,
          summary: `添加《${game.name || p.name}》`,
          gameId: game.id,
          gameName: game.name || String(p.name),
          at: Date.now(),
        });
        let cover = '';
        if (typeof cover_url === 'string' && /^https?:\/\//.test(cover_url)) {
          cover = await ctx.games.setCoverFromURL(game.id, cover_url).catch((e) => `封面下载失败：${e?.message || e}`);
        }
        return ok({ created: brief(game), cover: cover || undefined });
      },
    },
    {
      name: 'delete_games',
      label: '删除游戏',
      icon: 'delete-outline',
      description: '从游戏库删除游戏（只删除记录，不删除硬盘上的文件）。',
      parameters: { type: 'object', properties: { ids: strArray('游戏 id 列表') }, required: ['ids'] },
      async execute(callId, p) {
        const ids: string[] = (p.ids || []).filter(Boolean);
        if (!ids.length) throw new Error('ids 为空');
        const names = await Promise.all(ids.map((id) => ctx.games.get(id).then((g) => g.name, () => id)));
        await confirm({
          callId, kind: 'delete', title: `允许删除 ${ids.length} 个游戏的记录和游玩数据吗？`,
          reason: '游戏文件会保留在硬盘上。', detail: names.map(n => `· ${n}`).join('\n'),
        });
        const snapshots = (await Promise.all(ids.map((id) => captureDeletedGame(ctx, id)))).filter(
          (s): s is DeletedGameSnapshot => !!s,
        );
        const deleted = await ctx.games.batchDelete(ids);
        if (snapshots.length) {
          record({
            id: newMutationId(),
            callId,
            kind: 'delete_games',
            reversible: true,
            summary: `删除 ${snapshots.length} 个游戏：${snapshots.slice(0, 2).map((s) => s.input.name).join('、')}${snapshots.length > 2 ? ' 等' : ''}`,
            games: snapshots,
            at: Date.now(),
          });
        }
        return ok(deleted);
      },
    },
    {
      name: 'set_game_tags',
      label: '设置标签',
      icon: 'tag-edit-outline',
      description: '把一个游戏的用户标签设为给定列表（覆盖原有用户标签，刮削来的标签不受影响）。',
      parameters: {
        type: 'object',
        properties: { id: str('游戏 id'), tags: strArray('完整的用户标签列表') },
        required: ['id', 'tags'],
      },
      async execute(callId, p) {
        const game = await getGame(p.id);
        await confirm({
          callId, kind: 'library', title: `允许更新《${game.name}》的标签吗？`,
          detail: (p.tags || []).join('、') || '清空用户标签',
        });
        const prevList = typeof ctx.games.tags?.list === 'function' ? await ctx.games.tags.list(game.id).catch(() => []) : [];
        const before = asArray<{ source?: string; name?: string }>(prevList)
          .filter((t) => t.source === 'user' && t.name)
          .map((t) => String(t.name));
        const tags = await ctx.games.setTags(game.id, p.tags || []);
        const after = asArray<{ source?: string; name?: string }>(tags)
          .filter((t) => t.source === 'user' && t.name)
          .map((t) => String(t.name));
        record({
          id: newMutationId(),
          callId,
          kind: 'set_game_tags',
          reversible: true,
          summary: `修改《${game.name}》标签`,
          gameId: game.id,
          gameName: game.name,
          before,
          after,
          at: Date.now(),
        });
        return ok(after);
      },
    },
    {
      name: 'list_categories',
      label: '列出收藏夹',
      icon: 'folder-multiple',
      description: '列出所有收藏夹（含 id 与游戏数量）。',
      parameters: { type: 'object', properties: {} },
      async execute() {
        const cats = asArray<{ id: string; name: string; emoji?: string; game_count?: number; is_system?: boolean }>(
          await ctx.categories.list(),
        );
        return ok(cats.map((c) => ({ id: c.id, name: c.name, emoji: c.emoji, games: c.game_count, system: c.is_system || undefined })));
      },
    },
    {
      name: 'organize_category',
      label: '整理收藏夹',
      icon: 'folder-plus-outline',
      description: '新建收藏夹，或把游戏加入 / 移出收藏夹。action=create 时传 name；add / remove 时传 category_id 与 game_ids。',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['create', 'add', 'remove'] },
          name: str('新收藏夹名称（create）'),
          emoji: str('新收藏夹的 emoji（create，可选）'),
          category_id: str('收藏夹 id（add / remove）'),
          game_ids: strArray('游戏 id 列表（add / remove）'),
        },
        required: ['action'],
      },
      async execute(callId, p) {
        if (p.action === 'create') {
          if (!p.name) throw new Error('缺少 name');
          await confirm({ callId, kind: 'category', title: '允许新建收藏夹吗？', detail: `${p.emoji || ''} ${p.name}`.trim() });
          const created = await ctx.categories.create({ name: p.name, emoji: p.emoji });
          if (created?.id) {
            record({
              id: newMutationId(),
              callId,
              kind: 'create_category',
              reversible: true,
              summary: `新建收藏夹「${created.name || p.name}」`,
              categoryId: created.id,
              categoryName: created.name || String(p.name),
              at: Date.now(),
            });
          }
          return ok(created);
        }
        const ids: string[] = (p.game_ids || []).filter(Boolean);
        if (!p.category_id || !ids.length) throw new Error('缺少 category_id 或 game_ids');
        const cat = await ctx.categories.get(p.category_id);
        const verb = p.action === 'remove' ? '移出' : '加入';
        await confirm({
          callId, kind: 'category', title: `允许将 ${ids.length} 个游戏${verb}「${cat.name}」吗？`, detail: ids.join('\n'),
        });
        let effectiveIds = ids;
        if (typeof ctx.categories.games === 'function') {
          const existing = await ctx.categories.games(cat.id).catch(() => null);
          if (Array.isArray(existing)) {
            const inCat = new Set(existing.map((g) => g.id));
            effectiveIds = p.action === 'add' ? ids.filter((id) => !inCat.has(id)) : ids.filter((id) => inCat.has(id));
          }
        }
        if (p.action === 'remove') await ctx.categories.removeGames(cat.id, ids);
        else await ctx.categories.addGames(cat.id, ids);
        if (effectiveIds.length) {
          record({
            id: newMutationId(),
            callId,
            kind: 'category_membership',
            reversible: true,
            summary: `将 ${effectiveIds.length} 个游戏${verb}「${cat.name}」`,
            categoryId: cat.id,
            categoryName: cat.name,
            action: p.action === 'remove' ? 'remove' : 'add',
            gameIds: effectiveIds,
            at: Date.now(),
          });
        }
        return ok({ category: cat.name, [p.action === 'remove' ? 'removed' : 'added']: ids.length });
      },
    },
    {
      name: 'search_metadata',
      label: '搜索元数据',
      icon: 'database-search',
      description: '按游戏名在已配置的元数据源（Bangumi、VNDB 等）中搜索，返回候选条目（source + source_id）。可传 source 只查指定元数据源。',
      parameters: {
        type: 'object',
        properties: {
          name: str('游戏名'),
          source: str('只看指定元数据源的结果，如 vndb、bangumi、ymgal、dlsite、steam 等（可选）'),
          limit: num('返回条数，默认 10，最多 20'),
        },
        required: ['name'],
      },
      async execute(_id, p) {
        const source = typeof p.source === 'string' ? p.source.trim().toLowerCase() : '';
        const limit = Math.min(Math.max(Number(p.limit) || 10, 1), 20);
        const rawResults = await ctx.metadata.search(p.name, source ? { source } : undefined);
        const mapped = asArray<unknown>(rawResults).map(pickMeta);
        const filtered = source
          ? mapped.filter((m) => String(m.source || '').trim().toLowerCase() === source)
          : mapped;
        return ok(
          filtered.slice(0, limit).map((m) => ({
            source: m.source,
            source_id: m.game.source_id,
            name: m.game.name,
            company: m.game.company || undefined,
            release_date: m.game.release_date || undefined,
            summary: clip(String(m.game.summary || ''), 200) || undefined,
          })),
        );
      },
    },
    {
      name: 'update_game_metadata',
      label: '更新元数据来源',
      icon: 'database-sync-outline',
      description:
        '为已有游戏绑定/切换元数据来源、设为默认来源、移除旧来源，或从远端重新拉取元数据。保留原有游玩记录、用户标签、收藏夹、进度、评价与启动路径（切源不要删除再重建）。',
      parameters: {
        type: 'object',
        properties: {
          id: str('游戏 id'),
          source: str('要绑定、切换或刷新的元数据源，如 vndb、bangumi、ymgal、dlsite、steam'),
          source_id: str('该元数据源对应的条目 id（如 v17、12345）；传入时会绑定或更新该来源'),
          set_default: { type: 'boolean', description: '是否将 source 设为默认元数据源（传入 source + source_id 时默认 true）' },
          refresh: {
            type: 'boolean',
            description: '是否立即从远端拉取并更新游戏元数据（默认：传入 source 或仅刷新时为 true；仅移除旧来源时为 false）',
          },
          fields: {
            type: 'array',
            items: { type: 'string', enum: METADATA_UPDATE_FIELDS },
            description: 'refresh=true 时仅更新指定字段；省略时更新全部元数据字段',
          },
          remove_sources: strArray('要移除的旧元数据源列表，例如从 Bangumi 换成 VNDB 时传 ["bangumi"]'),
        },
        required: ['id'],
      },
      async execute(callId, p) {
        const game = await getGame(p.id);
        const source = typeof p.source === 'string' ? p.source.trim().toLowerCase() : '';
        const sourceId = typeof p.source_id === 'string' ? p.source_id.trim() : '';
        if (sourceId && !source) throw new Error('传入 source_id 时必须同时指定 source');
        if (p.set_default === true && !source) throw new Error('set_default=true 时必须指定 source');

        const removeSources = Array.from(
          new Set(
            asArray<string>(p.remove_sources)
              .map((s) => String(s || '').trim().toLowerCase())
              .filter((s) => s && s !== source),
          ),
        );
        const fields = asArray<string>(p.fields)
          .map((f) => String(f || '').trim())
          .filter((f): f is MetadataUpdateField => (METADATA_UPDATE_FIELDS as string[]).includes(f));

        const shouldSetDefault = Boolean(source && (p.set_default ?? Boolean(sourceId)));
        const shouldRefresh = p.refresh !== undefined ? Boolean(p.refresh) : Boolean(source || !removeSources.length);
        if (!sourceId && !shouldSetDefault && !shouldRefresh && !removeSources.length) {
          throw new Error('未指定任何元数据操作');
        }
        if (shouldRefresh && game.metadata_locked) {
          throw new Error('游戏元数据已锁定（metadata_locked=true），请先解锁，或传 refresh=false 仅切换来源');
        }

        const detailLines: string[] = [];
        if (source && sourceId) detailLines.push(`绑定来源 · ${source}:${sourceId}`);
        else if (source) detailLines.push(`目标来源 · ${source}`);
        if (shouldSetDefault) detailLines.push(`设为默认来源 · ${source}`);
        if (shouldRefresh) {
          detailLines.push(fields.length ? `刷新字段 · ${fields.join(', ')}` : '刷新全部远端元数据（保留游玩记录与用户标签）');
        }
        if (removeSources.length) detailLines.push(`移除旧来源 · ${removeSources.join(', ')}`);

        const detail = detailLines.join('\n');
        await confirm({
          callId,
          kind: 'library',
          title: `允许更新《${game.name}》的元数据吗？`,
          detail,
        });

        const snap = await captureGameMetadataSnapshot(ctx, game);

        if (source && sourceId) {
          await ctx.games.sources.upsert(game.id, source, sourceId);
        }
        if (shouldSetDefault) {
          await ctx.games.sources.setDefault(game.id, source);
        }
        if (shouldRefresh) {
          // 设为默认来源且指定 fields 时省略 source，兼容旧版宿主同时传 source + fields 会忽略 fields 的行为
          const refreshOpts: { source?: string; fields?: MetadataUpdateField[] } = {};
          if (source && !(shouldSetDefault && fields.length > 0)) refreshOpts.source = source;
          if (fields.length > 0) refreshOpts.fields = fields;
          await ctx.games.refreshMetadata(game.id, Object.keys(refreshOpts).length ? refreshOpts : undefined);
        }

        const removed: string[] = [];
        if (removeSources.length && ctx.games.sources?.remove) {
          const curRaw = ctx.games.sources.list ? await ctx.games.sources.list(game.id).catch(() => []) : [];
          const curSet = new Set(
            asArray<GameMetadataSource>(curRaw).map((s) => String(s?.source_type || '').trim().toLowerCase()),
          );
          for (const oldSrc of removeSources) {
            if (curSet.size > 0 && !curSet.has(oldSrc)) continue;
            try {
              await ctx.games.sources.remove(game.id, oldSrc);
              removed.push(oldSrc);
            } catch (err) {
              const msg = err instanceof Error ? err.message : String(err);
              if (!msg.includes('未关联')) throw err;
            }
          }
        }

        const shortAction = source && sourceId ? `${source}:${sourceId}` : source || removeSources.map((s) => `-${s}`).join(', ');
        record({
          id: newMutationId(),
          callId,
          kind: 'update_game_metadata',
          reversible: true,
          summary: `更新《${game.name}》元数据 (${shortAction || '刷新'})`,
          gameId: game.id,
          gameName: game.name,
          detail: shortAction || '刷新元数据',
          ...snap,
          at: Date.now(),
        });

        const [updated, latestSourcesRaw] = await Promise.all([
          ctx.games.get(game.id),
          ctx.games.sources?.list ? ctx.games.sources.list(game.id).catch(() => []) : Promise.resolve([]),
        ]);
        const latestSources = asArray<GameMetadataSource>(latestSourcesRaw)
          .filter((s) => s?.source_type && s?.source_id)
          .map((s) => `${s.source_type}:${s.source_id}`);
        return ok({
          game: brief(updated),
          metadata_sources: latestSources,
          refreshed: shouldRefresh,
          removed_sources: removed.length ? removed : undefined,
        });
      },
    },
    {
      name: 'add_game_from_metadata',
      label: '按元数据入库',
      icon: 'database-plus-outline',
      description: '用元数据源的条目（search_metadata 得到的 source + source_id）创建游戏，自动带上简介、封面与关联。',
      parameters: {
        type: 'object',
        properties: {
          source: str('元数据源，如 bangumi、vndb'),
          source_id: str('条目 id'),
          path: str('本地启动程序路径（可选）'),
          status: { type: 'string', enum: STATUS_VALUES, description: '游玩状态（可选）' },
        },
        required: ['source', 'source_id'],
      },
      async execute(callId, p) {
        const m = pickMeta(await ctx.metadata.fetch(p.source, p.source_id));
        if (!m.game?.name) throw new Error('元数据源没有返回游戏信息');
        const existing = await ctx.games.findBySource(p.source, p.source_id);
        if (existing) return ok({ already_in_library: brief(existing) });
        await confirm({
          callId, kind: 'library', title: `允许将《${m.game.name}》添加到游戏库吗？`,
          detail: `来源 · ${p.source} · ${p.source_id}\n开发商 · ${m.game.company || '—'}`,
        });
        const fields: Record<string, unknown> = {};
        for (const k of ['name', 'aliases', 'company', 'summary', 'rating', 'release_date']) {
          if (m.game[k] !== undefined && m.game[k] !== '') fields[k] = m.game[k];
        }
        const game = await ctx.games.create({
          ...(fields as GamePatch),
          name: String(m.game.name),
          path: p.path || undefined,
          status: p.status || undefined,
          source_type: p.source,
          source_id: p.source_id,
          metadata_sources: [{ source: p.source, source_id: p.source_id }],
        });
        record({
          id: newMutationId(),
          callId,
          kind: 'create_game',
          reversible: true,
          summary: `添加《${game.name || m.game.name}》`,
          gameId: game.id,
          gameName: game.name || String(m.game.name),
          at: Date.now(),
        });
        if (/^https?:\/\//.test(String(m.game.cover_url || ''))) {
          await ctx.games.setCoverFromURL(game.id, m.game.cover_url).catch(() => undefined);
        }
        return ok({ created: brief(game), tags_from_source: m.tags.slice(0, 15) });
      },
    },
    {
      name: 'web_fetch',
      label: '读取网页',
      icon: 'web',
      description:
        '抓取网页并提取标题、描述、封面候选图与正文文本，用于从游戏官网或资料站整理信息。可用 CSS selector 只取页面的一部分。',
      parameters: {
        type: 'object',
        properties: {
          url: str('http/https 网址'),
          selector: str('只提取匹配该 CSS 选择器的部分（可选）'),
          max_chars: num('正文最多返回多少字符，默认 12000'),
        },
        required: ['url'],
      },
      async execute(_id, p, signal) {
        const url = String(p.url || '');
        if (!/^https?:\/\//i.test(url)) throw new Error('只支持 http/https 网址');
        const res = await fetch(url, {
          headers: { Accept: 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8' },
          signal,
        });
        const type = res.headers.get('content-type') || '';
        const body = await res.text();
        const maxChars = Math.min(Math.max(Number(p.max_chars) || 12000, 500), 60000);
        if (!/html/i.test(type) && !/^\s*</.test(body)) {
          return ok({ url: res.url || url, status: res.status, content_type: type, text: clip(body, maxChars) });
        }
        const cleaned = body
          .replace(/<(script|style|noscript|svg|template|iframe)\b[\s\S]*?<\/\1>/gi, ' ')
          .replace(/<!--[\s\S]*?-->/g, ' ')
          .replace(/<(br|hr)\b[^>]*>/gi, '\n')
          .replace(/<\/(p|div|li|h[1-6]|tr|section|article|dd|dt|table|ul|ol)>/gi, '$&\n');
        const doc = ctx.html.parse(cleaned);
        const meta = (sel: string) => doc.select(sel).first().attr('content') || '';
        const abs = (src: string) => {
          try {
            return new URL(src, res.url || url).href;
          } catch {
            return src;
          }
        };
        const root = p.selector ? doc.select(p.selector) : doc.select('body');
        const text = (root.length() ? root.text() : doc.text())
          .replace(/[ \t\f\v ]+/g, ' ')
          .replace(/\s*\n\s*/g, '\n')
          .replace(/\n{3,}/g, '\n\n')
          .trim();
        const images = doc
          .select('img')
          .map((el) => el.attr('src') || el.attr('data-src') || '')
          .filter((s) => s && !s.startsWith('data:'))
          .slice(0, 15)
          .map(abs);
        const ogImage = meta('meta[property="og:image"]');
        return ok({
          url: res.url || url,
          status: res.status,
          title: doc.select('title').first().text().trim(),
          description: meta('meta[name="description"]') || meta('meta[property="og:description"]') || undefined,
          og_image: ogImage ? abs(ogImage) : undefined,
          images: images.length ? images : undefined,
          text: clip(text, maxChars),
        });
      },
    },
    {
      name: 'run_command',
      label: '执行命令',
      icon: 'console-line',
      description:
        `在用户电脑上执行一条命令（${ctx.process.platform === 'windows' ? 'Windows cmd.exe' : '/bin/sh'}），返回退出码与输出。仅用于非破坏性操作。`,
      parameters: {
        type: 'object',
        properties: {
          command: str('完整的命令行'),
          cwd: str('工作目录（可选）'),
          reason: str('向用户说明为什么要执行这条命令'),
        },
        required: ['command', 'reason'],
      },
      async execute(callId, p) {
        await confirm({
          callId, kind: 'command', title: '允许在本机执行这条命令吗？',
          detail: p.command, reason: p.reason, cwd: p.cwd,
        });
        const r = await ctx.process.exec(p.command, { shell: true, cwd: p.cwd || undefined, timeout: 120000 });
        record({
          id: newMutationId(),
          callId,
          kind: 'run_command',
          reversible: false,
          summary: clip(String(p.command || '').split('\n')[0], 80),
          command: String(p.command || ''),
          cwd: p.cwd || undefined,
          exitCode: r.code,
          at: Date.now(),
        });
        return ok({
          code: r.code,
          timed_out: r.timedOut || undefined,
          stdout: clip(r.stdout, 12000),
          stderr: r.stderr ? clip(r.stderr, 4000) : undefined,
        });
      },
    },
  ];
}
