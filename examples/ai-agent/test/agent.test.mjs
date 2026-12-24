import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from 'esbuild';

// 与插件打包时使用同一套浏览器版 pi 适配器。
const bundle = await build({
  stdin: {
    contents: "export * from './src/chat'; export * from './src/compaction'; export * from './src/model'; export * from './src/tools'; export * from './src/undo';",
    resolveDir: process.cwd(),
  },
  format: 'esm', platform: 'browser', bundle: true, write: false, external: ['node:buffer'],
});
const { ChatStore, createTools, parseModels, readSettings, project, compactContext, contextTokens, buildModel, validWindow, messageCopyText, copyToClipboard, revertMutations } =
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

test('forkFrom branches cleanly from any assistant or user message and respects compaction boundaries', async t => {
  const ctx = context();
  const requests = [];
  let replyCount = 0;
  t.mock.method(globalThis, 'fetch', async (_, init) => {
    const body = JSON.parse(init.body);
    requests.push(body);
    return stream('reply-' + (++replyCount), 100);
  });

  const store = new ChatStore(ctx);
  await store.send('turn 1');
  await store.send('turn 2');
  const originalId = store.snapshot().activeId;
  const originalUi = store.snapshot().messages;
  assert.equal(originalUi.length, 4);

  // Add a compaction covering the first 2 non-system messages (turn 1)
  const stored = ctx.storage.get('sessions');
  stored[0].compaction = { through: 2, text: 'turn 1 summary', timestamp: Date.now() };
  ctx.storage.set('sessions', stored);
  const reloaded = new ChatStore(ctx);

  // Fork at turn 1 assistant message: compaction.through (2) <= keepCount (2), so summary stays valid
  const fork1Id = reloaded.forkFrom(originalUi[1].id);
  assert.ok(fork1Id && fork1Id !== originalId);
  assert.equal(reloaded.snapshot().sessions.find((s) => s.id === fork1Id).title, 'turn 1（分支 1）');
  assert.equal(reloaded.snapshot().messages.length, 2);
  assert.equal(reloaded.snapshot().hasSummary, true);
  await reloaded.send('branch question');
  const branchPrompt = JSON.stringify(requests.at(-1).messages);
  assert.match(branchPrompt, /turn 1 summary/);
  assert.match(branchPrompt, /branch question/);
  assert.doesNotMatch(branchPrompt, /turn 2/);

  // Forking again from a forked session increments cleanly to 分支 2 instead of stacking （分支）（分支）
  const fork2Id = reloaded.forkFrom(reloaded.snapshot().messages[1].id);
  assert.ok(fork2Id);
  assert.equal(reloaded.snapshot().sessions.find((s) => s.id === fork2Id).title, 'turn 1（分支 2）');

  // Original session remains untouched
  reloaded.switchSession(originalId);
  assert.equal(reloaded.snapshot().messages.length, 4);

  // Fork at turn 1 user message: keepCount = 0, so compaction is dropped and draft is prefilled
  const forkUserId = reloaded.forkFrom(originalUi[0].id);
  assert.ok(forkUserId);
  assert.equal(reloaded.snapshot().sessions.find((s) => s.id === forkUserId).title, 'turn 1（分支 3）');
  assert.equal(reloaded.snapshot().messages.length, 0);
  assert.equal(reloaded.snapshot().hasSummary, false);
  assert.equal(reloaded.snapshot().draft, 'turn 1');
});

