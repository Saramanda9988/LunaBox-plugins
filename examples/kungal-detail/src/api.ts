import type { Context, Game } from 'lunabox';
import { collectExternalRefs, normalizeText } from './format';
import type {
  NmList,
  NmRef,
  NmTitle,
  NmWalkthrough,
  NmWalkthroughSummary,
  NmWork,
  NmWorkBasic,
  PluginConfig,
} from './types';

const API_BASE = 'https://api.nextmoe.dev/v2';

/** view=full 已含 titles、refs、intros、covers、companies、tags、releases、ratings、relations、engines、series、links，其余块要点名 */
const DETAIL_INCLUDE = 'credits,characters,screenshots,popularity,playtimes';

/** RFC 9457 错误体里本插件关心的字段 */
interface Problem {
  title?: string;
  detail?: string;
  code?: string;
  status?: number;
  /** ENTITY_MERGED：条目已合并到的新 id */
  current_id?: string;
}

export class NextMoeError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
    readonly currentId: string,
  ) {
    super(message);
  }
}

export interface SearchHit extends NmWorkBasic {
  titles?: NmTitle[];
}

export function createNextMoeApi(ctx: Context) {
  /**
   * 凭据优先级：设置里填的 nmk_ 应用密钥 → LunaBox 已登录的鲲 Galgame 用户令牌 → 匿名。
   * 三者返回的数据完全相同，只是配额不同（匿名每个 IP 每分钟 30 次、每天 1000 次）。
   */
  async function resolveCredential(): Promise<string> {
    const cfg = (ctx.config.get<PluginConfig>() || {}) as PluginConfig;
    const key = String(cfg.apiKey || '').trim();
    if (key) return key;
    try {
      return String((await ctx.metadata.getAuthToken('kungal')) || '').trim();
    } catch {
      // 旧版宿主不认识 'kungal'，按匿名处理
      return '';
    }
  }

  function send(url: string, credential: string): Promise<Response> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (credential) headers.Authorization = `Bearer ${credential}`;
    return fetch(url, { method: 'GET', headers });
  }

  /** 被服务端拒绝过的凭据：本次运行内不再携带，避免每个请求都先 401 再重发 */
  let rejectedCredential = '';

  async function request<T>(path: string, params: Record<string, string>): Promise<T> {
    const query = new URLSearchParams(params).toString();
    const url = `${API_BASE}${path}${query ? `?${query}` : ''}`;
    let credential = await resolveCredential();
    if (credential && credential === rejectedCredential) credential = '';
    let resp = await send(url, credential);
    // 带了失效凭据是 401，服务端不会自动降级成匿名，这里去掉 Authorization 再试一次
    if (resp.status === 401 && credential) {
      ctx.logger.warn('NextMoe 凭据无效或已过期，改为匿名请求');
      rejectedCredential = credential;
      resp = await send(url, '');
    }
    const text = await resp.text();
    let body: unknown = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = null;
    }
    if (!resp.ok) {
      const problem = (body || {}) as Problem;
      throw new NextMoeError(
        describeError(resp, problem),
        resp.status,
        String(problem.code || ''),
        String(problem.current_id || ''),
      );
    }
    if (!body || typeof body !== 'object') {
      throw new NextMoeError('鲲 Galgame 接口返回了无法解析的数据', resp.status, '', '');
    }
    return body as T;
  }

  function describeError(resp: Response, problem: Problem): string {
    if (resp.status === 429) {
      const retry = resp.headers.get('Retry-After');
      const wait = retry && /^\d+$/.test(retry) ? `，约 ${retry} 秒后再试` : '，请稍后再试';
      return `鲲 Galgame 接口请求过于频繁${wait}。登录鲲 Galgame 账号可提高额度`;
    }
    const msg = problem.detail || problem.title || `HTTP ${resp.status}`;
    return `鲲 Galgame 接口错误：${msg}`;
  }

  /** 读取作品详情；条目被合并时自动跟随到新 id（调用方比较返回的 id 即可得知） */
  async function fetchWork(workId: string, spoiler: string): Promise<NmWork> {
    const params = { nsfw: 'true', view: 'full', include: DETAIL_INCLUDE, spoiler };
    try {
      return await request<NmWork>(`/catalog/works/${encodeURIComponent(workId)}`, params);
    } catch (err) {
      if (err instanceof NextMoeError && err.code === 'ENTITY_MERGED' && err.currentId) {
        return request<NmWork>(`/catalog/works/${encodeURIComponent(err.currentId)}`, params);
      }
      if (err instanceof NextMoeError && err.status === 404) {
        throw new NextMoeError(`鲲 Galgame 上没有作品 #${workId}`, 404, err.code, '');
      }
      throw err;
    }
  }

  /**
   * 用游戏已有的 VNDB / Bangumi / Steam / DLsite / 批评空间 id 一次批量反查（最多 100 个）。
   * 不同来源的 id 可能指向不同作品（例如 Steam 版单独建了条目），取命中 ref 最多的那一部。
   */
  async function lookupByRefs(refs: string[]): Promise<{ workId: string; title: string } | null> {
    if (refs.length === 0) return null;
    const list = await request<NmList<NmWorkBasic & { refs?: NmRef[] }>>('/catalog/works', {
      refs: refs.slice(0, 100).join(','),
      nsfw: 'true',
      include: 'refs',
      fields: 'display_name,refs',
    });
    const wanted = new Set(refs.map((r) => r.toLowerCase()));
    let best: { workId: string; title: string; hits: number } | null = null;
    for (const item of list.items || []) {
      const hits = (item.refs || []).filter((r) =>
        wanted.has(`${r.source}:${r.external_id}`.toLowerCase()),
      ).length;
      if (!best || hits > best.hits) {
        best = { workId: String(item.id), title: String(item.display_name || ''), hits };
      }
    }
    return best ? { workId: best.workId, title: best.title } : null;
  }

  /** 按标题搜索作品（同时带回各语言标题，便于本地精确比对） */
  async function searchWorks(q: string, limit = 8): Promise<SearchHit[]> {
    const list = await request<NmList<SearchHit>>('/catalog/works', {
      q,
      limit: String(limit),
      nsfw: 'true',
      include: 'titles',
      fields: 'display_name,localized,titles,medium,release_date,release_date_precision,content_rating',
    });
    return list.items || [];
  }

  /** 自动匹配：先按外部 id 反查，再按名称搜索并要求标题完全一致（避免误配到同名不同作） */
  async function matchGame(
    game: Game,
    allowSearch: boolean,
  ): Promise<{ workId: string; title: string } | null> {
    const byRef = await lookupByRefs(collectExternalRefs(game));
    if (byRef) return byRef;
    if (!allowSearch) return null;

    const names = [game.name, ...(game.aliases || [])]
      .map((n) => String(n || '').trim())
      .filter(Boolean);
    const targets = new Set(names.map(normalizeText).filter(Boolean));
    for (const q of names.slice(0, 2)) {
      const hits = await searchWorks(q, 5);
      for (const hit of hits) {
        const candidates = [
          hit.display_name,
          ...Object.values(hit.localized || {}).map((l) => l.value),
          ...(hit.titles || []).map((t) => t.title),
        ];
        if (candidates.some((c) => targets.has(normalizeText(c)))) {
          return { workId: String(hit.id), title: String(hit.display_name || '') };
        }
      }
    }
    return null;
  }

  /** 系列里的全部作品（关联页按需加载） */
  async function listSeriesWorks(seriesId: string): Promise<NmWorkBasic[]> {
    const list = await request<NmList<NmWorkBasic>>('/catalog/works', {
      series_id: seriesId,
      nsfw: 'true',
      limit: '50',
      fields:
        'display_name,localized,medium,release_date,release_date_precision,content_rating,cover,claim',
    });
    return list.items || [];
  }

  /** 作品的全部攻略索引（不含 chart，按需在攻略页加载） */
  async function listWalkthroughs(workId: string): Promise<NmWalkthroughSummary[]> {
    const list = await request<NmList<NmWalkthroughSummary>>('/catalog/walkthroughs', {
      work_id: workId,
      nsfw: 'true',
      limit: '20',
    });
    return list.items || [];
  }

  /** 单篇攻略完整数据（含 chart：分支选项、存档点与结局） */
  async function fetchWalkthrough(walkthroughId: string): Promise<NmWalkthrough> {
    try {
      return await request<NmWalkthrough>(`/catalog/walkthroughs/${encodeURIComponent(walkthroughId)}`, {
        nsfw: 'true',
      });
    } catch (err) {
      if (err instanceof NextMoeError && err.status === 404) {
        throw new NextMoeError(`鲲 Galgame 上没有攻略 #${walkthroughId}`, 404, err.code, '');
      }
      throw err;
    }
  }

  return { fetchWork, matchGame, searchWorks, listSeriesWorks, listWalkthroughs, fetchWalkthrough };
}

export type NextMoeApi = ReturnType<typeof createNextMoeApi>;
