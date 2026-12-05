import type { Context } from 'lunabox';

export const defaultManifestUrl = 'https://github.com/Saramanda9988/hitode/releases/download/player-latest/manifest.json';

export interface RuntimeConfig {
  playerPath: string;
  wineDistPath: string;
  manifestUrl: string;
  mirrorPrefix: string;
}

interface RuntimeManifest {
  schemaVersion?: number;
  player: { version: string; commit?: string; url: string; sha256: string; binary?: string };
  wine: { id: string; url: string; sha256: string; directory?: string };
}

interface InstalledRuntime {
  playerVersion: string;
  playerSha256: string;
  wineId: string;
  wineSha256: string;
  updatedAt: string;
}

export type InstallStage = 'fetchingManifest' | 'downloadingPlayer' | 'downloadingWine' | 'extractingWine';
type InstallResult = { updated: boolean; playerVersion: string; wineId: string };

function applyMirror(url: string, mirror: string): string {
  const prefix = mirror.trim().replace(/\/+$/, '');
  return prefix && url.startsWith('https://github.com/') && !url.startsWith(prefix + '/')
    ? prefix + '/' + url : url;
}

function validName(name: unknown): name is string {
  return typeof name === 'string' && !!name.trim() && name !== '.' && name !== '..' && !/[\/\\\x00]/.test(name);
}

function validArchivePath(path: unknown): boolean {
  return path === undefined || path === '' || (typeof path === 'string' && path.split('/').every(validName));
}

function validManifest(value: unknown): value is RuntimeManifest {
  const m = value as Partial<RuntimeManifest> | null;
  const validAsset = (asset?: { url: string; sha256: string }) =>
    typeof asset?.url === 'string' && /^https?:\/\//i.test(asset.url) &&
    typeof asset.sha256 === 'string' && /^[a-f\d]{64}$/i.test(asset.sha256);
  return !!m?.player && !!m.wine && typeof m.player.version === 'string' && !!m.player.version.trim() &&
    validAsset(m.player) && validAsset(m.wine) && validName(m.wine.id) &&
    validArchivePath(m.player.binary) && validArchivePath(m.wine.directory);
}