test('undoTo rewinds UI and history, restores prompt to draft, and cleans invalid compaction', async t => {
  const ctx = context();
  let step = 0;
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (_, init) => {
    requests.push(JSON.parse(init.body));
    return stream('answer-' + (++step), 50);
  });

  const store = new ChatStore(ctx);
  await store.send('first prompt');
  await store.send('second prompt');
  const msgs = store.snapshot().messages;
  assert.equal(msgs.length, 4);

  // Mark compaction through turn 2 (4 messages) so undoing to second prompt invalidates it
  const sessions = ctx.storage.get('sessions');
  sessions[0].compaction = { through: 4, text: 'summary of both', timestamp: Date.now() };
  ctx.storage.set('sessions', sessions);
  const reloaded = new ChatStore(ctx);

  const genBefore = reloaded.snapshot().inputGen;
  assert.equal((await reloaded.undoTo(msgs[2].id)).ok, true);
  assert.equal(reloaded.snapshot().messages.length, 2);
  assert.equal(reloaded.snapshot().draft, 'second prompt');
  assert.equal(reloaded.snapshot().inputGen, genBefore + 1);
  assert.equal(reloaded.snapshot().hasSummary, false);

  await reloaded.send('revised second prompt');
  const sent = JSON.stringify(requests.at(-1).messages);
  assert.match(sent, /first prompt/);
  assert.match(sent, /revised second prompt/);
  assert.doesNotMatch(sent, /"second prompt"/);

  // Undoing to the very first user message empties the chat and resets title
  assert.equal((await reloaded.undoTo(msgs[0].id)).ok, true);
  assert.equal(reloaded.snapshot().messages.length, 0);
  assert.equal(reloaded.snapshot().draft, 'first prompt');
  assert.equal(reloaded.snapshot().sessions[0].title, '新对话');
});

test('retry(messageId) regenerates an earlier assistant turn cleanly', async t => {
  const ctx = context();
  let n = 0;
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (_, init) => {
    requests.push(JSON.parse(init.body));
    return stream('resp-' + (++n), 20);
  });

  const store = new ChatStore(ctx);
  await store.send('question A');
  await store.send('question B');
  const firstAssistantId = store.snapshot().messages[1].id;

  store.retry(firstAssistantId);
  // Wait for async retry send to finish
  await new Promise((resolve) => {
    const off = store.subscribe(() => {
      if (!store.snapshot().running) {
        off();
        resolve();
      }
    });
  });

  assert.equal(store.snapshot().messages.length, 2);
  assert.equal(store.snapshot().messages[1].blocks[0].text, 'resp-3');
  assert.doesNotMatch(JSON.stringify(requests.at(-1).messages), /question B/);
});

test('copyMessage extracts clean text and writes via host clipboard or platform exec', async () => {
  const ctx = context();
  const execCalls = [];
  ctx.process.exec = async (cmd, args, opts) => {
    execCalls.push({ cmd, args, input: opts?.input });
    return { code: 0, stdout: '', stderr: '' };
  };
  ctx.storage.set('sessions', [{
    id: 'copy-test',
    title: 'copy',
    updatedAt: 1,
    messages: [],
    ui: [
      { id: 'u1', role: 'user', at: 1, blocks: [{ kind: 'text', text: 'hello world' }] },
      {
        id: 'a1', role: 'assistant', at: 2, blocks: [
          { kind: 'thinking', text: 'internal reasoning' },
          { kind: 'tool', call: { id: 't1', name: 'search_games', label: '搜索', args: '{}', status: 'done', result: 'ok' } },
          { kind: 'text', text: 'part 1' },
          { kind: 'text', text: 'part 2' },
        ],
      },
      { id: 'a2', role: 'assistant', at: 3, blocks: [{ kind: 'thinking', text: 'only thinking' }] },
    ],
  }]);

  const store = new ChatStore(ctx);
  assert.equal(await store.copyMessage('a1'), true);
  assert.equal(execCalls.length, 1);
  assert.equal(execCalls[0].cmd, 'pbcopy');
  assert.equal(execCalls[0].input, 'part 1\n\npart 2');

  assert.equal(messageCopyText(store.snapshot().messages[2]), 'only thinking');

  // Prefer host ctx.clipboard.writeText when available
  let hostCopied = '';
  ctx.clipboard = { writeText: async (v) => { hostCopied = v; } };
  assert.equal(await copyToClipboard(ctx, 'via host'), true);
  assert.equal(hostCopied, 'via host');
  assert.equal(execCalls.length, 1);
});

