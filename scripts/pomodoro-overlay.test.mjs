import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import messages from '../examples/pomodoro-overlay/locales/zh-CN.json' with { type: 'json' };

const sdk = new URL('../examples/hitode/test/lunabox-runtime-stub.mjs', import.meta.url).href;
const entry = new URL('../examples/pomodoro-overlay/main.js', import.meta.url).href;
registerHooks({ resolve(id, context, next) {
  if (id === entry) return { url: entry, format: 'module', shortCircuit: true };
  return id === 'lunabox' ? { url: sdk, shortCircuit: true } : next(id, context);
} });
const { apply } = await import(entry);

function overlay(t) {
  t.mock.timers.enable({ apis: ['Date', 'setInterval'], now: 1000 });
  const events = {};
  const win = {
    setSize(w, h) { this.width = w; this.height = h; },
    onClose(fn) { this.close = fn; },
    show() {},
    async press(key) {
      const find = n => n.k === key ? n : n.c?.map(find).find(Boolean);
      const node = find(this.tree);
      assert.ok(node?.on?.press, key);
      globalThis.__lunabox_ui_dispatch('pomodoro', 0, node.on.press);
      await Promise.resolve();
    },
  };
  globalThis.__lunabox_commitTree = (_, version, json, error) => {
    assert.equal(error, '');
    win.tree = JSON.parse(json);
  };
  t.after(() => {
    globalThis.__lunabox_ui_unmount('pomodoro');
    delete globalThis.__lunabox_commitTree;
  });
  apply({
    config: { define() {}, get: () => ({}) },
    i18n: { t: key => key.split('.').reduce((obj, k) => obj[k], messages) },
    on: (event, fn) => { events[event] = fn; },
    ui: { slot: (_, item) => { win.toggle = item.onPress; }, toast() {} },
    effect: setup => t.after(setup()),
    window: { open(id, opts) {
      win.setSize(opts.width, opts.height);
      globalThis.__lunabox_ui_mount(id, opts.render, '{}');
      return win;
    } },
  });
  events['game/launched']({ game: { name: '冲破万里晴空之上' } });
  return { win, events };
}

test('the compact window shows playtime only and the timer keeps running', async t => {
  const { win, events } = overlay(t);
  t.mock.timers.tick(19000);
  await Promise.resolve();
  const compactSize = [win.width, win.height];
  assert.equal(win.tree.p.dragWindow, true);
  assert.deepEqual(win.tree.c.filter(n => n.t === 'Text').map(n => n.p.text), ['00:00:19']);
  assert.doesNotMatch(JSON.stringify(win.tree), /"icon":"close"/);
  await win.press('expand-btn');
  assert.ok(win.width > compactSize[0] && win.height > compactSize[1]);
  assert.equal(win.tree.p.dragWindow, true);
  assert.match(JSON.stringify(win.tree), /24:41/);
  assert.doesNotMatch(JSON.stringify(win.tree), /"icon":"close"/);
  await win.press('toggle-pomo');
  await win.press('collapse-btn');
  assert.deepEqual([win.width, win.height], compactSize);
  t.mock.timers.tick(1000);
  await win.press('expand-btn');
  assert.match(JSON.stringify(win.tree), /24:41/);
  events['game/launched']({});
  await Promise.resolve();
  assert.equal(win.tree.k, 'compact-pill');
  events['session/ended']({ duration: 125 });
  await Promise.resolve();
  assert.equal(win.tree.c.find(n => n.k === 'compact-clock').p.text, '00:02:05');
  win.toggle();
  win.toggle();
  assert.equal(win.tree.k, 'compact-pill');
});
