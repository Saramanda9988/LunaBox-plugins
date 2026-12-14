import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from 'esbuild';

// 与插件打包时使用同一套浏览器版 pi 适配器。
const bundle = await build({
  stdin: {
    contents: "export * from './src/chat'; export * from './src/compaction'; export * from './src/model'; export * from './src/tools';",
    resolveDir: process.cwd(),
  },
  format: 'esm', platform: 'browser', bundle: true, write: false, external: ['node:buffer'],
});
const { ChatStore, createTools, parseModels, readSettings, project, compactContext, contextTokens, buildModel, validWindow } =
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
    ui: { confirm: async () => false, toast() {} },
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

const user = text => ({ role: 'user', content: text, timestamp: 1 });
const assistant = (text, input = 0) => ({
  role: 'assistant', content: [{ type: 'text', text }], stopReason: 'stop', timestamp: 2,
  model: 'host-chat', provider: 'lunabox-host', api: 'openai-completions',
  usage: { input, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: input },
});

function history(ctx, messages) {
  ctx.storage.set('sessions', [{
    id: 'original', title: 'chat', updatedAt: 1, messages,
    ui: messages.map((m, i) => ({ id: String(i), role: m.role, at: i, blocks: [{ kind: 'text', text: 'message ' + i }] })),
  }]);
}

function stream(content, input = 0, finish_reason = 'stop') {
  const delta = typeof content === 'string' ? { content } : content;
  const data = JSON.stringify({
    choices: [{ index: 0, delta: { role: 'assistant', ...delta }, finish_reason }],
    usage: { prompt_tokens: input, completion_tokens: 5, total_tokens: input + 5 },
  });
  return new Response('data: ' + data + '\n\ndata: [DONE]\n\n', { headers: { 'content-type': 'text/event-stream' } });
}

test('model windows are scoped by provider, including the host and old settings', () => {
  const ctx = context();
  ctx.storage.set('providers', [
    { id: 'a', name: 'A', protocol: 'openai', baseUrl: 'https://a.invalid', apiKey: 'test', models: ['host-chat', 'other'] },
  ]);
  const [one, other, host] = readSettings(ctx).options;
  assert.equal(other.contextWindow, 128000);
  assert.equal(validWindow(4096), false);
  assert.equal(validWindow(8192.5), false);
  ctx.storage.set('modelContextWindows', { [one.key]: 65536, [host.key]: 32768, [other.key]: -1 });
  const chat = new ChatStore(ctx);
  assert.equal(chat.snapshot().stats.contextWindow, 65536);
  chat.selectModel(host.key);
  assert.equal(chat.snapshot().stats.contextWindow, 32768);
  assert.equal(buildModel(readSettings(ctx, host.key)).model.contextWindow, 32768);
  chat.selectModel(other.key);
  assert.equal(chat.snapshot().stats.contextWindow, 128000);
});

test('/compact keeps raw transcripts and UI, reuses the summary after restart and on duplication', async t => {
  const ctx = context();
  const raw = [user('old topic ' + 'A'.repeat(4000)), assistant('old answer', 4000), user('recent'), assistant('reply', 5000)];
  history(ctx, raw);
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const body = JSON.parse(init.body);
    requests.push(body);
    return stream(body.tools ? 'answer' : 'summary of the first topic', 200);
  });
  const store = new ChatStore(ctx);
  const before = structuredClone(store.snapshot().messages);
  const seen = [];
  store.subscribe(() => { if (store.snapshot().compacting) seen.push(store.snapshot().compacting); });
  await store.send('/compact');
  assert.equal(requests.length, 1);
  assert.equal(requests[0].tools, undefined);
  assert.match(requests[0].messages.at(-1).content, /old topic/);
  assert.doesNotMatch(requests[0].messages.at(-1).content, /recent|\/compact/);
  assert.deepEqual(seen[0], { step: 1, total: 1 });
  assert.deepEqual(store.snapshot().messages, before);
  assert.deepEqual(ctx.storage.get('sessions')[0].messages, raw);
  assert.ok(store.snapshot().stats.lastContextTokens < 5000);
  const fresh = new ChatStore(ctx);
  fresh.duplicateSession('original');
  assert.equal(fresh.snapshot().hasSummary, true);
  await fresh.send('continue');
  assert.equal(requests.length, 2);
  const prompt = JSON.stringify(requests[1].messages);
  assert.match(prompt, /summary of the first topic/);
  assert.match(prompt, /recent/);
  assert.match(prompt, /continue/);
  assert.doesNotMatch(prompt, /old topic|\/compact/);
  assert.ok(requests[1].tools.length);
  assert.equal(fresh.snapshot().stats.lastContextTokens, 205);
});

