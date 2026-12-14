import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { releaseInfo, upload } from './publish.mjs';

test('tags use the directory and ZIP names use the manifest ID', () => {
  const info = releaseInfo('ai-agent', '1.2.3', false);
  assert.equal(info.tag, 'ai-agent/v1.2.3');
  assert.equal(info.asset, 'example-ai-agent-1.2.3.zip');
  assert.throws(() => releaseInfo('../templates/basic', '1.0.0', false), /Unknown plugin/);
  for (const version of ['v1.2.3', '1.2', '01.2.3', '1.0.0\nfoo=bar']) {
    assert.throws(() => releaseInfo('hitode', version, false), /Enter a version/);
  }
});

test('upload verifies the ZIP, request and Umbra response', async t => {
  const info = { ...releaseInfo('hitode', '0.2.0', false), pluginId: 42 };
  const cwd = process.cwd();
  const dir = mkdtempSync(join(tmpdir(), 'lunabox-publish-'));
  t.after(() => {
    process.chdir(cwd);
    rmSync(dir, { recursive: true, force: true });
  });
  process.chdir(dir);
  writeFileSync('plugin.json', JSON.stringify({ id: info.id, version: info.version }));
  execFileSync('zip', ['-q', info.asset, 'plugin.json']);
  const zip = readFileSync(info.asset);
  const sha256 = createHash('sha256').update(zip).digest('hex');
  const data = { plugin_id: 42, version: info.version, sha256, status: 'pending' };
  const send = (plugin = info) => upload(plugin, '更新说明', 'https://market.invalid/', 'umbra_mpt_test');
  const request = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url.href, 'https://market.invalid/api/v1/market/author/plugins/42/versions');
    assert.equal(options.method, 'POST');
    assert.equal(options.headers.Authorization, 'Bearer umbra_mpt_test');
    assert.equal(options.body.get('changelog'), '更新说明');
    const file = options.body.get('package');
    assert.equal(file.name, info.asset);
    assert.deepEqual(Buffer.from(await file.arrayBuffer()), zip);
    return Response.json({ code: 0, data });
  });
  await assert.rejects(send({ ...info, version: '0.3.0' }), /does not match/);
  assert.equal(request.mock.callCount(), 0);
  assert.equal(await send(), 'pending');
  data.status = 'published';
  assert.equal(await send(), 'published');
  data.sha256 = 'wrong';
  await assert.rejects(send(), /Unexpected Umbra response/);
  request.mock.mockImplementation(async () => Response.json({ code: 1, msg: 'duplicate' }, { status: 409 }));
  await assert.rejects(send(), /409: duplicate/);
});
