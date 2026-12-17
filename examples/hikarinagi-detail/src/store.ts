import { useEffect, useState } from 'lunabox';
import type { Context, Game } from 'lunabox';
import type { HikarinagiApi } from './api';
import type { CacheDB } from './db';
import { directHikarinagiId, sourceSignature } from './format';
import type { DetailEntryState, PluginConfig } from './types';

/** 自动匹配失败后多久内不再重试（手动刷新或修改元数据来源不受限） */
const NEGATIVE_CACHE_MS = 6 * 60 * 60 * 1000;

function createEmptyEntry(): DetailEntryState {
  return {
    status: 'idle',
    hikarinagiId: '',
    sourceSig: '',
    detail: null,
    fetchedAt: 0,
    fromCache: false,
    refreshing: false,
    error: '',
  };
}

export function createDetailStore(ctx: Context, db: CacheDB, api: HikarinagiApi) {
  const entries = new Map<string, DetailEntryState>();
  const inflight = new Map<string, Promise<void>>();
  const listeners = new Map<string, Set<() => void>>();
  const globalListeners = new Set<() => void>();
  let configVersion = 0;

  function getConfig(): PluginConfig {
    return (ctx.config.get<PluginConfig>() || {}) as PluginConfig;
  }

  function getCacheTtlMs(): number {
    const hours = Number(getConfig().cacheTtlHours);
    const clamped = Number.isFinite(hours) && hours >= 1 ? hours : 24;
    return clamped * 60 * 60 * 1000;
  }

  function getEntry(gameId: string): DetailEntryState {
    if (!gameId) return createEmptyEntry();
    return entries.get(gameId) || createEmptyEntry();
  }

  function setEntry(gameId: string, patch: Partial<DetailEntryState>): DetailEntryState {
    const next: DetailEntryState = { ...getEntry(gameId), ...patch };
    entries.set(gameId, next);
    const set = listeners.get(gameId);
    if (set) {
      set.forEach((fn) => {
        try {
          fn();
        } catch (e) {
          ctx.logger.error(e);
        }
      });
    }
    return next;
  }

  function subscribeGame(gameId: string, fn: () => void): () => void {
    let set = listeners.get(gameId);
    if (!set) {
      set = new Set();
      listeners.set(gameId, set);
    }
    set.add(fn);
    globalListeners.add(fn);
    return () => {
      set!.delete(fn);
      if (set!.size === 0) listeners.delete(gameId);
      globalListeners.delete(fn);
    };
  }

  ctx.config.onChange(() => {
    configVersion++;
    globalListeners.forEach((fn) => {
      try {
        fn();
      } catch (e) {
        ctx.logger.error(e);
      }
    });
  });

  async function resolveHikarinagiIdForGame(
    game: Game,
    opts: { skipCache: boolean; allowSearch: boolean }
  ): Promise<string> {
    // 1. 游戏元数据来源里直接配置了「Hikarinagi」（默认来源或附加来源）：始终以此为准
    const direct = directHikarinagiId(game);
    if (direct) return direct;

    const localId = String(game.id);
    const binding = await db.readBinding(localId);

    // 2. 之前自动匹配的结果（含 6 小时负缓存）；来源变化或强制刷新时跳过
    if (binding && !opts.skipCache) {
      if (binding.hikarinagiId) return binding.hikarinagiId;
      if (Date.now() - binding.updatedAt < NEGATIVE_CACHE_MS) return '';
    }

    // 3. 按名称精确搜索匹配（受 autoSearch 设置控制，手动刷新时总是尝试）
    if (!opts.allowSearch) return '';

    const found = await api.searchGalgameId(game);
    await db.writeBinding(localId, found?.hikarinagiId || '', false, found?.matchedTitle || '');
    return found?.hikarinagiId || '';
  }

  function loadGame(game: Game | undefined, opts?: { force?: boolean }): Promise<void> {
    if (!game || !game.id) return Promise.resolve();
    const gameId = String(game.id);
    const force = Boolean(opts?.force);
    const sig = sourceSignature(game);
    const current = getEntry(gameId);
    const sourceChanged = current.status !== 'idle' && current.sourceSig !== sig;

    if (!force && !sourceChanged) {
      const running = inflight.get(gameId);
      if (running) return running;
      if (current.status === 'unmatched') return Promise.resolve();
      if (current.status === 'ready' && current.detail) {
        const age = Date.now() - Number(current.fetchedAt || 0);
        if (age < getCacheTtlMs()) {
          return Promise.resolve();
        }
      }
    }

    const skipCache = force || sourceChanged;
    const allowSearch = force || getConfig().autoSearch !== false;

    let task!: Promise<void>;
    task = (async () => {
      const latestBefore = getEntry(gameId);
      try {
        setEntry(gameId, {
          status: latestBefore.detail && !sourceChanged ? latestBefore.status : 'loading',
          sourceSig: sig,
          refreshing: Boolean(latestBefore.detail && !sourceChanged),
          error: '',
        });

        const hikarinagiId = await resolveHikarinagiIdForGame(game, { skipCache, allowSearch });

        if (!hikarinagiId) {
          setEntry(gameId, {
            ...createEmptyEntry(),
            status: 'unmatched',
            sourceSig: sig,
          });
          return;
        }

        // 先读取 SQLite 缓存：有缓存先立即渲染，过期或强制刷新时再静默回源
        const cached = await db.readCachedDetail(hikarinagiId);
        const ttlMs = getCacheTtlMs();
        const cacheFresh = Boolean(cached?.detail && Date.now() - cached.fetchedAt < ttlMs);

        if (cached?.detail) {
          setEntry(gameId, {
            status: 'ready',
            hikarinagiId,
            sourceSig: sig,
            detail: cached.detail,
            fetchedAt: cached.fetchedAt,
            fromCache: true,
            refreshing: force || !cacheFresh,
            error: '',
          });
          if (!force && cacheFresh) {
            return;
          }
        }

        const fresh = await api.fetchGalgameDetail(hikarinagiId);
        const fetchedAt = await db.writeCachedDetail(hikarinagiId, fresh);
        setEntry(gameId, {
          status: 'ready',
          hikarinagiId,
          sourceSig: sig,
          detail: fresh,
          fetchedAt,
          fromCache: false,
          refreshing: false,
          error: '',
        });
        if (force) {
          ctx.ui.toast(ctx.i18n.t('sync.updated'), 'success');
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        ctx.logger.warn('拉取 Hikarinagi 详情失败:', msg);
        const latest = getEntry(gameId);
        if (latest.detail && !sourceChanged) {
          setEntry(gameId, { refreshing: false, error: msg });
        } else {
          setEntry(gameId, {
            status: 'error',
            sourceSig: sig,
            detail: null,
            refreshing: false,
            error: msg,
          });
        }
        if (force) {
          ctx.ui.toast(msg, 'error');
        }
      } finally {
        if (inflight.get(gameId) === task) {
          inflight.delete(gameId);
        }
      }
    })();

    inflight.set(gameId, task);
    return task;
  }

  function useGameDetail(game: Game | undefined): DetailEntryState {
    const gameId = game?.id ? String(game.id) : '';
    const sig = sourceSignature(game);
    const [, setTick] = useState(0);

    useEffect(() => {
      if (!gameId) return undefined;
      const unsub = subscribeGame(gameId, () => setTick((n) => n + 1));
      void loadGame(game, { force: false });
      return unsub;
    }, [gameId, sig]);

    void configVersion;
    return getEntry(gameId);
  }

  return {
    getConfig,
    loadGame,
    useGameDetail,
  };
}

export type DetailStore = ReturnType<typeof createDetailStore>;
