import assert from 'node:assert/strict';
import {
  existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync,
} from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

// Exercise the bundle with the same hooks, event dispatch and VNode serializer as LunaBox.
const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const runtime = read('../../../../packages/backend/plugin/sdk_runtime.go')
  .match(/const lunaboxRuntimeJS = `([\s\S]*?)\n`/)[1];
const sdk = 'data:text/javascript;base64,' + Buffer.from(runtime).toString('base64');
registerHooks({ resolve(id, context, next) {
  return id === 'lunabox' || id === 'lunabox/jsx-runtime'
    ? { url: sdk, shortCircuit: true } : next(id, context);
} });
const { apply } = await import('../main.js');
const en = JSON.parse(read('../locales/en-US.json'));
const zh = JSON.parse(read('../locales/zh-CN.json'));
const tw = JSON.parse(read('../locales/zh-TW.json'));
const ja = JSON.parse(read('../locales/ja-JP.json'));
const game = { id: 'g1', path: '/Games/First VN/game.exe', name: 'First VN' };
const root = '/Users/reader/Library/Application Support/org.hitode.launcher/runtime';
const bundled = '/plugins/hitode/bin/hitode-player';
const tick = () => new Promise(resolve => setImmediate(resolve));

function fixture(overrides = {}) {
  const data = new Map();
  const files = new Set([bundled, root, root + '/installed/.ready']);
  const calls = [];
  const configListeners = new Set();
  const registrationOrder = [];
  const state = {
    data, files, calls, cfg: {}, errors: [], registrationOrder,
    configChanged: () => { for (const fn of configListeners) fn(); },
  };
  const ctx = {
    logger: { warn() {} },
    paths: { data: '/Users/reader/data', plugin: '/plugins/hitode' },
    config: {
      get: () => state.cfg,
      define: schema => { state.schema = schema; registrationOrder.push('config.define'); },
      onChange: fn => { configListeners.add(fn); return () => { configListeners.delete(fn); }; },
    },
    storage: { get: k => data.get(k), set: (k, v) => data.set(k, v), delete: k => data.delete(k) },
    fs: {
      exists: async path => files.has(path),
      readDir: async path => {
        assert.equal(path, root);
        return [{ name: 'file', is_dir: false }, { name: 'partial', is_dir: true }, { name: 'installed', is_dir: true }];
      },
    },
    process: { exec: async (file, args) => {
      calls.push([file, args]);
      if (file === 'sh') {
        assert.deepEqual(args, ['-c', 'printf %s "$HOME"']);
        if (state.noShell) throw Error('shell unavailable');
        return { code: 0, stdout: '/Users/reader' };
      }
      assert.deepEqual([file, args], [bundled, ['--list-fonts']]);
      return { code: 0, stdout: 'Hiragino Sans\r\nArial\r\nHiragino Sans\n', ...state.fontResult };
    } },
    i18n: { t: (key, values = {}) => {
      assert.ok(en[key] && zh[key], 'missing translation: ' + key);
      return en[key].replace(/{(\w+)}/g, (_, k) => String(values[k]));
    } },
    launchers: { register: runner => { state.runner = runner; } },
    ui: {
      confirm: async opts => { state.prompt = opts; return state.confirmed ?? false; },
      slot: (name, slot) => {
        registrationOrder.push(name);
        if (name === 'settings.section') state.settingsSlot = slot;
        else if (name === 'game.launch.compat') state.slot = slot;
        else assert.fail('unexpected slot: ' + name);
      },
      select: opts => { state.dialog = opts; return state.selection; },
      toast: (msg, type) => { state.errors.push(msg); state.lastToast = { msg, type }; },
    },
  };
  Object.assign(ctx, overrides);
  apply(ctx);
  state.plan = (options = {}, props = {}) => state.runner.plan({ game: { ...game, ...props }, options });
  return state;
}

