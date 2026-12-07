#!/usr/bin/env node
// Builds the extension into packages/vscode/dist:
//   extension.js        the client, bundled with vscode-languageclient (CommonJS, `vscode` left external)
//   skimlint-lsp.mjs   the language server, copied from plugin/dist (built by packages/core/scripts/bundle.mjs)
// The result loads without node_modules, so it can be packaged with `vsce package --no-dependencies`.
//
// Usage: node packages/vscode/scripts/build.mjs
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const extensionDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const distDir = resolve(extensionDir, 'dist');
const serverBundle = resolve(extensionDir, '../../plugin/dist/skimlint-lsp.mjs');

if (!existsSync(serverBundle)) {
  console.error(`missing ${serverBundle}; run \`npm run bundle\` at the repo root first`);
  process.exit(1);
}

mkdirSync(distDir, { recursive: true });
await build({
  absWorkingDir: extensionDir,
  entryPoints: ['src/extension.ts'],
  outfile: resolve(distDir, 'extension.js'),
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  external: ['vscode'],
  minify: true,
  legalComments: 'eof',
  logLevel: 'warning',
});
copyFileSync(serverBundle, resolve(distDir, 'skimlint-lsp.mjs'));
console.log(`${distDir}: extension.js, skimlint-lsp.mjs`);
