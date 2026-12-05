// Keep development commands offline when only the workspace frontend's tools are installed.
const { createRequire } = require('node:module');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');

const sdkDir = resolve(__dirname, '../../../../packages/plugin-sdk');
const frontendDir = resolve(__dirname, '../../../../frontend');

// npm preloads this file before Node sets require.main.
if (process.argv[1] && resolve(process.argv[1]) === __filename) {
  const tsc = require.resolve('typescript/bin/tsc', {
    paths: [resolve(__dirname, '..'), sdkDir, frontendDir],
  });
  require(tsc);
} else if (process.env.npm_lifecycle_event === 'build') {
  const sdk = createRequire(resolve(sdkDir, 'package.json'));
  try {
    sdk.resolve('esbuild');
  } catch (err) {
    if (err.code !== 'MODULE_NOT_FOUND') throw err;
    const frontend = createRequire(resolve(frontendDir, 'package.json'));
    const vite = createRequire(frontend.resolve('vite/package.json'));
    const esbuild = pathToFileURL(vite.resolve('esbuild')).href;
    const cli = pathToFileURL(sdk.resolve('./bin/lunabox-plugin.mjs')).href;
    require('node:module').registerHooks({
      resolve(specifier, context, next) {
        if (specifier === 'esbuild' && context.parentURL === cli) {
          return { url: esbuild, shortCircuit: true };
        }
        return next(specifier, context);
      },
    });
  }
}
