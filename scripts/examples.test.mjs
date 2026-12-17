import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const examples = new URL('../examples/', import.meta.url);

function messages(bundle, prefix = '', result = new Map()) {
  for (const [name, value] of Object.entries(bundle)) {
    const key = prefix + name;
    if (typeof value === 'string') {
      assert.ok(value.trim(), `Empty translation for ${key}`);
      assert.ok(!result.has(key), `Duplicate translation for ${key}`);
      result.set(key, [...new Set(value.match(/\{[\w.-]+\}/g))].sort());
    } else {
      assert.ok(value && typeof value === 'object' && !Array.isArray(value), `Invalid translation for ${key}`);
      messages(value, key + '.', result);
    }
  }
  return result;
}

for (const entry of readdirSync(examples, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue;
  test(`${entry.name} has matching translation keys and placeholders in each advertised language`, () => {
    const dir = new URL(`${entry.name}/`, examples);
    const read = file => JSON.parse(readFileSync(new URL(file, dir), 'utf8'));
    const english = messages(read('locales/en-US.json'));
    assert.ok(english.size > 0);
    for (const locale of Object.keys(read('plugin.json').name)) {
      if (locale !== 'en-US') assert.deepEqual(messages(read(`locales/${locale}.json`)), english, locale);
    }
  });
}