test('defaults, scoped registration, locale parity and isolated game directories', async () => {
  const f = fixture();
  for (const locale of [zh, tw, ja]) {
    assert.deepEqual(Object.keys(locale).sort(), Object.keys(en).sort());
    for (const [key, value] of Object.entries(en)) {
      assert.ok(locale[key].trim(), key);
      assert.deepEqual(locale[key].match(/{\w+}/g)?.sort(), value.match(/{\w+}/g)?.sort(), key);
    }
  }
  const config = Object.fromEntries(f.schema.fields.map(field => [field.key, field.default]));
  assert.equal(config.manifestUrl, manifestUrl);
  assert.equal(config.mirrorPrefix, '');
  assert.equal(f.runner.timeout, 600000);
  assert.equal(f.settingsSlot.id, 'hitode-runtime');
  assert.ok(f.registrationOrder.indexOf('settings.section') < f.registrationOrder.indexOf('config.define'));
  assert.equal(f.slot.when({ runner: 'plugin:hitode/hitode' }), true);
  assert.equal(f.slot.when({ runner: 'wine' }), false);
  assert.deepEqual(await f.plan(), {
    file: bundled, args: ['--exe', game.path, '--wine', root + '/installed',
      '--wine-prefix', '/Users/reader/data/prefixes/g1', '--data-dir', '/Users/reader/data/games/g1',
      '--title', game.name, '--codepage', 'auto', '--upscaler', 'anime4k', '--scaling', 'fit', '--volume', '100'],
    dir: '/Games/First VN', env: {}, displayName: game.name,
  });
  assert.ok((await f.plan({}, { id: 'g2' })).args.includes('/Users/reader/data/prefixes/g2'));
  assert.equal(f.calls.length, 1);
});

test('overrides, per-slot font mapping, zero volume and literal quoted arguments', async () => {
  const f = fixture();
  f.cfg = { playerPath: '/custom/player', wineDistPath: '/custom/wine', defaultFont: 'Fallback', fontChinese: 'PingFang SC', fastForwardToggle: true, showFps: true };
  f.files.add('/custom/player').add('/custom/wine');
  f.data.set('game:g1', {
    codepage: '936', upscaler: 'off', scaling: 'stretch', showFps: 'off', volume: '0',
    fontSmoothing: 'off', fontGothic: 'Hiragino Sans', fontMincho: 'Hiragino Mincho ProN', fontChinese: 'Heiti SC',
    fontFile: '/A B.otf', cdromD: '/d.cue', cdromE: '/e.iso', fastForwardToggle: 'off',
  });
  const plan = await f.plan({ wine_prefix: '/override', wine_args: String.raw`'a b' "c d" "" pre" x" C:\Games escaped\ space "say \"hi\"" '$HOME'` },
    { wine_prefix: '/saved', wine_args: 'ignored' });
  assert.equal(f.runner.supportsArgs, false);
  assert.equal(f.runner.supportsPrefix, false);
  assert.deepEqual(plan.args.slice(0, 20), ['--exe', game.path, '--wine', '/custom/wine', '--wine-prefix', '/override',
    '--data-dir', '/Users/reader/data/games/g1', '--title', game.name, '--codepage', '936', '--upscaler', 'off',
    '--scaling', 'stretch', '--volume', '0', '--font-smoothing', 'off']);
  assert.ok(plan.args.includes('*=Fallback'));
  assert.ok(plan.args.includes('ＭＳ ゴシック=Hiragino Sans'));
  assert.ok(plan.args.includes('MS Gothic=Hiragino Sans'));
  assert.ok(plan.args.includes('ＭＳ 明朝=Hiragino Mincho ProN'));
  assert.ok(plan.args.includes('MS Mincho=Hiragino Mincho ProN'));
  assert.ok(plan.args.includes('SimSun=Heiti SC'));
  assert.ok(plan.args.includes('微软雅黑=Heiti SC'));
  assert.ok(!plan.args.includes('--d3d9-sm3') && !plan.args.includes('--no-code-cache') && !plan.args.includes('--show-fps'));
  assert.deepEqual(plan.args.slice(-14), [
    '--font-file', '/A B.otf', '--cdrom', 'D=/d.cue', '--cdrom', 'E=/e.iso',
    'a b', 'c d', '', 'pre x', 'C:\\Games', 'escaped space', 'say "hi"', '$HOME',
  ]);
  assert.equal(plan.file, '/custom/player');
  assert.equal(f.calls.length, 0);
  f.data.clear();
  const inherited = await f.plan({}, { wine_prefix: '/saved', wine_args: 'one two' });
  assert.ok(inherited.args.includes('/saved') && inherited.args.includes('*=Fallback') && inherited.args.includes('SimHei=PingFang SC') && inherited.args.includes('--fast-forward-toggle') && inherited.args.includes('--show-fps'));
  assert.deepEqual(inherited.args.slice(-2), ['one', 'two']);
  await assert.rejects(f.plan({ wine_args: '"open' }), /quotation mark/);
});