export function createRuntime(ctx: Context) {
  const t = ctx.i18n.t;
  const root = `${ctx.paths.data}/runtime`;
  const playerPath = `${root}/player/hitode-player`;
  const wineRoot = `${root}/wine`;
  const receipt = `${root}/installed.json`;

  let homePromise: Promise<string> | undefined;
  function home(): Promise<string> {
    // Portable plugin data may live on a different volume from the user's home.
    homePromise ??= (async () => {
      const fallback = ctx.paths.data.match(/^\/Users\/[^/]+/)?.[0] ?? '';
      try {
        const result = await ctx.process.exec('sh', ['-c', 'printf %s "$HOME"'], { timeout: 2000 });
        if (result.code === 0 && result.stdout.startsWith('/')) return result.stdout;
      } catch {
        // The data directory can still identify a conventional macOS home.
      }
      return fallback;
    })();
    return homePromise;
  }

  async function absolutePath(value: string): Promise<string> {
    const path = value.trim();
    if (path.startsWith('~/')) {
      const base = await home();
      return base ? base + path.slice(1) : '';
    }
    return path.startsWith('/') ? path : '';
  }

  async function readInstalled(): Promise<Partial<InstalledRuntime>> {
    if (!await ctx.fs.exists(receipt)) return {};
    try {
      const saved = JSON.parse(await ctx.fs.readFile(receipt));
      if (!saved || typeof saved !== 'object') return {};
      return Object.fromEntries(Object.entries(saved).filter(([, value]) => typeof value === 'string'));
    } catch (err) {
      ctx.logger.warn(String(err));
      return {};
    }
  }

  async function resolvePlayerPath(cfg: RuntimeConfig): Promise<string> {
    const custom = await absolutePath(cfg.playerPath);
    if (custom && await ctx.fs.exists(custom)) return custom;
    if (await ctx.fs.exists(playerPath)) return playerPath;
    const bundled = `${ctx.paths.plugin}/bin/hitode-player`;
    return await ctx.fs.exists(bundled) ? bundled : '';
  }

  async function isReadyWineDir(dir: string): Promise<boolean> {
    return await ctx.fs.exists(dir + '/.ready') || await ctx.fs.exists(dir + '/lib/wine');
  }

  async function scanWine(parent: string): Promise<string> {
    if (!await ctx.fs.exists(parent)) return '';
    const entries = await ctx.fs.readDir(parent).catch(err => {
      ctx.logger.warn(String(err));
      return [];
    });
    for (const entry of entries) {
      const path = `${parent}/${entry.name}`;
      if (entry.is_dir && await isReadyWineDir(path)) return path;
    }
    return '';
  }

  async function resolveWineDistPath(cfg: RuntimeConfig): Promise<string> {
    const custom = await absolutePath(cfg.wineDistPath);
    if (custom && await ctx.fs.exists(custom)) return custom;
    const { wineId } = await readInstalled();
    if (validName(wineId) && await isReadyWineDir(`${wineRoot}/${wineId}`)) return `${wineRoot}/${wineId}`;
    const managed = await scanWine(wineRoot);
    if (managed) return managed;
    const base = await home();
    return base ? scanWine(`${base}/Library/Application Support/org.hitode.launcher/runtime`) : '';
  }

  let activeInstall: Promise<InstallResult> | undefined;
  let stage: InstallStage | null = null;
  const listeners = new Set<(value: InstallStage | null) => void>();

  function subscribeStage(fn: (value: InstallStage | null) => void) {
    listeners.add(fn);
    if (stage) fn(stage);
    return () => { listeners.delete(fn); };
  }

  function report(next: InstallStage | null) {
    stage = next;
    for (const listener of listeners) listener(next);
  }

  async function exec(command: string, args: string[], timeout = 60000) {
    const result = await ctx.process.exec(command, args, { timeout });
    if (result.code !== 0 || result.timedOut) {
      throw new Error(t('commandError', { command, code: result.code, detail: result.stderr.trim() }));
    }
    return result.stdout;
  }

  async function download(asset: { url: string; sha256: string }, mirror: string, archive: string, name: string) {
    const url = applyMirror(asset.url, mirror);
    if (!/^https?:\/\//i.test(url)) throw new Error(t('invalidManifest'));
    await exec('curl', ['-fSL', '--retry', '3', '-o', archive, url], 300000);
    const output = await exec('shasum', ['-a', '256', archive]);
    const actual = output.trim().split(/\s+/, 1)[0];
    if (actual.toLowerCase() !== asset.sha256.toLowerCase()) {
      throw new Error(t('checksumError', { name }));
    }
  }

  async function install(cfg: RuntimeConfig): Promise<InstallResult> {
    report('fetchingManifest');
    const url = applyMirror(cfg.manifestUrl.trim() || defaultManifestUrl, cfg.mirrorPrefix);
    const response = await fetch(url);
    if (!response.ok) throw new Error(t('manifestHttpError', { status: response.status }));
    const manifest: unknown = await response.json().catch(() => null);
    if (!validManifest(manifest)) throw new Error(t('invalidManifest'));
    const { player, wine } = manifest;
    const result = { playerVersion: player.version, wineId: wine.id };
    const installed = await readInstalled();
    const winePath = `${wineRoot}/${wine.id}`;
    const needPlayer = !await ctx.fs.exists(playerPath) ||
      installed.playerSha256?.toLowerCase() !== player.sha256.toLowerCase();
    const needWine = !await isReadyWineDir(winePath) ||
      installed.wineSha256?.toLowerCase() !== wine.sha256.toLowerCase();
    if (!needPlayer && !needWine) return { updated: false, ...result };

    const tmp = `${root}/tmp`;
    await ctx.fs.mkdir(tmp);
    await ctx.fs.mkdir(`${root}/player`);
    await ctx.fs.mkdir(wineRoot);
    const work = `${tmp}/install-${crypto.randomUUID()}`;
    await ctx.fs.mkdir(work);
    const replacements: Array<[string, string]> = [];
    const moves: Array<[string, string]> = [];
    async function move(from: string, to: string) {
      await exec('mv', ['-f', from, to]);
      moves.push([from, to]);
    }
    let clean = true;
    try {
      if (needPlayer) {
        report('downloadingPlayer');
        const archive = `${work}/player.tar.gz`;
        const dir = `${work}/player`;
        await download(player, cfg.mirrorPrefix, archive, 'hitode-player');
        await ctx.fs.mkdir(dir);
        await exec('tar', ['-xzf', archive, '-C', dir]);
        const binary = `${dir}/${player.binary || 'hitode-player'}`;
        await exec('chmod', ['755', binary]);
        replacements.push([binary, playerPath]);
      }
      if (needWine) {
        report('downloadingWine');
        const archive = `${work}/wine.tar.xz`;
        const dir = `${work}/wine`;
        await download(wine, cfg.mirrorPrefix, archive, 'Wine');
        report('extractingWine');
        await ctx.fs.mkdir(dir);
        await exec('tar', ['-xJf', archive, '-C', dir], 180000);
        const subdir = wine.directory && `${dir}/${wine.directory}`;
        const source = subdir && await ctx.fs.exists(subdir) ? subdir : dir;
        await ctx.fs.writeFile(source + '/.ready', '');
        replacements.push([source, winePath]);
      }
      const metadata: InstalledRuntime = {
        ...result, playerSha256: player.sha256, wineSha256: wine.sha256, updatedAt: new Date().toISOString(),
      };
      const stagedReceipt = `${work}/installed.json`;
      await ctx.fs.writeFile(stagedReceipt, JSON.stringify(metadata, null, 2));
      replacements.push([stagedReceipt, receipt]);

      // Retire the old hashes before publishing either asset. An interrupted
      // installation will then recheck both downloads on the next attempt.
      if (await ctx.fs.exists(receipt)) await move(receipt, `${work}/previous-receipt`);
      for (const [source, dest] of replacements) {
        if (await ctx.fs.exists(dest)) await move(dest, `${work}/previous-${moves.length}`);
        await move(source, dest);
      }
      return { updated: true, ...result };
    } catch (err) {
      for (const [from, to] of moves.reverse()) {
        try {
          await exec('mv', ['-f', to, from]);
        } catch (restoreError) {
          clean = false;
          ctx.logger.warn(String(restoreError), work);
          break;
        }
      }
      throw err;
    } finally {
      if (clean) await ctx.fs.remove(work).catch(err => ctx.logger.warn(String(err)));
    }
  }

  function installOrUpdateRuntime(cfg: RuntimeConfig, onStage?: (value: InstallStage) => void) {
    const unsubscribe = onStage && subscribeStage(next => { if (next) onStage(next); });
    activeInstall ??= install(cfg).finally(() => {
      activeInstall = undefined;
      report(null);
    });
    return unsubscribe ? activeInstall.finally(unsubscribe) : activeInstall;
  }

  return { readInstalled, resolvePlayerPath, resolveWineDistPath, installOrUpdateRuntime, subscribeStage };
}
