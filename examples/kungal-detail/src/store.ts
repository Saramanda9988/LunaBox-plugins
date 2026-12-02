import { useEffect, useState } from 'lunabox';
import type { Context, Game } from 'lunabox';
import type { NextMoeApi } from './api';
import type { CacheDB } from './db';
import { directWorkId, formatDate, langOrder, nameOf, normalizeWorkId } from './format';
import type { DetailEntryState, NmWork, NmWorkBasic, PluginConfig } from './types';

/** 自动匹配失败后多久内不再重试（手动刷新不受限） */
const NEGATIVE_CACHE_MS = 6 * 60 * 60 * 1000;

function emptyEntry(): DetailEntryState {
  return {
    status: 'idle',
    workId: '',
    manualBound: false,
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

  // 剧透等级变了，缓存里的标签块不再对应，下次打开时重新拉取
  ctx.config.onChange(() => {
    entries.clear();
    notify();
  });

  async function resolveWorkId(
    game: Game,
    force: boolean,
  ): Promise<{ workId: string; manualBound: boolean }> {
    const localId = String(game.id);
    const binding = await db.readBinding(localId);

    // 1. 手动关联优先
    if (binding?.manual && binding.workId) return { workId: binding.workId, manualBound: true };

    // 2. 游戏本身就有鲲 Galgame 来源：source_id 就是作品 id
    const direct = directWorkId(game);
    if (direct) return { workId: direct, manualBound: false };

    // 3. 之前自动匹配的结果（含负缓存）
    if (binding && !force) {
      if (binding.workId) return { workId: binding.workId, manualBound: false };
      if (Date.now() - binding.updatedAt < NEGATIVE_CACHE_MS) return { workId: '', manualBound: false };
    }

    // 4. 外部 id 反查；按名称搜索受设置控制，手动刷新时总是尝试
    const found = await api.matchGame(game, force || getConfig().autoSearch !== false);
    await db.writeBinding(localId, found?.workId || '', false, found?.title || '');
    return { workId: found?.workId || '', manualBound: false };
  }

  function loadGame(game: Game | undefined, opts?: { force?: boolean; bindId?: string }): Promise<void> {
    if (!game?.id) return Promise.resolve();
    const gameId = String(game.id);
    const force = Boolean(opts?.force);
    const explicitId = opts?.bindId ? normalizeWorkId(opts.bindId) : '';

    if (!force && !explicitId) {
      const running = inflight.get(gameId);
      if (running) return running;
      const cur = getEntry(gameId);
      if (cur.status === 'unmatched') return Promise.resolve();
      if (cur.status === 'ready' && Date.now() - cur.fetchedAt < ttlMs()) return Promise.resolve();
    }

    // 先声明再赋值：finally 里要比较 inflight 里存的是不是自己
    let task!: Promise<void>;
    task = (async () => {
      const current = getEntry(gameId);
      try {
        setEntry(gameId, {
          status: current.detail ? current.status : 'loading',
          refreshing: Boolean(current.detail),
          error: '',
        });

        let workId = explicitId;
        let manualBound = Boolean(explicitId);
        if (!workId) {
          const resolved = await resolveWorkId(game, force);
          workId = resolved.workId;
          manualBound = resolved.manualBound;
        }
        if (!workId) {
          entries.set(gameId, { ...emptyEntry(), status: 'unmatched' });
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
            manualBound,
            detail: cached.value,
            fetchedAt: cached.fetchedAt,
            refreshing: force || !fresh,
          });
          if (explicitId) await db.writeBinding(gameId, workId, true, cached.value.display_name);
          if (fresh && !force) {
            if (explicitId) ctx.ui.toast('已关联鲲 Galgame 条目', 'success');
            return;
          }
        }

        const work = await api.fetchWork(workId, spoiler());
        // 条目被合并时 API 返回的是新 id，绑定与缓存都改用新 id
        const finalId = String(work.id || workId);
        const fetchedAt = await db.writeCache(`work:${finalId}:${spoiler()}`, work);
        if (explicitId || finalId !== workId) {
          await db.writeBinding(gameId, finalId, manualBound, work.display_name);
        }
        setEntry(gameId, {
          status: 'ready',
          workId: finalId,
          manualBound,
          detail: work,
          fetchedAt,
          refreshing: false,
          error: '',
        });
        if (force || explicitId) ctx.ui.toast('已从鲲 Galgame 同步最新游戏详情', 'success');
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        ctx.logger.warn('拉取鲲 Galgame 详情失败:', msg);
        if (getEntry(gameId).detail) {
          setEntry(gameId, { refreshing: false, error: msg });
        } else {
          setEntry(gameId, { status: 'error', refreshing: false, error: msg });
        }
        if (force || explicitId) ctx.ui.toast(msg, 'error');
      } finally {
        if (inflight.get(gameId) === task) inflight.delete(gameId);
      }
    })();

    inflight.set(gameId, task);
    return task;
  }

  /** 搜索候选让用户挑一个，或恢复自动匹配 */
  async function bindInteractively(game: Game | undefined): Promise<void> {
    if (!game?.id) return;
    const order = langOrder(ctx.i18n.getLanguage());
    let hits: Awaited<ReturnType<NextMoeApi['searchWorks']>> = [];
    try {
      hits = await api.searchWorks(String(game.name || ''), 10);
    } catch (err) {
      ctx.ui.toast(err instanceof Error ? err.message : String(err), 'error');
      return;
    }
    const binding = await db.readBinding(String(game.id));
    const options = hits.map((h) => {
      const title = nameOf(h, order);
      const desc = [
        title !== h.display_name ? h.display_name : '',
        formatDate(h.release_date, h.release_date_precision),
        h.content_rating === 'r18' ? 'R18' : '',
        `#${h.id}`,
      ].filter(Boolean);
      return { value: String(h.id), label: title, description: desc.join(' · ') };
    });
    if (binding?.manual) {
      options.push({ value: '__auto__', label: '恢复自动匹配', description: '删除手动关联，按外部 id 与名称重新匹配' });
    }
    if (options.length === 0) {
      ctx.ui.toast(`没有在鲲 Galgame 搜到「${game.name}」`, 'info');
      return;
    }
    const picked = await ctx.ui.select({
      title: `为《${game.name}》选择鲲 Galgame 条目`,
      options,
      default: getEntry(String(game.id)).workId || undefined,
    });
    if (!picked) return;
    if (picked === '__auto__') {
      await db.deleteBinding(String(game.id));
      entries.delete(String(game.id));
      await loadGame(game, { force: true });
      return;
    }
    await loadGame(game, { bindId: picked });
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
    useEffect(() => {
      if (gameId) void loadGame(game);
    }, [gameId]);
    return getEntry(gameId);
  }

  function useSeries(seriesId: string): SeriesEntry {
    useSubscription();
    useEffect(() => {
      if (seriesId) loadSeries(seriesId);
    }, [seriesId]);
    return series.get(seriesId) || { loading: Boolean(seriesId), works: [], error: '' };
  }

  return { getConfig, loadGame, bindInteractively, useGameDetail, useSeries };
}

export type DetailStore = ReturnType<typeof createDetailStore>;