test('automatic compaction runs before a request and reuses the summary after tool results', async t => {
  const ctx = context();
  history(ctx, [user('start here'), assistant('old reply', 115000)]);
  ctx.games = { list: async () => ({ games: [], total: 0 }) };
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const body = JSON.parse(init.body);
    requests.push(body);
    if (!body.tools) return stream('summarized history');
    if (requests.length === 2) return stream({ tool_calls: [
      { index: 0, id: 'find1', type: 'function', function: { name: 'search_games', arguments: '{}' } },
    ] }, 100, 'tool_calls');
    return stream('complete', 200);
  });
  const store = new ChatStore(ctx);
  await store.send('find games');
  assert.equal(requests.length, 3);
  assert.equal(requests[0].tools, undefined);
  for (const req of requests.slice(1)) {
    const prompt = JSON.stringify(req.messages);
    assert.match(prompt, /summarized history/);
    assert.doesNotMatch(prompt, /start here/);
    assert.match(prompt, /find games/);
  }
  assert.equal(requests[2].messages.at(-1).role, 'tool');
  assert.equal(requests[2].messages.at(-1).tool_call_id, 'find1');
  assert.equal(store.snapshot().messages.at(-1).error, undefined);
  assert.equal(store.snapshot().stats.lastContextTokens, 205);
});

test('a large model history rolls forward in bounded batches and keeps parallel tools paired', async () => {
  const calls = ['a', 'b'].map(id => ({ type: 'toolCall', id, name: 'lookup', arguments: {} }));
  const results = calls.map(c => ({
    role: 'toolResult', toolName: c.name, toolCallId: c.id, timestamp: 3,
    content: [{ type: 'text', text: 'result' }], details: { secret: 'UI only' },
  }));
  const messages = [
    { role: 'system', content: 'rules', timestamp: 0 },
    user('abc'.repeat(65000)), assistant('early'),
    user('recent'), { ...assistant(''), content: calls, stopReason: 'toolUse' }, ...results,
  ];
  const inputs = [];
  const client = { model: { contextWindow: 32768, maxTokens: 8192 }, models: {
    async completeSimple(model, { messages }) {
      inputs.push(messages[0].content);
      return assistant('summary-' + inputs.length);
    },
  } };
  const next = await compactContext(client, messages, undefined, false, undefined, () => {}, () => {});
  assert.ok(inputs.length > 1);
  assert.match(inputs[1], /summary-1/);
  assert.ok(inputs.every(s => s.length < 3 * 32768 && !s.includes('UI only')));
  const output = project(messages, next);
  assert.equal(output[0].role, 'system');
  assert.deepEqual(output.slice(-4), messages.slice(-4));
  assert.ok(contextTokens(output) < 32768);
});

test('short chats skip compaction, failures and cancellation keep the current history', async t => {
  const ctx = context();
  const notices = [];
  ctx.ui.toast = msg => notices.push(msg);
  await new ChatStore(ctx).send('/compact');
  assert.equal(notices.length, 1);
  const raw = [user('x'.repeat(5000)), assistant('answer'), user('new'), assistant('done')];
  history(ctx, raw);
  const store = new ChatStore(ctx);
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    calls++;
    if (calls === 1) return stream('partial summary', 10, 'length');
    store.abort();
    return stream('discard this');
  });
  await store.send('/compact');
  assert.match(notices.at(-1), /压缩失败/);
  await store.send('/compact');
  assert.match(notices.at(-1), /取消压缩/);
  assert.equal(store.snapshot().running, false);
  assert.equal(store.snapshot().hasSummary, false);
  assert.deepEqual(ctx.storage.get('sessions')[0].messages, raw);
});

