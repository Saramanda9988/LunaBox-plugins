import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, readFileSync } from 'node:fs';
import market from '../market.json' with { type: 'json' };

const readJSON = file => JSON.parse(readFileSync(file, 'utf8'));

export function releaseInfo(plugin, version, sync) {
  if (!Object.hasOwn(market, plugin)) throw new Error('Unknown plugin');
  if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version) || version.length > 64) {
    throw new Error('Enter a version such as 1.2.3 without a v prefix');
  }
  const { id } = readJSON(`examples/${plugin}/plugin.json`);
  if (typeof id !== 'string' || !/^[a-z][a-z0-9-]{0,63}$/.test(id)) throw new Error('Invalid manifest ID');
  const pluginId = market[plugin];
  if (sync && (!Number.isSafeInteger(pluginId) || pluginId <= 0)) {
    throw new Error(`Set the Umbra ID for ${plugin} in market.json or disable sync_umbra`);
  }
  return { id, pluginId, version, tag: `${plugin}/v${version}`, asset: `${id}-${version}.zip` };
}

export async function upload({ id, pluginId, version, asset }, changelog, api, token) {
  if (!token?.startsWith('umbra_mpt_')) throw new Error('Set UMBRA_PUBLISH_TOKEN to a publish token');
  if (!URL.canParse(api)) throw new Error('Set UMBRA_API_URL to the Umbra API origin');
  const url = new URL(api);
  if (url.protocol !== 'https:' || url.pathname !== '/' || url.search || url.hash || url.username || url.password) {
    throw new Error('UMBRA_API_URL must be an HTTPS origin without /api/v1');
  }
  url.pathname = `/api/v1/market/author/plugins/${pluginId}/versions`;
  const manifest = JSON.parse(execFileSync('unzip', ['-p', asset, 'plugin.json'], { encoding: 'utf8' }));
  if (manifest.id !== id || manifest.version !== version) {
    throw new Error('The GitHub Release ZIP does not match the selected plugin and version');
  }
  const zip = readFileSync(asset);
  const sha256 = createHash('sha256').update(zip).digest('hex');
  const form = new FormData();
  form.set('package', new Blob([zip], { type: 'application/zip' }), asset);
  form.set('changelog', changelog);
  const response = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form,
    redirect: 'error',
    signal: AbortSignal.timeout(120_000),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || result?.code !== 0) {
    throw new Error(`Umbra HTTP ${response.status}: ${result?.msg || 'Invalid response'}`);
  }
  const data = result.data;
  if (data?.plugin_id !== pluginId || data.version !== version || data.sha256 !== sha256 ||
      !['published', 'pending'].includes(data.status)) {
    throw new Error('Unexpected Umbra response. Check the author portal before retrying.');
  }
  return data.status;
}

if (import.meta.main) {
  const { PLUGIN, VERSION, SYNC_UMBRA, GITHUB_OUTPUT, GITHUB_STEP_SUMMARY, UMBRA_API_URL, UMBRA_PUBLISH_TOKEN } = process.env;
  const command = process.argv[2];
  const sync = command === 'upload' || SYNC_UMBRA === 'true';
  const info = releaseInfo(PLUGIN, VERSION, sync);
  if (command === 'prepare') {
    const reuse = execFileSync('git', ['tag', '--list', info.tag], { encoding: 'utf8' }).trim() === info.tag;
    if (reuse && !sync) throw new Error(`Tag ${info.tag} already exists. Choose a new version.`);
    appendFileSync(GITHUB_OUTPUT, `tag=${info.tag}\nasset=${info.asset}\nreuse=${reuse}\n`);
  } else if (command === 'upload') {
    const notes = readFileSync('changelog.txt', 'utf8').trim();
    const status = await upload(info, notes, UMBRA_API_URL, UMBRA_PUBLISH_TOKEN);
    const message = status === 'pending' ? 'pending admin review' : 'published';
    appendFileSync(GITHUB_STEP_SUMMARY, `Umbra **${info.tag}** — ${message}\n`);
  } else {
    throw new Error('Use prepare or upload');
  }
}
