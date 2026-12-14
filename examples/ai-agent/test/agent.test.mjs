import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from 'esbuild';

// 与插件打包时使用同一套浏览器版 pi 适配器。
const bundle = await build({
  stdin: {
    contents: "export * from './src/chat'; export * from './src/model'; export * from './src/tools';",
    resolveDir: process.cwd(),
  },
  format: 'esm', platform: 'browser', bundle: true, write: false, external: ['node:buffer'],
});
const { ChatStore, createTools, parseModels, readSettings } =
  await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'));

function context(config = {}) {
  const data = new Map();
  return {
    storage: { set: (k, v) => data.set(k, v), get: k => data.get(k) },
    config: { get: () => config },
    process: { platform: 'darwin' },
    ai: { getCredentials: () => ({
      provider: 'deepseek', baseUrl: 'https://host.invalid/v1/', model: 'host-chat', apiKey: 'host-key',
    }) },
    ui: { confirm: async () => false },
  };
}

test('model lists and legacy credentials stay scoped to the configured endpoint', () => {
  assert.deepEqual(parseModels('foo, bar，foo\nother/name\r\n'), ['foo', 'bar', 'other/name']);
  assert.equal(readSettings(context({ model: 'legacy' })).selected.model, 'legacy');
  const settings = readSettings(context({ baseUrl: 'https://other.invalid', model: 'legacy' }));
  assert.equal(settings.baseUrl, 'https://host.invalid/v1');
  assert.deepEqual(settings.options.map(o => o.model), ['host-chat']);
  const empty = context();
  empty.ai.getCredentials = () => ({});
  assert.equal(readSettings(empty).selected, undefined);
});

test('switching providers with identical model IDs changes the outgoing request and survives reload', async t => {
  const ctx = context();
  const providers = [
    { id: 'one', name: 'A', protocol: 'openai', baseUrl: 'https://one.invalid/v1', apiKey: 'key-one', models: ['first', 'shared'] },
    { id: 'two', name: 'B', protocol: 'anthropic', baseUrl: 'https://two.invalid', apiKey: 'key-two', models: ['shared'] },
  ];
  ctx.storage.set('providers', providers);
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    requests.push({ url: String(url), headers: new Headers(init.headers), body: JSON.parse(init.body) });
    return new Response('{"error":{"message":"mock response"}}', { status: 400, headers: { 'content-type': 'application/json' } });
  });
  const store = new ChatStore(ctx);
  const { options } = store.snapshot().settings;
  assert.equal(options.length, 4);
  assert.doesNotMatch(JSON.stringify(store.snapshot()), /key-one|key-two/);
  store.selectModel(options[1].key);
  await store.send('first request');
  store.selectModel(options[2].key);
  const fresh = new ChatStore(ctx);
  assert.equal(fresh.snapshot().settings.selected.provider, 'B');
  await fresh.send('second request');
  assert.equal(requests.length, 2);
  assert.equal(requests[0].url, 'https://one.invalid/v1/chat/completions');
  assert.equal(requests[0].headers.get('authorization'), 'Bearer key-one');
  assert.equal(requests[0].body.model, 'shared');
  assert.match(requests[1].url, /^https:\/\/two\.invalid\/v1\/messages/);
  assert.equal(requests[1].headers.get('x-api-key'), 'key-two');
  assert.equal(requests[1].body.model, 'shared');
  ctx.storage.set('providers', [providers[0]]);
  fresh.reloadSettings();
  assert.equal(fresh.snapshot().settings.selected.model, 'first');
});

test('full access requires approval and resets on a new chat or plugin restart', async () => {
  const ctx = context({ confirmWrites: false });
  const store = new ChatStore(ctx);
  await store.setFullAccess(true);
  assert.equal(store.snapshot().fullAccess, false);
  ctx.ui.confirm = async () => true;
  await store.setFullAccess(true);
  assert.equal(store.snapshot().fullAccess, true);
  assert.equal(new ChatStore(ctx).snapshot().fullAccess, false);
  store.newSession();
  assert.equal(store.snapshot().fullAccess, false);
});