test('fallback discovery, both Wine markers, cached home fallback and actionable failures', async () => {
  const f = fixture();
  f.cfg = { playerPath: '/gone', wineDistPath: '/gone' };
  f.noShell = true;
  f.files.delete(root + '/installed/.ready');
  f.files.add(root + '/installed/lib/wine');
  assert.ok((await f.plan()).args.includes(root + '/installed'));
  f.files.delete(root);
  assert.deepEqual(await f.plan(), { cancel: true, reason: en.runtimeInstallCancelled });
  assert.equal(f.calls.length, 1);
  f.files.delete(bundled);
  assert.deepEqual(await f.plan(), { cancel: true, reason: en.runtimeInstallCancelled });
  assert.deepEqual(f.prompt, { title: en.installPromptTitle, message: en.installPromptMessage,
    confirmText: en.installRuntime, cancelText: en.cancel });
  await assert.rejects(f.plan({}, { path: '' }), /executable/);
});

function findNode(node, predicate) {
  if (!node || typeof node !== 'object') return undefined;
  if (predicate(node)) return node;
  if (Array.isArray(node.c)) {
    for (const child of node.c) {
      const match = findNode(child, predicate);
      if (match) return match;
    }
  }
  return undefined;
}

function mountSlot(slot, props = {}, id = 'panel') {
  let tree;
  const history = [];
  globalThis.__lunabox_commitTree = (_, version, json, error) => {
    assert.equal(error, '');
    tree = JSON.parse(json);
    history.push(tree);
  };
  const dispatch = (node, event, value) => {
    assert.ok(node?.on?.[event]);
    globalThis.__lunabox_ui_dispatch(id, 0, node.on[event], JSON.stringify(value));
  };
  const row = (key, scope = tree) => findNode(scope, n => n.k === key);
  const button = (label, scope = tree) => findNode(scope, n => n.t === 'Button' && n.p?.label === en[label]);
  globalThis.__lunabox_ui_mount(id, slot.render, JSON.stringify(props));
  return { row, button, dispatch, history, get tree() { return tree; }, close() {
    globalThis.__lunabox_ui_unmount(id);
    delete globalThis.__lunabox_commitTree;
  } };
}

const mountPanel = f => mountSlot(f.slot, { gameId: 'g1' }, 'panel');
const mountSettings = f => mountSlot(f.settingsSlot, {}, 'settings');