test('steer injects messages mid-tool-loop and keeps UI and history aligned for fork and undo', async t => {
  const ctx = context();
  let releaseTool;
  const toolStarted = new Promise((r) => { releaseTool = r; });
  let continueTool;
  const toolGate = new Promise((r) => { continueTool = r; });

  ctx.games = {
    list: async () => {
      releaseTool();
      await toolGate;
      return { games: [{ id: 'g1', name: 'Clannad' }], total: 1 };
    },
  };

  const requests = [];
  t.mock.method(globalThis, 'fetch', async (_, init) => {
    const body = JSON.parse(init.body);
    requests.push(body);
    if (requests.length === 1) {
      return stream({
        tool_calls: [{ index: 0, id: 'call_1', type: 'function', function: { name: 'search_games', arguments: '{}' } }],
      }, 100, 'tool_calls');
    }
    return stream('steered final answer', 200);
  });

  const store = new ChatStore(ctx);
  const run = store.send('list my games');
  await toolStarted;

  assert.equal(store.snapshot().running, true);
  assert.equal(store.steer('only show visual novels'), true);
  assert.equal(store.snapshot().queuedSteers.length, 1);
  assert.equal(store.snapshot().queuedSteers[0].text, 'only show visual novels');

  continueTool();
  await run;

  assert.equal(store.snapshot().running, false);
  assert.equal(store.snapshot().queuedSteers.length, 0);
  assert.equal(requests.length, 2);

  // Second LLM request must include both tool result AND steered user message
  const secondMsgs = requests[1].messages;
  assert.equal(secondMsgs.at(-2).role, 'tool');
  assert.equal(secondMsgs.at(-1).role, 'user');
  assert.match(JSON.stringify(secondMsgs.at(-1).content), /only show visual novels/);

  // UI should show: user1 -> assistant1(tool) -> user2(steered) -> assistant2(final)
  const ui = store.snapshot().messages;
  assert.equal(ui.length, 4);
  assert.equal(ui[0].role, 'user');
  assert.equal(ui[1].role, 'assistant');
  assert.equal(ui[1].blocks.some((b) => b.kind === 'tool'), true);
  assert.equal(ui[2].role, 'user');
  assert.equal(ui[2].steered, true);
  assert.equal(ui[2].blocks[0].text, 'only show visual novels');
  assert.equal(ui[3].role, 'assistant');
  assert.equal(ui[3].blocks[0].text, 'steered final answer');

  // Forking at assistant1 should keep user1 + assistant1(tool+toolResult) and exclude the steered turn
  const forkedId = store.forkFrom(ui[1].id);
  assert.ok(forkedId);
  assert.equal(store.snapshot().messages.length, 2);
  const forkedSession = ctx.storage.get('sessions').find((s) => s.id === forkedId);
  assert.equal(forkedSession.messages.filter((m) => m.role === 'user').length, 1);
  assert.equal(forkedSession.messages.some((m) => m.role === 'toolResult'), true);
});

test('queued steers can be edited, removed, drained in batch, and restored to draft on abort', async t => {
  const ctx = context();
  let releaseTool;
  const toolStarted = new Promise((r) => { releaseTool = r; });
  let continueTool;
  const toolGate = new Promise((r) => { continueTool = r; });

  ctx.games = {
    list: async () => {
      releaseTool();
      await toolGate;
      return { games: [], total: 0 };
    },
  };

  const requests = [];
  t.mock.method(globalThis, 'fetch', async (_, init) => {
    const body = JSON.parse(init.body);
    requests.push(body);
    if (requests.length === 1) {
      return stream({
        tool_calls: [{ index: 0, id: 'call_batch', type: 'function', function: { name: 'search_games', arguments: '{}' } }],
      }, 100, 'tool_calls');
    }
    return stream('handled both steers', 120);
  });

  const store = new ChatStore(ctx);
  const run = store.send('initial');
  await toolStarted;

  store.steer('keep one');
  store.steer('edit me');
  store.steer('drop me');
  store.steer('keep two');
  const queued = store.snapshot().queuedSteers;
  assert.equal(queued.length, 4);

  store.editQueuedSteer(queued[1].id);
  assert.equal(store.snapshot().draft, 'edit me');
  store.removeQueuedSteer(queued[2].id);
  assert.deepEqual(store.snapshot().queuedSteers.map((q) => q.text), ['keep one', 'keep two']);

  continueTool();
  await run;

  // Both remaining steers delivered together without an empty assistant bubble between them
  const ui = store.snapshot().messages;
  assert.deepEqual(ui.map((m) => m.role), ['user', 'assistant', 'user', 'user', 'assistant']);
  assert.equal(ui[2].blocks[0].text, 'keep one');
  assert.equal(ui[3].blocks[0].text, 'keep two');
  assert.equal(ui[4].blocks[0].text, 'handled both steers');

  // Now verify abort restores unconsumed queued steer text back into draft
  let releaseSecond;
  const secondStarted = new Promise((r) => { releaseSecond = r; });
  let releaseSecondGate;
  const secondGate = new Promise((r) => { releaseSecondGate = r; });
  ctx.games.list = async () => {
    releaseSecond();
    await secondGate;
    return { games: [], total: 0 };
  };
  requests.length = 0;
  const run2 = store.send('will abort');
  await secondStarted;
  store.prefill('');
  store.steer('do not lose this');
  assert.equal(store.snapshot().queuedSteers.length, 1);
  store.abort();
  releaseSecondGate();
  await run2;
  assert.equal(store.snapshot().queuedSteers.length, 0);
  assert.equal(store.snapshot().draft, 'do not lose this');
});