test('the mode governs library edits, deletion and shell execution', async () => {
  const ctx = context();
  const actions = [];
  ctx.games = {
    get: async id => ({ id, name: 'Test' }),
    setTags: async () => { actions.push('tags'); return []; },
    batchDelete: async () => actions.push('delete'),
  };
  ctx.process.exec = async () => { actions.push('command'); return { code: 0, stdout: '' }; };
  for (const fullAccess of [false, true]) {
    const tools = createTools(ctx, fullAccess, async () => false);
    for (const [name, params] of [
      ['set_game_tags', { id: '1', tags: ['tag'] }],
      ['delete_games', { ids: ['1'] }],
      ['run_command', { command: 'echo test', reason: 'test' }],
    ]) {
      const call = tools.find(tool => tool.name === name).execute('test', params);
      if (fullAccess) await call;
      else await assert.rejects(call, /拒绝/);
    }
    assert.deepEqual(actions, fullAccess ? ['tags', 'delete', 'command'] : []);
  }
});

test('each chat turn uses the current approval mode, including after switching back', async t => {
  const ctx = context();
  let prompts = 0;
  let edits = 0;
  ctx.ui.confirm = async ({ title }) => {
    assert.equal(title, '允许此会话完全访问？');
    return true;
  };
  ctx.games = {
    get: async id => ({ id, name: 'Test' }),
    setTags: async () => { edits++; return []; },
  };
  let request = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    const tool = ++request % 2 === 1;
    const delta = tool ? {
      role: 'assistant',
      tool_calls: [{ index: 0, id: 'call_' + request, type: 'function',
        function: { name: 'set_game_tags', arguments: JSON.stringify({ id: '1', tags: ['test'] }) } }],
    } : { role: 'assistant', content: 'done' };
    const data = JSON.stringify({ choices: [{ index: 0, delta, finish_reason: tool ? 'tool_calls' : 'stop' }] });
    return new Response('data: ' + data + '\n\ndata: [DONE]\n\n', { headers: { 'content-type': 'text/event-stream' } });
  });
  const store = new ChatStore(ctx);
  store.subscribe(() => {
    const item = store.snapshot().approval;
    if (!item) return;
    prompts++;
    assert.equal(item.kind, 'library');
    assert.equal(item.detail, 'test');
    store.answerApproval(item.id, false);
  });
  for (const full of [false, true, false]) {
    await store.setFullAccess(full);
    await store.send('edit');
    assert.equal(store.snapshot().messages.at(-1).error, undefined);
  }
  assert.equal(prompts, 2);
  assert.equal(edits, 1);
});

test('a chat model override survives reload without changing the default for new chats', () => {
  const ctx = context();
  ctx.storage.set('providers', [
    { id: 'one', name: 'A', protocol: 'openai', baseUrl: 'https://one.invalid/v1', apiKey: 'dummy', models: ['first', 'second'] },
  ]);
  const store = new ChatStore(ctx);
  const [first, second, host] = store.snapshot().settings.options;
  store.setDefaultModel(second.key);
  assert.equal(store.snapshot().settings.selected.key, second.key);
  store.selectModel(host.key);
  assert.equal(new ChatStore(ctx).snapshot().settings.selected.key, host.key);
  assert.equal(readSettings(ctx).defaultModel.key, second.key);
  store.newSession();
  assert.equal(store.snapshot().settings.selected.key, second.key);
  store.selectModel(first.key);
  store.setDefaultModel(host.key);
  assert.equal(store.snapshot().settings.selected.key, first.key);
  ctx.storage.set('providers', []);
  store.reloadSettings();
  assert.equal(store.snapshot().settings.selected.key, host.key);
});