test('slot persists edits, selects per-slot fonts, handles failure and discards a choice after reset', async () => {
  const f = fixture();
  const panel = mountPanel(f);
  const { row, button, dispatch } = panel;
  try {
    await tick();
    // Runtime download/update lives in plugin settings, not the game launch panel.
    assert.equal(row('runtime-notice'), undefined);
    assert.equal(button('updateRuntime'), undefined);
    assert.equal(button('installRuntime'), undefined);
    assert.equal(row('cdromE'), undefined);
    dispatch(row('codepage').c[1], 'change', '936');
    dispatch(row('upscaler').c[1], 'change', 'k7');
    dispatch(row('cdromD').c[1], 'change', '/disc1.iso');
    await tick();
    assert.ok(row('cdromE'));
    assert.deepEqual(f.data.get('game:g1'), { codepage: '936', upscaler: 'k7', cdromD: '/disc1.iso' });

    f.selection = 'Arial';
    dispatch(button('chooseFont', row('fontChinese')), 'press');
    await tick();
    assert.deepEqual(f.dialog.options.map(o => o.value), ['__auto__', 'Arial', 'Hiragino Sans']);
    assert.equal(f.data.get('game:g1').fontChinese, 'Arial');
    assert.ok(button('restoreAuto', row('fontChinese')));

    // Restore automatic font selection via inline button.
    dispatch(button('restoreAuto', row('fontChinese')), 'press');
    await tick();
    assert.equal(f.data.get('game:g1').fontChinese, '');

    // Choosing __auto__ inside modal clears override too (and uses cached font list).
    f.selection = '__auto__';
    dispatch(button('chooseFont', row('fontGothic')), 'press');
    await tick();
    assert.equal(f.data.get('game:g1').fontGothic, '');

    // Switching player invalidates font cache and surfaces exec failure.
    f.cfg = { playerPath: '/custom/player' };
    f.files.add('/custom/player');
    f.configChanged();
    await tick();
    f.fontResult = { code: 1, stderr: 'font service unavailable' };
    const prevExec = f.calls.length;
    f.data.set('game:other', { scaling: 'fit' });
    dispatch(button('reset'), 'press');
    await tick();
    assert.equal(f.data.has('game:g1'), false);
    assert.equal(row('codepage').c[1].p.value, '');
    assert.ok(f.data.has('game:other'));
    assert.equal(f.calls.length, prevExec);

    // Missing runtime shows a read-only warning notice without install/update buttons.
    f.cfg = { playerPath: '/missing', wineDistPath: '/missing' };
    f.files.clear();
    f.configChanged();
    await tick();
    const notice = row('runtime-notice');
    assert.ok(notice);
    assert.deepEqual(row('runtime-badges', notice).c.map(n => n.p.tone), ['warning', 'warning']);
    assert.equal(button('installRuntime'), undefined);
    assert.equal(button('updateRuntime'), undefined);
  } finally {
    panel.close();
  }
});

test('plugin settings always displays runtime status badges when ready or missing', async () => {
  const f = fixture();
  const panel = mountSettings(f);
  try {
    await tick();
    assert.deepEqual(panel.row('runtime-badges').c.map(n => n.p.tone), ['success', 'success']);
    assert.equal(panel.button('updateRuntime').p.variant, 'secondary');

    f.cfg = { playerPath: '/missing', wineDistPath: '/missing' };
    f.files.clear();
    f.configChanged();
    await tick();
    assert.deepEqual(panel.row('runtime-badges').c.map(n => n.p.tone), ['warning', 'warning']);
    assert.equal(panel.button('installRuntime').p.variant, 'primary');
  } finally {
    panel.close();
  }
});

const manifestUrl = 'https://github.com/Saramanda9988/hitode/releases/download/player-latest/manifest.json';
const playerUrl = manifestUrl.replace('manifest.json', 'hitode-player-macos-arm64.tar.gz');
const wineUrl = 'https://github.com/hitode-project/hitode/releases/download/wine-dist-11.0-6/hitode-wine-11.0-sse.tar.xz';
const mirror = 'https://gh-proxy.com/';

test('passes the LunaBox Dock fallback only when the icon is present', async () => {
  const f = fixture();
  const icon = '/plugins/hitode/assets/lunabox-icon.png';
  assert.ok(!(await f.plan()).args.includes('--icon'));
  f.files.add(icon);
  const { args } = await f.plan();
  assert.deepEqual(args.slice(args.indexOf('--icon'), args.indexOf('--icon') + 2), ['--icon', icon]);
  assert.ok(existsSync(new URL('../assets/lunabox-icon.png', import.meta.url)));
});

