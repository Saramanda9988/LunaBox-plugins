import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { test } from 'node:test';

const templates = new URL('../templates/', import.meta.url);
for (const entry of readdirSync(templates, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue;
  test(`${entry.name} provides an English menu description and a bundled Umbra icon`, () => {
    const dir = new URL(`${entry.name}/`, templates);
    const manifest = JSON.parse(readFileSync(new URL('plugin.json', dir), 'utf8'));
    const description = manifest.description?.['en-US'];
    assert.ok(description?.trim());
    assert.doesNotMatch(description, /\p{Script=Han}/u);
    assert.match(manifest.icon, /^assets\/[\w.-]+\.(svg|png|webp)$/i);
    const icon = statSync(new URL(manifest.icon, dir));
    assert.ok(icon.isFile() && icon.size > 0 && icon.size <= 512 * 1024);
  });
}
