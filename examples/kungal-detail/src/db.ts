import type { Context } from 'lunabox';

export interface CachedRow<T> {
  value: T;
  fetchedAt: number;
}

export interface BindingRow {
  workId: string;
  manual: boolean;
  matchedTitle: string;
  updatedAt: number;
}

/**
 * 插件独立的 SQLite：
 * - api_cache：接口响应缓存，键形如 work:34、series:625
 * - game_bindings：本地游戏 → 鲲 Galgame 作品 id；work_id 为空表示「没匹配上」的负缓存
 */
export function createCacheDB(ctx: Context) {
  let ready: Promise<unknown> | null = null;

  function ensure(): Promise<unknown> {
    if (!ready) {
      ready = ctx.db
        .transaction([
          {
            sql: `CREATE TABLE IF NOT EXISTS api_cache (
              cache_key TEXT PRIMARY KEY,
              payload TEXT NOT NULL,
              fetched_at INTEGER NOT NULL
            )`,
          },
          {
            sql: `CREATE TABLE IF NOT EXISTS game_bindings (
              local_game_id TEXT PRIMARY KEY,
              work_id TEXT NOT NULL,
              manual INTEGER NOT NULL DEFAULT 0,
              matched_title TEXT NOT NULL DEFAULT '',
              updated_at INTEGER NOT NULL
            )`,
          },
        ])
        .catch((err) => {
          ready = null;
          ctx.logger.error('初始化鲲 Galgame 缓存数据库失败:', err);
          throw err;
        });
    }
    return ready;
  }

  async function readCache<T>(key: string): Promise<CachedRow<T> | null> {
    await ensure();
    const row = await ctx.db.queryOne<{ payload: string; fetched_at: number }>(
      'SELECT payload, fetched_at FROM api_cache WHERE cache_key = ?',
      [key],
    );
    if (!row?.payload) return null;
    try {
      return { value: JSON.parse(String(row.payload)) as T, fetchedAt: Number(row.fetched_at || 0) };
    } catch {
      return null;
    }
  }

  async function writeCache(key: string, value: unknown): Promise<number> {
    await ensure();
    const now = Date.now();
    await ctx.db.exec(
      `INSERT INTO api_cache (cache_key, payload, fetched_at) VALUES (?, ?, ?)
       ON CONFLICT(cache_key) DO UPDATE SET payload = excluded.payload, fetched_at = excluded.fetched_at`,
      [key, JSON.stringify(value), now],
    );
    return now;
  }

  async function readBinding(localGameId: string): Promise<BindingRow | null> {
    await ensure();
    const row = await ctx.db.queryOne<{
      work_id: string;
      manual: number;
      matched_title: string;
      updated_at: number;
    }>('SELECT work_id, manual, matched_title, updated_at FROM game_bindings WHERE local_game_id = ?', [
      localGameId,
    ]);
    if (!row) return null;
    return {
      workId: String(row.work_id || ''),
      manual: Number(row.manual || 0) === 1,
      matchedTitle: String(row.matched_title || ''),
      updatedAt: Number(row.updated_at || 0),
    };
  }

  async function writeBinding(localGameId: string, workId: string, manual: boolean, title: string) {
    await ensure();
    await ctx.db.exec(
      `INSERT INTO game_bindings (local_game_id, work_id, manual, matched_title, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(local_game_id) DO UPDATE SET
         work_id = excluded.work_id,
         manual = excluded.manual,
         matched_title = excluded.matched_title,
         updated_at = excluded.updated_at`,
      [localGameId, workId || '', manual ? 1 : 0, title || '', Date.now()],
    );
  }

  async function deleteBinding(localGameId: string) {
    await ensure();
    await ctx.db.exec('DELETE FROM game_bindings WHERE local_game_id = ?', [localGameId]);
  }

  return { readCache, writeCache, readBinding, writeBinding, deleteBinding };
}

export type CacheDB = ReturnType<typeof createCacheDB>;