// Feed curl local tarballs instead of contacting GitHub. The checksum, extraction,
// chmod, moves, and receipt reads/writes use the same tools and filesystem as the host.
function releaseFixture(t, { binary, directory, flatWine = false } = {}) {
  const base = mkdtempSync(fileURLToPath(new URL('../.test-runtime-', import.meta.url)));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const data = join(base, 'data with spaces');
  const paths = { plugin: join(base, 'plugin'), data };
  const runtime = join(data, 'runtime');
  const receipt = join(runtime, 'installed.json');
  const commands = [];
  const downloads = [];
  const requests = [];
  const archives = new Map();
  const manifest = {
    schemaVersion: 1,
    player: { version: 'v1', url: playerUrl, binary },
    wine: { id: 'wine11-sse', url: wineUrl, directory },
  };
  function pack(component, content) {
    const player = component === 'player';
    const dir = join(base, component);
    const filename = player ? binary || 'hitode-player' : join(flatWine ? '' : directory || '', 'lib/wine/test.so');
    mkdirSync(dirname(join(dir, filename)), { recursive: true });
    writeFileSync(join(dir, filename), content);
    const archive = join(base, player ? 'release.tar.gz' : 'release.tar.xz');
    execFileSync('tar', [player ? '-czf' : '-cJf', archive, '-C', dir, '.']);
    manifest[component].sha256 = createHash('sha256').update(readFileSync(archive)).digest('hex').toUpperCase();
    archives.set(manifest[component].url, pathToFileURL(archive).href);
  }
  pack('player', 'first player');
  pack('wine', 'first wine');
  const f = fixture({
    paths,
    fs: {
      exists: async path => existsSync(path),
      readFile: async path => readFileSync(path, 'utf8'),
      writeFile: async (path, content) => writeFileSync(path, content),
      mkdir: async path => mkdirSync(path, { recursive: true }),
      remove: async path => rmSync(path, { recursive: true, force: true }),
      readDir: async path => readdirSync(path, { withFileTypes: true }).map(e => ({ name: e.name, is_dir: e.isDirectory() })),
    },
    process: { exec: async (cmd, args, opts) => {
      commands.push({ cmd, args, opts });
      if (cmd === 'sh') return { code: 0, stdout: join(base, 'home') };
      if (cmd === 'curl') {
        const url = args.at(-1);
        downloads.push(url);
        assert.deepEqual(args.slice(0, 4), ['-fSL', '--retry', '3', '-o']);
        assert.equal(opts.timeout, 300000);
        const archive = archives.get(url) ?? archives.get(url.replace(mirror, ''));
        assert.ok(archive, 'unknown archive URL: ' + url);
        args = [...args.slice(0, -1), archive];
      }
      if (f.failCommand?.(cmd, args)) return { code: 29, stderr: 'fixture failure' };
      const res = spawnSync(cmd, args, { encoding: 'utf8', timeout: opts.timeout });
      if (res.error) throw res.error;
      return { code: res.status, stderr: res.stderr, stdout: res.stdout };
    } },
  });
  f.confirmed = true;
  t.mock.method(globalThis, 'fetch', async url => {
    requests.push(url);
    return Response.json(manifest, { status: f.status ?? 200 });
  });
  Object.assign(f, { manifest, commands, downloads, requests, pack, receipt, runtime,
    managed: join(runtime, 'player/hitode-player'), wine: join(runtime, 'wine', manifest.wine.id),
    metadata: () => JSON.parse(readFileSync(receipt, 'utf8')),
  });
  return f;
}

