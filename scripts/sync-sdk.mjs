import { readFileSync, readdirSync, writeFileSync } from 'node:fs';

// init copies each template outside the workspace, where npm needs a regular version.
const version = readFileSync(0, 'utf8').trim();
if (!/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(version)) {
  throw new Error('Set catalog.lunabox to an exact SDK version in pnpm-workspace.yaml');
}

const templates = new URL('../templates/', import.meta.url);
for (const entry of readdirSync(templates, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue;
  const file = new URL(entry.name + '/package.json', templates);
  const pkg = JSON.parse(readFileSync(file, 'utf8'));
  if (pkg.devDependencies.lunabox === version) continue;
  if (process.argv.includes('--check')) {
    throw new Error(`Run pnpm sync:sdk to update templates/${entry.name} to lunabox@${version}`);
  }
  pkg.devDependencies.lunabox = version;
  writeFileSync(file, JSON.stringify(pkg, null, 2) + '\n');
}