test('an in-turn context spike triggers compaction before the next inference without replaying tools', async t => {
  const ctx = context();
  history(ctx, [user('earlier request'), assistant('earlier response', 500)]);
  let searches = 0;
  ctx.games = { list: async () => { searches++; return { games: [], total: 0 }; } };
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (_, init) => {
    const body = JSON.parse(init.body);
    requests.push(body);
    if (requests.length === 1) return stream({ tool_calls: [
      { index: 0, id: 'search1', type: 'function', function: { name: 'search_games', arguments: '{}' } },
    ] }, 115000, 'tool_calls');
    return stream(body.tools ? 'final' : 'summary of older turns', 150);
  });
  const store = new ChatStore(ctx);
  await store.send('latest request');
  assert.equal(requests.length, 3);
  assert.equal(searches, 1);
  assert.equal(requests[1].tools, undefined);
  assert.match(requests[1].messages.at(-1).content, /earlier request/);
  assert.doesNotMatch(requests[1].messages.at(-1).content, /latest request/);
  const last = requests[2].messages;
  assert.match(JSON.stringify(last), /summary of older turns/);
  assert.equal(last.at(-2).tool_calls[0].id, 'search1');
  assert.equal(last.at(-1).tool_call_id, 'search1');
  assert.equal(store.snapshot().messages.at(-1).error, undefined);
});

test('automatic compaction keeps at least 20k recent tokens together in a 128k window', async () => {
  const ctx = context();
  const messages = [user('A'.repeat(350000)), assistant('old')];
  for (let n = 0; n < 10; n++) messages.push(user(String(n)), assistant('B'.repeat(8000)));
  const client = buildModel(readSettings(ctx));
  client.models.completeSimple = async () => assistant('early summary');
  const summary = await compactContext(client, messages, undefined, false, undefined, () => {}, () => {});
  const kept = project(messages, summary).slice(1);
  assert.ok(contextTokens(kept) >= 20000);
  assert.deepEqual(kept, messages.slice(-kept.length));
  assert.ok(kept.length < messages.length);
});

test('switching to a smaller window incrementally summarizes only the unsummarized prefix', async t => {
  const ctx = context();
  const host = readSettings(ctx).selected;
  ctx.storage.set('providers', [
    { id: 'small', name: 'Small', protocol: 'openai', baseUrl: 'https://small.invalid', apiKey: 'key', models: ['small-chat'] },
  ]);
  const small = readSettings(ctx).options[0];
  ctx.storage.set('modelContextWindows', { [small.key]: 16384 });
  history(ctx, [user('raw old secret'), assistant('previous'), user('additional ' + 'z'.repeat(60000)), assistant('done')]);
  const session = ctx.storage.get('sessions')[0];
  session.modelKey = host.key;
  session.compaction = { text: 'first summary', through: 2, timestamp: 3 };
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.match(String(url), /small\.invalid/);
    const request = JSON.parse(init.body);
    calls.push(request);
    return stream(request.tools ? 'finished' : 'batch ' + calls.length, 300);
  });
  const store = new ChatStore(ctx);
  store.selectModel(small.key);
  await store.send('new question');
  assert.ok(calls.length >= 3);
  assert.match(calls[0].messages.at(-1).content, /first summary/);
  assert.doesNotMatch(JSON.stringify(calls), /raw old secret/);
  assert.match(calls[1].messages.at(-1).content, /batch 1/);
  assert.match(JSON.stringify(calls.at(-1).messages), /new question/);
  assert.ok(calls.at(-1).tools.length > 0);
  assert.equal(store.snapshot().stats.contextWindow, 16384);
  assert.equal(store.snapshot().messages.at(-1).error, undefined);
});

test('a failed later batch leaves the last successful summary and source messages intact', async t => {
  const ctx = context();
  const host = readSettings(ctx).selected;
  ctx.storage.set('modelContextWindows', { [host.key]: 16384 });
  history(ctx, [user('one'), assistant('first'), user('a'.repeat(65000)), assistant('two'), user('three'), assistant('end')]);
  const session = ctx.storage.get('sessions')[0];
  session.compaction = { text: 'saved summary', through: 2, timestamp: 3 };
  const saved = structuredClone(session);
  let steps = 0;
  t.mock.method(globalThis, 'fetch', async () => ++steps === 1 ? stream('temporary') : stream('', 100, 'length'));
  const store = new ChatStore(ctx);
  await store.send('/compact');
  const after = ctx.storage.get('sessions')[0];
  assert.equal(steps, 2);
  assert.deepEqual(after.compaction, saved.compaction);
  assert.deepEqual(after.messages, saved.messages);
  assert.equal(store.snapshot().compacting, undefined);
});