test('first launch installs a matching pair once for concurrent plans and re-resolves both paths', async t => {
  const f = releaseFixture(t);
  f.confirmed = false;
  assert.deepEqual(await f.plan(), { cancel: true, reason: en.runtimeInstallCancelled });
  assert.deepEqual(f.requests, []);
  assert.ok(!existsSync(f.runtime));

  f.confirmed = true;
  f.cfg = { mirrorPrefix: mirror.slice(0, -1) };
  const [plan, other] = await Promise.all([f.plan(), f.plan()]);
  assert.deepEqual(plan, other);
  assert.equal(plan.file, f.managed);
  assert.ok(plan.args.includes(f.wine));
  assert.deepEqual(f.requests, [mirror + manifestUrl]);
  assert.deepEqual(f.downloads, [mirror + playerUrl, mirror + wineUrl]);
  const saved = f.metadata();
  assert.deepEqual(saved, { playerVersion: 'v1', playerSha256: f.manifest.player.sha256,
    wineId: f.manifest.wine.id, wineSha256: f.manifest.wine.sha256, updatedAt: saved.updatedAt });
  assert.ok(Number.isFinite(Date.parse(saved.updatedAt)));
  assert.equal(statSync(f.managed).mode & 0o777, 0o755);
  assert.equal(readFileSync(join(f.wine, 'lib/wine/test.so'), 'utf8'), 'first wine');
  assert.ok(existsSync(join(f.wine, '.ready')));
  assert.deepEqual(readdirSync(join(f.runtime, 'tmp')), []);
  assert.deepEqual(f.commands.filter(c => c.cmd === 'shasum').map(c => [c.args.slice(0, 2), c.opts.timeout]),
    [[['-a', '256'], 60000], [['-a', '256'], 60000]]);
  assert.deepEqual(f.commands.filter(c => c.cmd === 'tar').map(c => [c.args[0], c.opts.timeout]),
    [['-xzf', 60000], ['-xJf', 180000]]);

  const manual = join(f.runtime, 'manual');
  mkdirSync(manual);
  const manualPlayer = join(manual, 'my-player');
  writeFileSync(manualPlayer, 'custom player', { mode: 0o755 });
  f.cfg = { playerPath: manualPlayer, wineDistPath: manual };
  assert.equal((await f.plan()).file, manualPlayer);
  assert.ok((await f.plan()).args.includes(manual));
  f.cfg = {};
  rmSync(f.receipt);
  assert.ok((await f.plan()).args.includes(f.wine));
  assert.equal(f.requests.length, 1);
});

test('managed paths take priority over the bundled player and Hitode.app', async () => {
  const f = fixture();
  const runtime = '/Users/reader/data/runtime';
  const managed = runtime + '/player/hitode-player';
  const wine = runtime + '/wine';
  f.files.add(managed).add(wine + '/chosen/.ready').add(runtime + '/installed.json');
  const ctxFiles = {
    exists: async path => f.files.has(path),
    readFile: async () => JSON.stringify({ wineId: 'chosen' }),
    readDir: async () => [{ name: 'other', is_dir: true }, { name: 'chosen', is_dir: true }],
  };
  const installed = fixture({ fs: ctxFiles });
  f.files.add(wine).add(wine + '/other/lib/wine');
  assert.equal((await installed.plan()).file, managed);
  assert.ok((await installed.plan()).args.includes(wine + '/chosen'));
  f.files.delete(wine + '/chosen/.ready');
  assert.ok((await installed.plan()).args.includes(wine + '/other'));
});