test('default full access requires explicit consent and applies only to new conversations', async () => {
  const ctx = context();
  const store = new ChatStore(ctx);
  await store.setDefaultFullAccess(true);
  assert.equal(readSettings(ctx).defaultFullAccess, false);
  ctx.ui.confirm = async () => true;
  await store.setDefaultFullAccess(true);
  assert.equal(new ChatStore(ctx).snapshot().fullAccess, true);
  await store.setFullAccess(false);
  assert.equal(store.snapshot().fullAccess, false);
  store.newSession();
  assert.equal(store.snapshot().fullAccess, true);
  ctx.storage.set('sessions', [
    { id: 'history', title: 'past', messages: [], ui: [{ role: 'user', blocks: [] }], updatedAt: 1 },
  ]);
  const restored = new ChatStore(ctx);
  assert.equal(restored.snapshot().fullAccess, false);
  restored.newSession();
  assert.equal(restored.snapshot().fullAccess, true);
  restored.switchSession('history');
  assert.equal(restored.snapshot().fullAccess, false);
  await restored.setDefaultFullAccess(false);
  restored.newSession();
  assert.equal(restored.snapshot().fullAccess, false);
});

function pendingTools(t) {
  const ctx = context();
  const actions = [];
  ctx.categories = { create: async p => { actions.push(p.name); return p; } };
  ctx.process.exec = async cmd => { actions.push(cmd); return { code: 0, stdout: 'done' }; };
  ctx.ui.confirm = async () => assert.fail('unexpected modal');
  const calls = [
    ['organize_category', { action: 'create', emoji: '🌙', name: 'Navel' }],
    ['run_command', { command: 'echo test', reason: '测试终端', cwd: '/tmp' }],
  ];
  let request = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    const tools = request++ === 0;
    const delta = tools ? {
      role: 'assistant',
      tool_calls: calls.map(([name, params], index) => ({
        index, id: 'tool_' + index, type: 'function', function: { name, arguments: JSON.stringify(params) },
      })),
    } : { role: 'assistant', content: 'done' };
    const data = JSON.stringify({ choices: [{ index: 0, delta, finish_reason: tools ? 'tool_calls' : 'stop' }] });
    return new Response('data: ' + data + '\n\ndata: [DONE]\n\n', { headers: { 'content-type': 'text/event-stream' } });
  });
  const store = new ChatStore(ctx);
  const ready = new Promise(resolve => {
    const off = store.subscribe(() => {
      if (store.snapshot().approvalCount === 2) {
        off();
        resolve();
      }
    });
  });
  return { store, actions, ready };
}

test('approvals are queued and each decision is scoped to one request', async t => {
  const { store, actions, ready } = pendingTools(t);
  const turn = store.send('test');
  await ready;
  const first = store.snapshot().approval;
  assert.equal(first.kind, 'category');
  assert.equal(first.detail, '🌙 Navel');
  assert.deepEqual(actions, []);
  store.answerApproval(first.id, true);
  store.answerApproval(first.id, true);
  const next = store.snapshot().approval;
  assert.equal(next.kind, 'command');
  assert.equal(next.detail, 'echo test');
  assert.equal(next.reason, '测试终端');
  assert.equal(next.cwd, '/tmp');
  store.answerApproval(next.id, false);
  await turn;
  assert.deepEqual(actions, ['Navel']);
  assert.equal(store.snapshot().approval, undefined);
  assert.equal(store.snapshot().running, false);
});

test('stopping a turn dismisses every pending request and ignores late approval', async t => {
  const { store, actions, ready } = pendingTools(t);
  const turn = store.send('test');
  await ready;
  const first = store.snapshot().approval;
  store.abort();
  store.answerApproval(first.id, true);
  await turn;
  assert.equal(store.snapshot().approvalCount, 0);
  assert.equal(store.snapshot().running, false);
  assert.deepEqual(actions, []);
});

test('restoring a saved chat never revives an unfinished approval', () => {
  const ctx = context();
  ctx.storage.set('sessions', [{
    id: 'past', title: 'past', messages: [], updatedAt: 1,
    ui: [{ role: 'assistant', streaming: true, blocks: [{ kind: 'tool', call: { status: 'waiting' } }] }],
  }]);
  const snap = new ChatStore(ctx).snapshot();
  assert.equal(snap.approval, undefined);
  assert.equal(snap.messages[0].stopped, true);
  assert.equal(snap.messages[0].blocks[0].call.status, 'error');
});
