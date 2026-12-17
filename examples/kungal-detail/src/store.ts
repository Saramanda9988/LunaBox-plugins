import { useEffect, useState } from 'lunabox';
import type { Context, Game } from 'lunabox';
import type { NextMoeApi } from './api';
import type { CacheDB } from './db';
import { directWorkId, sourceSignature } from './format';
import type {
  DetailEntryState,
  NmWalkthrough,
  NmWalkthroughSummary,
  NmWork,
  NmWorkBasic,
  PluginConfig,
  WalkthroughDetailState,
  WalkthroughListState,
} from './types';

/** 自动匹配失败后多久内不再重试（手动刷新或修改元数据来源不受限） */
const NEGATIVE_CACHE_MS = 6 * 60 * 60 * 1000;

function emptyEntry(): DetailEntryState {
  return {
    status: 'idle',
    workId: '',
    sourceSig: '',
    detail: null,
    fetchedAt: 0,
    refreshing: false,
    error: '',
  };
}

function emptyWalkthroughList(): WalkthroughListState {
  return {
    status: 'idle',
    items: [],
    fetchedAt: 0,
    refreshing: false,
    error: '',
  };
}

function emptyWalkthroughDetail(): WalkthroughDetailState {
  return {
    status: 'idle',
    detail: null,
    fetchedAt: 0,
    refreshing: false,
    error: '',
  };
}

interface SeriesEntry {
  loading: boolean;
  works: NmWorkBasic[];
  error: string;
}