test('steer during a plain text reply continues immediately in the same run', async t => {
  const ctx = context();
  let releaseStream;
  const streamReady = new Promise((r) => { releaseStream = r; });
  let finishFirst;
  const firstGate = new Promise((r) => { finishFirst = r; });

  const requests = [];
  t.mock.method(globalThis, 'fetch', async (_, init) => {
    const body = JSON.parse(init.body);
    requests.push(body);
    if (requests.length === 1) {
      const encoder = new TextEncoder();
      const rs = new ReadableStream({
        async start(controller) {
          const chunk = JSON.stringify({ choices: [{ index: 0, delta: { role: 'assistant', content: 'first reply' }, finish_reason: null }] });
          controller.enqueue(encoder.encode('data: ' + chunk + '\n\n'));
          releaseStream();
          await firstGate;
          const end = JSON.stringify({ choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] });
          controller.enqueue(encoder.encode('data: ' + end + '\n\ndata: [DONE]\n\n'));
          controller.close();
        },
      });
      return new Response(rs, { headers: { 'content-type': 'text/event-stream' } });
    }
    return stream('second reply after steer', 100);
  });

  const store = new ChatStore(ctx);
  const run = store.send('hello');
  await streamReady;

  assert.equal(store.steer('actually summarize briefly'), true);
  assert.equal(store.snapshot().queuedSteers.length, 1);
  finishFirst();
  await run;

  assert.equal(requests.length, 2);
  const ui = store.snapshot().messages;
  assert.deepEqual(ui.map((m) => m.role), ['user', 'assistant', 'user', 'assistant']);
  assert.equal(ui[1].blocks[0].text, 'first reply');
  assert.equal(ui[2].steered, true);
  assert.equal(ui[2].blocks[0].text, 'actually summarize briefly');
  assert.equal(ui[3].blocks[0].text, 'second reply after steer');
});