test('settings install shows progress and version, then updates just the changed or missing component', async t => {
  const f = releaseFixture(t, { binary: 'bin/player', directory: 'wine11-sse-strip' });
  f.cfg = { manifestUrl: mirror + manifestUrl, mirrorPrefix: mirror + '/' };
  const panel = mountSettings(f);
  t.after(panel.close);
  await tick();

  async function press(label) {
    const button = panel.button(label);
    assert.ok(button);
    assert.ok(!button.p.disabled);
    panel.dispatch(button, 'press');
    await tick();
  }

  assert.deepEqual(panel.row('runtime-badges').c.map(n => n.p.tone), ['warning', 'warning']);
  await press('installRuntime');
  assert.deepEqual(f.requests, [mirror + manifestUrl]); // Already mirrored manifest.
  assert.deepEqual(f.downloads, [mirror + playerUrl, mirror + wineUrl]);
  for (const key of ['fetchingManifest', 'downloadingPlayer', 'downloadingWine', 'extractingWine']) {
    assert.ok(panel.history.some(tree =>
      findNode(tree, n => n.t === 'Text' && n.p?.text === en[key]) &&
      findNode(tree, n => n.t === 'Button' && n.p?.loading)), key);
  }
  // Status badges and installed version remain visible after installation completes.
  assert.deepEqual(panel.row('runtime-badges').c.map(n => n.p.tone), ['success', 'success', undefined]);
  const versionBadge = findNode(panel.tree, n => n.t === 'Badge' && n.p?.label === 'Runtime · v1');
  assert.ok(versionBadge);
  assert.deepEqual(f.lastToast, { type: 'success', msg: 'Hitode runtime v1 is ready.' });
  const saved = f.metadata();
  await press('updateRuntime');
  assert.equal(f.downloads.length, 2);
  assert.deepEqual(f.metadata(), saved);
  assert.equal(f.lastToast.msg, 'Hitode runtime v1 is up to date.');

  f.manifest.player.version = 'v2';
  f.pack('player', 'second player');
  await press('updateRuntime');
  assert.deepEqual(f.downloads.slice(2), [mirror + playerUrl]);
  assert.equal(readFileSync(f.managed, 'utf8'), 'second player');
  assert.equal(f.metadata().playerVersion, 'v2');

  f.pack('wine', 'second wine');
  await press('updateRuntime');
  assert.deepEqual(f.downloads.slice(3), [mirror + wineUrl]);
  assert.equal(readFileSync(join(f.wine, 'lib/wine/test.so'), 'utf8'), 'second wine');
  assert.ok(!existsSync(join(f.wine, 'wine11-sse-strip')));

  rmSync(f.managed);
  await press('updateRuntime');
  assert.deepEqual(f.downloads.slice(4), [mirror + playerUrl]);
  rmSync(f.wine, { recursive: true });
  await press('updateRuntime');
  assert.deepEqual(f.downloads.slice(5), [mirror + wineUrl]);
});

test('bad manifests and corrupt archives leave a fresh install retryable', async t => {
  const f = releaseFixture(t, { directory: 'optional-folder', flatWine: true });
  f.status = 404;
  await assert.rejects(f.plan(), /HTTP 404/);
  f.status = 200;
  const { url } = f.manifest.wine;
  delete f.manifest.wine.url;
  await assert.rejects(f.plan(), /manifest.*invalid/);
  f.manifest.wine.url = url;
  const { id } = f.manifest.wine;
  f.manifest.wine.id = '../other';
  await assert.rejects(f.plan(), /manifest.*invalid/);
  f.manifest.wine.id = id;
  assert.equal(f.downloads.length, 0);
  f.failCommand = cmd => cmd === 'curl';
  await assert.rejects(f.plan(), /curl.*29.*fixture failure/);
  f.failCommand = undefined;
  for (const [key, name] of [['player', 'hitode-player'], ['wine', 'Wine']]) {
    const { sha256 } = f.manifest[key];
    f.manifest[key].sha256 = '0'.repeat(64);
    await assert.rejects(f.plan(), new RegExp('SHA-256.*' + name));
    assert.ok(!existsSync(f.receipt) && !existsSync(f.managed) && !existsSync(f.wine));
    assert.deepEqual(readdirSync(join(f.runtime, 'tmp')), []);
    f.manifest[key].sha256 = sha256;
  }
  assert.equal((await f.plan()).file, f.managed);
  assert.ok(existsSync(join(f.wine, 'lib/wine')));
});

test('failed replacement restores the working pair and surfaces the command error in the panel', async t => {
  const f = releaseFixture(t);
  await f.plan();
  const saved = f.metadata();
  const panel = mountSettings(f);
  t.after(panel.close);
  await tick();
  f.pack('wine', 'new wine');
  f.pack('player', 'new player');
  f.failCommand = (cmd, args) => cmd === 'mv' && args[2] === f.wine && args[1].endsWith('/wine');
  panel.dispatch(panel.button('updateRuntime'), 'press');
  await tick();
  assert.equal(f.lastToast.type, 'error');
  assert.match(f.lastToast.msg, /mv.*29.*fixture failure/);
  assert.deepEqual(saved, f.metadata());
  assert.equal(readFileSync(f.managed, 'utf8'), 'first player');
  assert.equal(readFileSync(join(f.wine, 'lib/wine/test.so'), 'utf8'), 'first wine');
  assert.deepEqual(readdirSync(join(f.runtime, 'tmp')), []);
});