export function createDetailStore(ctx: Context, db: CacheDB, api: NextMoeApi) {
  const entries = new Map<string, DetailEntryState>();
  const inflight = new Map<string, Promise<void>>();
  const series = new Map<string, SeriesEntry>();
  const wtLists = new Map<string, WalkthroughListState>();
  const wtListInflight = new Map<string, Promise<void>>();
  const wtDetails = new Map<string, WalkthroughDetailState>();
  const wtDetailInflight = new Map<string, Promise<void>>();
  const listeners = new Set<() => void>();

  const getConfig = (): PluginConfig => (ctx.config.get<PluginConfig>() || {}) as PluginConfig;

  function ttlMs(): number {
    const h = Number(getConfig().cacheTtlHours);
    return (Number.isFinite(h) && h >= 1 ? h : 24) * 60 * 60 * 1000;
  }

  function spoiler(): string {
    const s = getConfig().spoiler;
    return s === 'minor' || s === 'major' ? s : 'none';
  }

  /** 改一处就通知所有订阅的组件；同一详情页只有五六个插槽，按游戏细分订阅没有必要 */
  function notify() {
    listeners.forEach((fn) => {
      try {
        fn();
      } catch (e) {
        ctx.logger.error(e);
      }
    });
  }

  function getEntry(gameId: string): DetailEntryState {
    return (gameId && entries.get(gameId)) || emptyEntry();
  }

  function setEntry(gameId: string, patch: Partial<DetailEntryState>) {
    entries.set(gameId, { ...getEntry(gameId), ...patch });
    notify();
  }

  function getWtList(workId: string): WalkthroughListState {
    return (workId && wtLists.get(workId)) || emptyWalkthroughList();
  }

  function setWtList(workId: string, patch: Partial<WalkthroughListState>) {
    wtLists.set(workId, { ...getWtList(workId), ...patch });
    notify();
  }

  function getWtDetail(wtId: string): WalkthroughDetailState {
    return (wtId && wtDetails.get(wtId)) || emptyWalkthroughDetail();
  }

  function setWtDetail(wtId: string, patch: Partial<WalkthroughDetailState>) {
    wtDetails.set(wtId, { ...getWtDetail(wtId), ...patch });
    notify();
  }

  // 剧透等级等设置变了，缓存里的标签块不再对应，下次打开时重新拉取
  ctx.config.onChange(() => {
    entries.clear();
    notify();
  });

  async function resolveWorkId(game: Game, force: boolean): Promise<string> {
    // 1. 游戏元数据来源里直接配置了「鲲 Galgame」：始终以此为准
    const direct = directWorkId(game);
    if (direct) return direct;

    const localId = String(game.id);
    const binding = await db.readBinding(localId);

    // 2. 之前自动匹配的结果（含负缓存）；来源变化或强制刷新时跳过
    if (binding && !force) {
      if (binding.workId) return binding.workId;
      if (Date.now() - binding.updatedAt < NEGATIVE_CACHE_MS) return '';
    }

    // 3. 外部 id 反查；按名称搜索受设置控制，手动刷新时总是尝试
    const found = await api.matchGame(game, force || getConfig().autoSearch !== false);
    await db.writeBinding(localId, found?.workId || '', false, found?.title || '');
    return found?.workId || '';
  }

  function loadGame(game: Game | undefined, opts?: { force?: boolean }): Promise<void> {
    if (!game?.id) return Promise.resolve();
    const gameId = String(game.id);
    const force = Boolean(opts?.force);
    const sig = sourceSignature(game);
    const cur = getEntry(gameId);
    const sourceChanged = cur.status !== 'idle' && cur.sourceSig !== sig;

    if (!force && !sourceChanged) {
      const running = inflight.get(gameId);
      if (running) return running;
      if (cur.status === 'unmatched') return Promise.resolve();
      if (cur.status === 'ready' && Date.now() - cur.fetchedAt < ttlMs()) return Promise.resolve();
    }

    const reResolve = force || sourceChanged;

    // 先声明再赋值：finally 里要比较 inflight 里存的是不是自己
    let task!: Promise<void>;
    task = (async () => {
      const current = getEntry(gameId);
      try {
        setEntry(gameId, {
          status: current.detail && !sourceChanged ? current.status : 'loading',
          sourceSig: sig,
          refreshing: Boolean(current.detail && !sourceChanged),
          error: '',
        });

        const workId = await resolveWorkId(game, reResolve);
        if (!workId) {
          entries.set(gameId, { ...emptyEntry(), status: 'unmatched', sourceSig: sig });
          notify();
          return;
        }

        // 先用 SQLite 缓存立即渲染，过期或强制刷新时再静默回源
        const cacheKey = `work:${workId}:${spoiler()}`;
        const cached = await db.readCache<NmWork>(cacheKey);
        const fresh = Boolean(cached && Date.now() - cached.fetchedAt < ttlMs());
        if (cached) {
          setEntry(gameId, {
            status: 'ready',
            workId,
            sourceSig: sig,
            detail: cached.value,
            fetchedAt: cached.fetchedAt,
            refreshing: force || !fresh,
            error: '',
          });
          if (fresh && !force) return;
        }

        const work = await api.fetchWork(workId, spoiler());
        // 条目被合并时 API 返回的是新 id，缓存改用新 id
        const finalId = String(work.id || workId);
        const fetchedAt = await db.writeCache(`work:${finalId}:${spoiler()}`, work);
        if (!directWorkId(game) && finalId !== workId) {
          await db.writeBinding(gameId, finalId, false, work.display_name);
        }
        setEntry(gameId, {
          status: 'ready',
          workId: finalId,
          sourceSig: sig,
          detail: work,
          fetchedAt,
          refreshing: false,
          error: '',
        });
        if (force) ctx.ui.toast(ctx.i18n.t('sync.game'), 'success');
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        ctx.logger.warn('拉取鲲 Galgame 详情失败:', msg);
        if (getEntry(gameId).detail && !sourceChanged) {
          setEntry(gameId, { refreshing: false, error: msg });
        } else {
          setEntry(gameId, { status: 'error', sourceSig: sig, refreshing: false, error: msg });
        }
        if (force) ctx.ui.toast(msg, 'error');
      } finally {
        if (inflight.get(gameId) === task) inflight.delete(gameId);
      }
    })();

    inflight.set(gameId, task);
    return task;
  }

  function loadSeries(seriesId: string): void {
    if (!seriesId || series.get(seriesId)?.loading) return;
    const cur = series.get(seriesId);
    if (cur && !cur.error) return;
    series.set(seriesId, { loading: true, works: cur?.works || [], error: '' });
    notify();
    void (async () => {
      try {
        const key = `series:${seriesId}`;
        const cached = await db.readCache<NmWorkBasic[]>(key);
        let works = cached?.value || [];
        if (!cached || Date.now() - cached.fetchedAt >= ttlMs()) {
          works = await api.listSeriesWorks(seriesId);
          await db.writeCache(key, works);
        }
        series.set(seriesId, { loading: false, works, error: '' });
      } catch (err) {
        series.set(seriesId, {
          loading: false,
          works: cur?.works || [],
          error: err instanceof Error ? err.message : String(err),
        });
      }
      notify();
    })();
  }

  function loadWalkthroughList(workId: string, opts?: { force?: boolean }): Promise<void> {
    if (!workId) return Promise.resolve();
    const force = Boolean(opts?.force);
    const cur = getWtList(workId);
    if (!force) {
      const running = wtListInflight.get(workId);
      if (running) return running;
      if (cur.status === 'ready' && Date.now() - cur.fetchedAt < ttlMs()) return Promise.resolve();
    }

    let task!: Promise<void>;
    task = (async () => {
      const current = getWtList(workId);
      try {
        setWtList(workId, {
          status: current.status === 'ready' ? 'ready' : 'loading',
          refreshing: current.status === 'ready',
          error: '',
        });

        const key = `wt-list:${workId}`;
        const cached = await db.readCache<NmWalkthroughSummary[]>(key);
        const fresh = Boolean(cached && Date.now() - cached.fetchedAt < ttlMs());
        if (cached) {
          setWtList(workId, {
            status: 'ready',
            items: cached.value,
            fetchedAt: cached.fetchedAt,
            refreshing: force || !fresh,
            error: '',
          });
          if (fresh && !force) return;
        }

        const items = await api.listWalkthroughs(workId);
        const fetchedAt = await db.writeCache(key, items);
        setWtList(workId, {
          status: 'ready',
          items,
          fetchedAt,
          refreshing: false,
          error: '',
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        ctx.logger.warn('拉取鲲 Galgame 攻略列表失败:', msg);
        if (getWtList(workId).status === 'ready') {
          setWtList(workId, { refreshing: false, error: msg });
        } else {
          setWtList(workId, { status: 'error', refreshing: false, error: msg });
        }
        if (force) ctx.ui.toast(msg, 'error');
      } finally {
        if (wtListInflight.get(workId) === task) wtListInflight.delete(workId);
      }
    })();

    wtListInflight.set(workId, task);
    return task;
  }

  function loadWalkthrough(wtId: string, opts?: { force?: boolean }): Promise<void> {
    if (!wtId) return Promise.resolve();
    const force = Boolean(opts?.force);
    const cur = getWtDetail(wtId);
    if (!force) {
      const running = wtDetailInflight.get(wtId);
      if (running) return running;
      if (cur.status === 'ready' && cur.detail && Date.now() - cur.fetchedAt < ttlMs()) return Promise.resolve();
    }

    let task!: Promise<void>;
    task = (async () => {
      const current = getWtDetail(wtId);
      try {
        setWtDetail(wtId, {
          status: current.detail ? 'ready' : 'loading',
          refreshing: Boolean(current.detail),
          error: '',
        });

        const key = `wt:${wtId}`;
        const cached = await db.readCache<NmWalkthrough>(key);
        const fresh = Boolean(cached && Date.now() - cached.fetchedAt < ttlMs());
        if (cached) {
          setWtDetail(wtId, {
            status: 'ready',
            detail: cached.value,
            fetchedAt: cached.fetchedAt,
            refreshing: force || !fresh,
            error: '',
          });
          if (fresh && !force) return;
        }

        const detail = await api.fetchWalkthrough(wtId);
        const fetchedAt = await db.writeCache(key, detail);
        setWtDetail(wtId, {
          status: 'ready',
          detail,
          fetchedAt,
          refreshing: false,
          error: '',
        });
        if (force) ctx.ui.toast(ctx.i18n.t('sync.guide'), 'success');
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        ctx.logger.warn('拉取鲲 Galgame 攻略详情失败:', msg);
        if (getWtDetail(wtId).detail) {
          setWtDetail(wtId, { refreshing: false, error: msg });
        } else {
          setWtDetail(wtId, { status: 'error', refreshing: false, error: msg });
        }
        if (force) ctx.ui.toast(msg, 'error');
      } finally {
        if (wtDetailInflight.get(wtId) === task) wtDetailInflight.delete(wtId);
      }
    })();

    wtDetailInflight.set(wtId, task);
    return task;
  }

  /** 组件订阅：任何条目变化都触发重渲染 */
  function useSubscription() {
    const [, setTick] = useState(0);
    useEffect(() => {
      const fn = () => setTick((n) => n + 1);
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    }, []);
  }

  function useGameDetail(game: Game | undefined): DetailEntryState {
    useSubscription();
    const gameId = game?.id ? String(game.id) : '';
    const sig = sourceSignature(game);
    useEffect(() => {
      if (gameId) void loadGame(game);
    }, [gameId, sig]);
    return getEntry(gameId);
  }

  function useSeries(seriesId: string): SeriesEntry {
    useSubscription();
    useEffect(() => {
      if (seriesId) loadSeries(seriesId);
    }, [seriesId]);
    return series.get(seriesId) || { loading: Boolean(seriesId), works: [], error: '' };
  }

  function useWalkthroughList(workId: string): WalkthroughListState {
    useSubscription();
    useEffect(() => {
      if (workId) void loadWalkthroughList(workId);
    }, [workId]);
    return getWtList(workId);
  }

  function useWalkthrough(wtId: string): WalkthroughDetailState {
    useSubscription();
    useEffect(() => {
      if (wtId) void loadWalkthrough(wtId);
    }, [wtId]);
    return getWtDetail(wtId);
  }

  return {
    getConfig,
    loadGame,
    loadWalkthroughList,
    loadWalkthrough,
    useGameDetail,
    useSeries,
    useWalkthroughList,
    useWalkthrough,
  };
}

export type DetailStore = ReturnType<typeof createDetailStore>;