test('undoTo reverts library mutations in LIFO order, tracks irreversible commands, and strips mutations on fork', async t => {
  const ctx = context();
  ctx.ui.confirm = async () => true;
  const db = new Map([
    ['g1', { id: 'g1', name: 'Clannad', rating: 8, company: 'Key', status: 'playing', aliases: [] }],
  ]);
  const userTags = new Map([['g1', ['催泪']]]);
  const categories = new Map([['c1', { id: 'c1', name: '最爱', emoji: '❤️', games: new Set(['g-existing']) }]]);
  let nextCatId = 2;
  let nextGameId = 2;

  ctx.games = {
    get: async (id) => {
      const g = db.get(id);
      if (!g) throw new Error('not found');
      return structuredClone(g);
    },
    update: async (id, patch) => {
      const g = db.get(id);
      const next = { ...g, ...patch };
      db.set(id, next);
      return structuredClone(next);
    },
    create: async (input) => {
      const id = 'g' + (nextGameId++);
      const g = { id, ...input };
      db.set(id, g);
      if (input.tags) userTags.set(id, [...input.tags]);
      if (input.category_ids) {
        for (const cid of input.category_ids) categories.get(cid)?.games.add(id);
      }
      return structuredClone(g);
    },
    delete: async (id) => { db.delete(id); },
    batchDelete: async (ids) => {
      for (const id of ids) db.delete(id);
      return { deleted: ids.length };
    },
    setTags: async (id, tags) => {
      userTags.set(id, [...tags]);
      return tags.map((name) => ({ id: name, name, source: 'user' }));
    },
    tags: {
      list: async (id) => (userTags.get(id) || []).map((name) => ({ id: name, name, source: 'user' })),
    },
    sources: { list: async () => [] },
    sessions: { list: async () => [], add: async () => ({}) },
    progress: { get: async () => null, save: async () => ({}) },
    review: { get: async () => null, save: async () => ({}) },
  };
  ctx.categories = {
    get: async (id) => {
      const c = categories.get(id);
      return { id: c.id, name: c.name, emoji: c.emoji };
    },
    listByGame: async (gid) => [...categories.values()].filter((c) => c.games.has(gid)).map((c) => ({ id: c.id, name: c.name })),
    games: async (cid) => [...(categories.get(cid)?.games || [])].map((id) => ({ id })),
    create: async ({ name, emoji }) => {
      const id = 'c' + (nextCatId++);
      categories.set(id, { id, name, emoji, games: new Set() });
      return { id, name, emoji };
    },
    delete: async (id) => { categories.delete(id); },
    addGames: async (cid, ids) => { for (const id of ids) categories.get(cid)?.games.add(id); },
    removeGames: async (cid, ids) => { for (const id of ids) categories.get(cid)?.games.delete(id); },
  };
  ctx.process.exec = async () => ({ code: 0, stdout: 'ok', stderr: '' });

  let step = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    step++;
    if (step === 1) {
      return stream({
        tool_calls: [
          { index: 0, id: 'tc1', type: 'function', function: { name: 'update_game', arguments: JSON.stringify({ id: 'g1', patch: { rating: 10, summary: '神作' } }) } },
          { index: 1, id: 'tc2', type: 'function', function: { name: 'set_game_tags', arguments: JSON.stringify({ id: 'g1', tags: ['神作', '校园'] }) } },
          { index: 2, id: 'tc3', type: 'function', function: { name: 'create_game', arguments: JSON.stringify({ name: 'Air' }) } },
          { index: 3, id: 'tc4', type: 'function', function: { name: 'organize_category', arguments: JSON.stringify({ action: 'create', name: 'Key社' }) } },
          { index: 4, id: 'tc5', type: 'function', function: { name: 'organize_category', arguments: JSON.stringify({ action: 'add', category_id: 'c1', game_ids: ['g-existing', 'g1'] }) } },
          { index: 5, id: 'tc6', type: 'function', function: { name: 'run_command', arguments: JSON.stringify({ command: 'echo hi', reason: 'test' }) } },
        ],
      }, 100, 'tool_calls');
    }
    return stream('all done', 150);
  });

  const store = new ChatStore(ctx);
  await store.setFullAccess(true);
  await store.send('update my library');

  assert.equal(db.get('g1').rating, 10);
  assert.equal(db.get('g1').summary, '神作');
  assert.deepEqual(userTags.get('g1'), ['神作', '校园']);
  assert.equal(db.has('g2'), true);
  assert.equal(categories.has('c2'), true);
  assert.equal(categories.get('c1').games.has('g1'), true);

  const ui = store.snapshot().messages;
  const muts = store.collectMutationsFrom(ui[0].id);
  assert.equal(muts.length, 6);
  assert.equal(muts.filter((m) => m.reversible).length, 5);
  assert.equal(muts.filter((m) => !m.reversible).length, 1);

  // Forking strips mutations so branches cannot double-revert the original session's DB writes
  const origId = store.snapshot().activeId;
  const forkedId = store.forkFrom(ui[1].id);
  assert.ok(forkedId);
  assert.equal(store.collectMutationsFrom(store.snapshot().messages[0].id).length, 0);
  store.switchSession(origId);

  // Undo with revertMutations=true rolls back all 5 reversible changes and reports the 1 shell command
  const res = await store.undoTo(ui[0].id, { revertMutations: true });
  assert.equal(res.ok, true);
  assert.equal(res.report.reverted, 5);
  assert.equal(res.report.failed, 0);
  assert.equal(res.report.irreversible, 1);

  assert.equal(db.get('g1').rating, 8);
  assert.equal(db.get('g1').summary, '');
  assert.deepEqual(userTags.get('g1'), ['催泪']);
  assert.equal(db.has('g2'), false);
  assert.equal(categories.has('c2'), false);
  // Pre-existing member in c1 must NOT be removed; only newly added g1 is removed
  assert.equal(categories.get('c1').games.has('g-existing'), true);
  assert.equal(categories.get('c1').games.has('g1'), false);
  assert.equal(store.snapshot().draft, 'update my library');
});

