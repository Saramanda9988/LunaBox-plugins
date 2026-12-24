// 工具写操作的逆操作日志与倒序回退引擎：记录游戏库变更快照并在撤回时还原。
import type { Context, Game, GameCreateInput, GamePatch, GameProgress, GameReview } from 'lunabox';

export interface DeletedGameSnapshot {
  input: GameCreateInput;
  coverUrl?: string;
  sessions?: Array<{ start_time: string; duration: number }>;
  progress?: GameProgress | null;
  review?: GameReview | null;
}

export type UndoMutation =
  | {
      id: string;
      callId: string;
      kind: 'update_game';
      reversible: true;
      summary: string;
      gameId: string;
      gameName: string;
      before: GamePatch;
      after: GamePatch;
      at: number;
    }
  | {
      id: string;
      callId: string;
      kind: 'update_game_metadata';
      reversible: true;
      summary: string;
      gameId: string;
      gameName: string;
      detail: string;
      beforeGame: GamePatch;
      beforeCoverUrl?: string;
      beforeSources: Array<{ source_type: string; source_id: string }>;
      beforeDefaultSource?: string;
      at: number;
    }
  | {
      id: string;
      callId: string;
      kind: 'create_game';
      reversible: true;
      summary: string;
      gameId: string;
      gameName: string;
      at: number;
    }
  | {
      id: string;
      callId: string;
      kind: 'delete_games';
      reversible: true;
      summary: string;
      games: DeletedGameSnapshot[];
      at: number;
    }
  | {
      id: string;
      callId: string;
      kind: 'set_game_tags';
      reversible: true;
      summary: string;
      gameId: string;
      gameName: string;
      before: string[];
      after: string[];
      at: number;
    }
  | {
      id: string;
      callId: string;
      kind: 'create_category';
      reversible: true;
      summary: string;
      categoryId: string;
      categoryName: string;
      at: number;
    }
  | {
      id: string;
      callId: string;
      kind: 'category_membership';
      reversible: true;
      summary: string;
      categoryId: string;
      categoryName: string;
      action: 'add' | 'remove';
      gameIds: string[];
      at: number;
    }
  | {
      id: string;
      callId: string;
      kind: 'run_command';
      reversible: false;
      summary: string;
      command: string;
      cwd?: string;
      exitCode?: number;
      at: number;
    };

export interface RevertReport {
  reverted: number;
  failed: number;
  irreversible: number;
  errors: string[];
}

const WRITABLE_GAME_FIELDS: ReadonlyArray<keyof GamePatch> = [
  'name',
  'aliases',
  'cover_url',
  'company',
  'summary',
  'rating',
  'release_date',
  'path',
  'game_directory',
  'save_path',
  'process_name',
  'wine_runner',
  'wine_args',
  'wine_prefix',
  'launch_mode',
  'steam_launch_options',
  'status',
  'source_type',
  'source_id',
  'use_locale_emulator',
  'use_magpie',
  'is_nsfw',
  'metadata_locked',
];

const WRITABLE_SET = new Set<string>(WRITABLE_GAME_FIELDS);
const BOOL_FIELDS = new Set<string>(['use_locale_emulator', 'use_magpie', 'is_nsfw', 'metadata_locked']);
const NUM_FIELDS = new Set<string>(['rating']);
const ARRAY_FIELDS = new Set<string>(['aliases']);

let undoSeq = 0;
export const newMutationId = () => `mut-${Date.now().toString(36)}-${(undoSeq++).toString(36)}`;

function cloneValue<T>(v: T): T {
  return v === undefined ? v : JSON.parse(JSON.stringify(v));
}

function defaultFieldValue(key: string): unknown {
  if (ARRAY_FIELDS.has(key)) return [];
  if (BOOL_FIELDS.has(key)) return false;
  if (NUM_FIELDS.has(key)) return 0;
  return '';
}

const METADATA_SNAPSHOT_FIELDS: ReadonlyArray<keyof GamePatch> = [
  'name',
  'aliases',
  'company',
  'summary',
  'rating',
  'release_date',
  'source_type',
  'source_id',
  'is_nsfw',
];

function asArray<T>(v: unknown): T[] {
  return Array.isArray(v) ? (v as T[]) : [];
}

