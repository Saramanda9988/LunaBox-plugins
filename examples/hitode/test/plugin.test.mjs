import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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

function fixture() {
  const data = new Map();
  const files = new Set([bundled, root, root + '/installed/.ready']);
  const calls = [];
  const state = { data, files, calls, cfg: {}, errors: [] };
  const ctx = {
    logger: { warn() {} },
    paths: { data: '/Users/reader/data', plugin: '/plugins/hitode' },
    config: {
      get: () => state.cfg,
      define: schema => { state.schema = schema; },
      onChange: fn => { state.configChanged = fn; return () => {}; },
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
      slot: (name, slot) => { assert.equal(name, 'game.launch.compat'); state.slot = slot; },
      select: opts => { state.dialog = opts; return state.selection; },
      toast: msg => state.errors.push(msg),
    },
  };
  apply(ctx);
  state.plan = (options = {}, props = {}) => state.runner.plan({ game: { ...game, ...props }, options });
  return state;
}

test('defaults, scoped registration, locale parity and isolated game directories', async () => {
  const f = fixture();
  assert.deepEqual(Object.keys(en).sort(), Object.keys(zh).sort());
  assert.deepEqual(Object.keys(en).sort(), Object.keys(tw).sort());
  assert.deepEqual(Object.keys(en).sort(), Object.keys(ja).sort());
  assert.equal(f.schema.fields.length, 9);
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

test('overrides, zero volume, raw font mapping and literal quoted arguments', async () => {
  const f = fixture();
  f.cfg = { playerPath: '/custom/player', wineDistPath: '/custom/wine', defaultFont: 'Fallback', fastForwardToggle: true };
  f.files.add('/custom/player').add('/custom/wine');
  f.data.set('game:g1', { codepage: '932', upscaler: 'off', scaling: 'stretch', volume: '0',
    fontSmoothing: 'off', fontFamily: 'MS Gothic=Hiragino Sans', fontFile: '/A B.otf',
    cdromD: '/d.cue', cdromE: '/e.iso', fastForwardToggle: 'off', d3d9Sm3: true, noCodeCache: true });
  const plan = await f.plan({ wine_prefix: '/override', wine_args: String.raw`'a b' "c d" "" pre" x" C:\Games escaped\ space "say \"hi\"" '$HOME'` },
    { wine_prefix: '/saved', wine_args: 'ignored' });
  assert.deepEqual(plan.args, ['--exe', game.path, '--wine', '/custom/wine', '--wine-prefix', '/override',
    '--data-dir', '/Users/reader/data/games/g1', '--title', game.name, '--codepage', '932', '--upscaler', 'off',
    '--scaling', 'stretch', '--volume', '0', '--font-smoothing', 'off', '--font', 'MS Gothic=Hiragino Sans',
    '--font-file', '/A B.otf', '--cdrom', 'D=/d.cue', '--cdrom', 'E=/e.iso', '--d3d9-sm3', '--no-code-cache',
    'a b', 'c d', '', 'pre x', 'C:\\Games', 'escaped space', 'say "hi"', '$HOME']);
  assert.equal(plan.file, '/custom/player');
  assert.equal(f.calls.length, 0);
  f.data.clear();
  const inherited = await f.plan({}, { wine_prefix: '/saved', wine_args: 'one two' });
  assert.ok(inherited.args.includes('/saved') && inherited.args.includes('*=Fallback') && inherited.args.includes('--fast-forward-toggle'));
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
  await assert.rejects(f.plan(), /Hitode\.app.*wineDistPath/);
  assert.equal(f.calls.length, 1);
  f.files.delete(bundled);
  await assert.rejects(f.plan(), /bin\/hitode-player.*playerPath/);
  await assert.rejects(f.plan({}, { path: '' }), /executable/);
});

test('slot persists edits, selects fonts, handles failure and discards a choice after reset', async () => {
  const f = fixture();
  let tree;
  globalThis.__lunabox_commitTree = (_, version, json, error) => {
    assert.equal(error, '');
    tree = JSON.parse(json);
  };
  const dispatch = (node, event, value) => {
    assert.ok(node.on[event]);
    globalThis.__lunabox_ui_dispatch('panel', 0, node.on[event], JSON.stringify(value));
  };
  const row = key => tree.c.find(n => n.k === key);
  const button = label => tree.c.find(n => n.t === 'Button' && n.p.label === en[label]);
  globalThis.__lunabox_ui_mount('panel', f.slot.render, JSON.stringify({ gameId: 'g1' }));
  try {
    await tick();
    assert.deepEqual(tree.c[0].c.map(n => n.p.tone), ['success', 'success']);
    dispatch(row('fontFamily').c[1], 'change', 'Manual');
    dispatch(row('upscaler').c[1], 'change', 'k7');
    dispatch(row('overrideVolume').c[1], 'change', true);
    await tick();
    dispatch(row('volume').c[1], 'change', 0);
    assert.deepEqual(f.data.get('game:g1'), { fontFamily: 'Manual', upscaler: 'k7', volume: 0 });
    f.selection = 'Arial';
    dispatch(button('chooseFont'), 'press');
    await tick();
    assert.deepEqual(f.dialog.options.map(o => o.value), ['Arial', 'Hiragino Sans']);
    assert.equal(row('fontFamily').c[1].p.value, 'Arial');
    f.fontResult = { code: 1, stderr: 'font service unavailable' };
    dispatch(button('chooseFont'), 'press');
    await tick();
    assert.match(f.errors[0], /font service unavailable/);
    f.fontResult = { stdout: '["Arial"]' };
    let finish;
    f.selection = new Promise(resolve => { finish = resolve; });
    dispatch(button('chooseFont'), 'press');
    await tick();
    f.data.set('game:other', { scaling: 'fit' });
    dispatch(button('reset'), 'press');
    finish('Arial');
    await tick();
    assert.equal(f.data.has('game:g1'), false);
    assert.equal(row('fontFamily').c[1].p.value, '');
    assert.equal(row('volume').c[1].p.disabled, true);
    assert.ok(f.data.has('game:other'));
    f.cfg = { playerPath: '/missing', wineDistPath: '/missing' };
    f.files.clear();
    f.configChanged();
    await tick();
    assert.deepEqual(tree.c[0].c.map(n => n.p.tone), ['warning', 'warning']);
  } finally {
    globalThis.__lunabox_ui_unmount('panel');
    delete globalThis.__lunabox_commitTree;
  }
});