test('stopping mid-turn preserves already-executed mutations across reload and allows reverting them', async t => {
  const ctx = context();
  ctx.ui.confirm = async () => true;
  const db = new Map([
    ['g1', { id: 'g1', name: 'White Album 2', rating: 9, status: 'completed' }],
  ]);
  const deletedArchive = [];
  ctx.games = {
    get: async (id) => {
      const g = db.get(id);
      if (!g) throw new Error('not found');
      return structuredClone(g);
    },
    update: async (id, patch) => {
      const next = { ...db.get(id), ...patch };
      db.set(id, next);
      return structuredClone(next);
    },
    create: async (input) => {
      const g = { id: 'restored-1', ...input };
      db.set(g.id, g);
      return structuredClone(g);
    },
    batchDelete: async (ids) => {
      for (const id of ids) {
        deletedArchive.push(id);
        db.delete(id);
      }
      return { deleted: ids.length };
    },
    tags: { list: async () => [{ id: 't1', name: '经典', source: 'user' }] },
    sources: { list: async () => [] },
    sessions: { list: async () => [], add: async () => ({}) },
    progress: { get: async () => null, save: async () => ({}) },
    review: { get: async () => null, save: async () => ({}) },
  };
  ctx.categories = { listByGame: async () => [] };

  let releaseSecondReq;
  const secondReqStarted = new Promise((r) => { releaseSecondReq = r; });
  let reqNum = 0;
  t.mock.method(globalThis, 'fetch', async (_, init) => {
    reqNum++;
    if (reqNum === 1) {
      return stream({
        tool_calls: [
          { index: 0, id: 'stop_tc1', type: 'function', function: { name: 'update_game', arguments: JSON.stringify({ id: 'g1', patch: { rating: 1 } }) } },
        ],
      }, 100, 'tool_calls');
    }
    // Second LLM call hangs until user aborts
    releaseSecondReq();
    return await new Promise((_, reject) => {
      init.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
    });
  });

  const store = new ChatStore(ctx);
  await store.setFullAccess(true);
  const run = store.send('change rating');
  await secondReqStarted;

  // User hits Stop after tool 1 already mutated g1
  assert.equal(db.get('g1').rating, 1);
  store.abort();
  await run;

  const ui = store.snapshot().messages;
  assert.equal(ui[1].stopped, true);
  assert.equal(ui[1].mutations.length, 1);

  // Even after restarting/reloading the plugin, the stopped turn's mutations remain revertible
  const reloaded = new ChatStore(ctx);
  const turnUserId = reloaded.findTurnUserId(ui[1].id);
  assert.equal(turnUserId, ui[0].id);
  assert.equal(reloaded.collectMutationsFrom(turnUserId).length, 1);

  // Also test revertMutations=false leaves DB as-is if unchecked (on a fresh copy), then test revertMutations=true
  const res = await reloaded.undoTo(turnUserId, { revertMutations: true });
  assert.equal(res.ok, true);
  assert.equal(res.report.reverted, 1);
  assert.equal(db.get('g1').rating, 9);
  assert.equal(reloaded.snapshot().messages.length, 0);
  assert.equal(reloaded.snapshot().draft, 'change rating');
});