/** 仅抽取 patch 涉及的字段在修改前的原值，缺失字段按类型补零值以便 JSON 覆盖回滚 */
export function captureGameBeforePatch(game: Game, patch: GamePatch): GamePatch {
  const before: Record<string, unknown> = {};
  const src = game as unknown as Record<string, unknown>;
  for (const key of Object.keys(patch)) {
    if (!WRITABLE_SET.has(key)) continue;
    const prev = src[key];
    before[key] = prev === undefined || prev === null ? defaultFieldValue(key) : cloneValue(prev);
  }
  return before as GamePatch;
}

/** 在修改游戏元数据来源或刷新元数据前捕获快照，用于撤回时恢复原来源与字段 */
export async function captureGameMetadataSnapshot(
  ctx: Context,
  game: Game,
): Promise<{
  beforeGame: GamePatch;
  beforeCoverUrl?: string;
  beforeSources: Array<{ source_type: string; source_id: string }>;
  beforeDefaultSource?: string;
}> {
  const patchMask: Record<string, unknown> = {};
  for (const key of METADATA_SNAPSHOT_FIELDS) patchMask[key] = true;
  const beforeGame = captureGameBeforePatch(game, patchMask as GamePatch);

  const rawSources = ctx.games.sources?.list ? await ctx.games.sources.list(game.id).catch(() => []) : [];
  const beforeSources = asArray<{ source_type?: string; source_id?: string }>(rawSources)
    .filter((s) => s && s.source_type && s.source_id)
    .map((s) => ({ source_type: String(s.source_type), source_id: String(s.source_id) }));

  const beforeCoverUrl =
    typeof game.cover_source_url === 'string' && /^https?:\/\//.test(game.cover_source_url)
      ? game.cover_source_url
      : typeof game.cover_url === 'string' && /^https?:\/\//.test(game.cover_url)
        ? game.cover_url
        : undefined;

  return {
    beforeGame,
    beforeCoverUrl,
    beforeSources,
    beforeDefaultSource: game.source_type ? String(game.source_type) : undefined,
  };
}

/** 在删除游戏前捕获尽可能完整的快照（基本字段、用户标签、收藏夹、元数据源、游玩记录、进度与评价） */
export async function captureDeletedGame(ctx: Context, id: string): Promise<DeletedGameSnapshot | null> {
  let game: Game;
  try {
    game = await ctx.games.get(id);
  } catch {
    return null;
  }
  if (!game || !game.id) return null;

  const [tags, categories, sources, sessions, progress, review] = await Promise.all([
    ctx.games.tags?.list ? ctx.games.tags.list(game.id).catch(() => []) : Promise.resolve([]),
    ctx.categories?.listByGame ? ctx.categories.listByGame(game.id).catch(() => []) : Promise.resolve([]),
    ctx.games.sources?.list ? ctx.games.sources.list(game.id).catch(() => []) : Promise.resolve([]),
    ctx.games.sessions?.list ? ctx.games.sessions.list(game.id).catch(() => []) : Promise.resolve([]),
    ctx.games.progress?.get ? ctx.games.progress.get(game.id).catch(() => null) : Promise.resolve(null),
    ctx.games.review?.get ? ctx.games.review.get(game.id).catch(() => null) : Promise.resolve(null),
  ]);

  const input: Record<string, unknown> = { name: game.name };
  const src = game as unknown as Record<string, unknown>;
  for (const key of WRITABLE_GAME_FIELDS) {
    if (key === 'name') continue;
    const val = src[key];
    if (val !== undefined && val !== null && val !== '') {
      input[key] = cloneValue(val);
    }
  }
  const userTags = asArray<{ source?: string; name?: string }>(tags)
    .filter((t) => t.source === 'user' && t.name)
    .map((t) => String(t.name));
  if (userTags.length) input.tags = userTags;
  const catIds = asArray<{ id?: string }>(categories).map((c) => c.id).filter(Boolean) as string[];
  if (catIds.length) input.category_ids = catIds;
  const metaSources = asArray<{ source_type?: string; source_id?: string }>(sources)
    .filter((s) => s.source_type && s.source_id)
    .map((s) => ({ source: String(s.source_type), source_id: String(s.source_id) }));
  if (metaSources.length) input.metadata_sources = metaSources;

  const coverUrl =
    typeof game.cover_source_url === 'string' && /^https?:\/\//.test(game.cover_source_url)
      ? game.cover_source_url
      : typeof game.cover_url === 'string' && /^https?:\/\//.test(game.cover_url)
        ? game.cover_url
        : undefined;

  return {
    input: input as unknown as GameCreateInput,
    coverUrl,
    sessions: asArray<{ start_time: string; duration: number }>(sessions).map((s) => ({
      start_time: s.start_time,
      duration: s.duration,
    })),
    progress: progress ? cloneValue(progress) : null,
    review: review ? cloneValue(review) : null,
  };
}