test('undoTo restores deleted games with metadata and supports leaving changes intact when unchecked', async t => {
  const ctx = context();
  ctx.ui.confirm = async () => true;
  const db = new Map([
    ['g1', { id: 'g1', name: 'Steins;Gate', company: '5pb.', rating: 9.5, status: 'completed' }],
  ]);
  const savedSessions = [];
  const savedProgress = [];
  const savedReviews = [];
  ctx.games = {
    get: async (id) => structuredClone(db.get(id)),
    create: async (input) => {
      const g = { id: 'g1-restored', ...input };
      db.set(g.id, g);
      return structuredClone(g);
    },
    batchDelete: async (ids) => {
      for (const id of ids) db.delete(id);
      return { deleted: ids.length };
    },
    tags: { list: async () => [{ id: '1', name: '科幻', source: 'user' }] },
    sources: { list: async () => [{ game_id: 'g1', source_type: 'vndb', source_id: 'v2002' }] },
    sessions: {
      list: async () => [{ id: 's1', start_time: '2026-01-01T00:00:00Z', duration: 3600 }],
      add: async (gid, s) => { savedSessions.push({ gid, ...s }); return s; },
    },
    progress: {
      get: async () => ({ game_id: 'g1', status: 'completed', completion_percentage: 100 }),
      save: async (p) => { savedProgress.push(p); return p; },
    },
    review: {
      get: async () => ({ game_id: 'g1', rating: 10, content: 'El Psy Kongroo' }),
      save: async (r) => { savedReviews.push(r); return r; },
    },
  };
  ctx.categories = { listByGame: async () => [{ id: 'fav', name: '收藏' }] };

  let step = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    step++;
    if (step === 1 || step === 3) {
      return stream({
        tool_calls: [
          { index: 0, id: 'del' + step, type: 'function', function: { name: 'delete_games', arguments: JSON.stringify({ ids: [step === 1 ? 'g1' : 'g1-restored'] }) } },
        ],
      }, 50, 'tool_calls');
    }
    return stream('deleted', 80);
  });

  const store = new ChatStore(ctx);
  await store.setFullAccess(true);
  await store.send('delete Steins;Gate');
  assert.equal(db.has('g1'), false);

  const userMsgId = store.snapshot().messages[0].id;
  const res = await store.undoTo(userMsgId, { revertMutations: true });
  assert.equal(res.ok, true);
  assert.equal(res.report.reverted, 1);

  const restored = db.get('g1-restored');
  assert.equal(restored.name, 'Steins;Gate');
  assert.deepEqual(restored.tags, ['科幻']);
  assert.deepEqual(restored.category_ids, ['fav']);
  assert.deepEqual(restored.metadata_sources, [{ source: 'vndb', source_id: 'v2002' }]);
  assert.equal(savedSessions.length, 1);
  assert.equal(savedSessions[0].gid, 'g1-restored');
  assert.equal(savedProgress[0].game_id, 'g1-restored');
  assert.equal(savedReviews[0].game_id, 'g1-restored');

  // Unchecked revertMutations=false rewinds chat while leaving library mutations untouched
  await store.send('delete again');
  assert.equal(db.has('g1-restored'), false);
  const resNoRevert = await store.undoTo(store.snapshot().messages[0].id, { revertMutations: false });
  assert.equal(resNoRevert.ok, true);
  assert.equal(resNoRevert.report, undefined);
  assert.equal(db.has('g1-restored'), false);
  assert.equal(store.snapshot().messages.length, 0);
});

test('get_game tolerates null list responses from Go host slices', async () => {
  const ctx = context();
  ctx.games = {
    get: async (id) => ({ id, name: 'Clannad', source_type: 'bangumi', source_id: '13' }),
    tags: { list: async () => null },
    sources: { list: async () => null },
    sessions: { list: async () => null },
    progress: { get: async () => null },
    review: { get: async () => null },
  };
  ctx.categories = { listByGame: async () => null };

  const tools = createTools(ctx, true, async () => true);
  const res = await tools.find((t) => t.name === 'get_game').execute('c1', { id: 'g1' });
  assert.deepEqual(res.details.tags, []);
  assert.deepEqual(res.details.categories, []);
  assert.deepEqual(res.details.metadata_sources, []);
  assert.deepEqual(res.details.play, { sessions: 0, total_hours: 0 });
});