/** 按严格倒序（LIFO）回退一组变更，单条失败时跳过并继续回退其余项 */
export async function revertMutations(ctx: Context, mutations: UndoMutation[]): Promise<RevertReport> {
  const report: RevertReport = { reverted: 0, failed: 0, irreversible: 0, errors: [] };
  for (let i = mutations.length - 1; i >= 0; i--) {
    const m = mutations[i];
    if (!m.reversible) {
      report.irreversible++;
      continue;
    }
    try {
      switch (m.kind) {
        case 'update_game':
          await ctx.games.update(m.gameId, m.before);
          break;
        case 'update_game_metadata': {
          if (ctx.games.sources) {
            const curRaw = typeof ctx.games.sources.list === 'function'
              ? await ctx.games.sources.list(m.gameId).catch(() => [])
              : [];
            const curSources = asArray<{ source_type?: string }>(curRaw);
            const wantedSet = new Set(m.beforeSources.map((s) => s.source_type.toLowerCase()));
            for (const s of m.beforeSources) {
              if (typeof ctx.games.sources.upsert === 'function') {
                await ctx.games.sources.upsert(m.gameId, s.source_type, s.source_id);
              }
            }
            if (
              m.beforeDefaultSource &&
              wantedSet.has(m.beforeDefaultSource.toLowerCase()) &&
              typeof ctx.games.sources.setDefault === 'function'
            ) {
              await ctx.games.sources.setDefault(m.gameId, m.beforeDefaultSource);
            }
            for (const cur of curSources) {
              const st = String(cur?.source_type || '').toLowerCase();
              if (st && !wantedSet.has(st) && typeof ctx.games.sources.remove === 'function') {
                await ctx.games.sources.remove(m.gameId, st).catch(() => undefined);
              }
            }
          }
          await ctx.games.update(m.gameId, m.beforeGame);
          if (m.beforeCoverUrl && typeof ctx.games.setCoverFromURL === 'function') {
            await ctx.games.setCoverFromURL(m.gameId, m.beforeCoverUrl).catch(() => undefined);
          }
          break;
        }
        case 'create_game':
          if (typeof ctx.games.delete === 'function') await ctx.games.delete(m.gameId);
          else await ctx.games.batchDelete([m.gameId]);
          break;
        case 'delete_games':
          for (const snap of m.games) {
            const restored = await ctx.games.create(snap.input);
            if (snap.coverUrl && typeof ctx.games.setCoverFromURL === 'function') {
              await ctx.games.setCoverFromURL(restored.id, snap.coverUrl).catch(() => undefined);
            }
            if (snap.sessions?.length && typeof ctx.games.sessions?.add === 'function') {
              for (const s of snap.sessions) {
                await ctx.games.sessions.add(restored.id, s).catch(() => undefined);
              }
            }
            if (snap.progress && typeof ctx.games.progress?.save === 'function') {
              await ctx.games.progress.save({ ...snap.progress, game_id: restored.id }).catch(() => undefined);
            }
            if (snap.review && typeof ctx.games.review?.save === 'function') {
              await ctx.games.review.save({ ...snap.review, game_id: restored.id }).catch(() => undefined);
            }
          }
          break;
        case 'set_game_tags':
          await ctx.games.setTags(m.gameId, m.before);
          break;
        case 'create_category':
          await ctx.categories.delete(m.categoryId);
          break;
        case 'category_membership':
          if (m.action === 'add') await ctx.categories.removeGames(m.categoryId, m.gameIds);
          else await ctx.categories.addGames(m.categoryId, m.gameIds);
          break;
      }
      report.reverted++;
    } catch (err) {
      report.failed++;
      report.errors.push(`${m.summary}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return report;
}