test('search_games and search_metadata support filtering by metadata source', async () => {
  const ctx = context();
  const listCalls = [];
  ctx.games = {
    list: async (q) => {
      listCalls.push(q);
      return {
        total: 1,
        games: [
          {
            id: 'g1',
            name: 'Clannad',
            source_type: 'bangumi',
            source_id: '13',
            metadata_sources: [
              { game_id: 'g1', source_type: 'bangumi', source_id: '13' },
              { game_id: 'g1', source_type: 'vndb', source_id: 'v4' },
            ],
          },
        ],
      };
    },
  };
  const metaCalls = [];
  ctx.metadata = {
    search: async (name, opts) => {
      metaCalls.push({ name, opts });
      return [
        ...Array.from({ length: 12 }, (_, i) => ({ Source: 'bangumi', Game: { source_id: String(i), name: `BGM ${i}` } })),
        { Source: 'vndb', Game: { source_id: 'v4', name: 'CLANNAD', company: 'Key' } },
      ];
    },
  };

  const tools = createTools(ctx, true, async () => true);
  const searchRes = await tools.find((t) => t.name === 'search_games').execute('c1', {
    source: 'Bangumi',
    exclude_source: true,
    limit: 50,
  });
  assert.equal(listCalls[0].metadata_source, 'bangumi');
  assert.equal(listCalls[0].exclude_metadata_source, true);
  assert.deepEqual(searchRes.details.games[0].metadata_sources, ['bangumi:13', 'vndb:v4']);

  const metaRes = await tools.find((t) => t.name === 'search_metadata').execute('c2', {
    name: 'Clannad',
    source: 'VNDB',
  });
  assert.deepEqual(metaCalls[0], { name: 'Clannad', opts: { source: 'vndb' } });
  assert.equal(metaRes.details.length, 1);
  assert.equal(metaRes.details[0].source, 'vndb');
  assert.equal(metaRes.details[0].source_id, 'v4');
});

test('update_game_metadata switches metadata source without losing game data and supports undo', async () => {
  const ctx = context();
  const game = {
    id: 'g1',
    name: 'クラナド',
    company: 'Key',
    summary: 'Bangumi summary',
    source_type: 'bangumi',
    source_id: '13',
    path: 'C:/Games/Clannad/clannad.exe',
    status: 'completed',
    metadata_locked: false,
  };
  const sources = new Map([['bangumi', '13']]);
  const calls = [];
  ctx.games = {
    get: async () => ({
      ...game,
      metadata_sources: Array.from(sources.entries()).map(([source_type, source_id]) => ({
        game_id: game.id,
        source_type,
        source_id,
      })),
    }),
    update: async (_id, patch) => {
      Object.assign(game, patch);
      calls.push({ op: 'update', patch });
      return { ...game };
    },
    refreshMetadata: async (_id, opts) => {
      calls.push({ op: 'refresh', opts });
      game.name = 'CLANNAD';
      game.summary = 'VNDB summary';
      return { ...game };
    },
    sources: {
      list: async () =>
        Array.from(sources.entries()).map(([source_type, source_id]) => ({
          game_id: game.id,
          source_type,
          source_id,
        })),
      upsert: async (_id, src, sid) => {
        sources.set(src, sid);
        calls.push({ op: 'upsert', src, sid });
      },
      setDefault: async (_id, src) => {
        game.source_type = src;
        game.source_id = sources.get(src) || '';
        calls.push({ op: 'setDefault', src });
      },
      remove: async (_id, src) => {
        sources.delete(src);
        calls.push({ op: 'remove', src });
      },
    },
  };

  const mutations = [];
  const tools = createTools(ctx, true, async () => true, (m) => mutations.push(m));
  const tool = tools.find((t) => t.name === 'update_game_metadata');
  const res = await tool.execute('c1', {
    id: 'g1',
    source: 'vndb',
    source_id: 'v4',
    remove_sources: ['bangumi'],
  });

  assert.equal(game.source_type, 'vndb');
  assert.equal(game.source_id, 'v4');
  assert.equal(game.name, 'CLANNAD');
  assert.equal(game.path, 'C:/Games/Clannad/clannad.exe');
  assert.deepEqual(Array.from(sources.entries()), [['vndb', 'v4']]);
  assert.deepEqual(res.details.removed_sources, ['bangumi']);
  assert.equal(res.details.refreshed, true);
  assert.equal(mutations.length, 1);
  assert.equal(mutations[0].kind, 'update_game_metadata');

  // Verify locked game fails cleanly when refresh is requested
  game.metadata_locked = true;
  await assert.rejects(tool.execute('c2', { id: 'g1', source: 'vndb', refresh: true }), /已锁定/);
  game.metadata_locked = false;

  // Verify undo restores original bangumi source and fields
  const report = await revertMutations(ctx, mutations);
  assert.equal(report.reverted, 1);
  assert.equal(report.failed, 0);
  assert.equal(game.source_type, 'bangumi');
  assert.equal(game.source_id, '13');
  assert.equal(game.name, 'クラナド');
  assert.equal(game.summary, 'Bangumi summary');
  assert.deepEqual(Array.from(sources.entries()), [['bangumi', '13']]);
});
