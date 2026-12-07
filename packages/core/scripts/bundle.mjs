#!/usr/bin/env node
// Builds the two self-contained files the Claude Code plugin, the VS Code extension and the GitHub Action
// run without an npm install:
//   plugin/dist/skimlint.mjs      the CLI (hook, explain, check, scan, ...)
//   plugin/dist/skimlint-lsp.mjs  the language server (node skimlint-lsp.mjs --stdio)
// Both need only Node. Shiki stays external: only `calibrate serve` loads it, and that command needs a
// full install anyway. The default model is inlined because a single file has no models/ folder beside it.
//
// Usage: node packages/core/scripts/bundle.mjs
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const coreDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = resolve(coreDir, '../../plugin/dist');

const defaultModel = JSON.stringify(JSON.parse(readFileSync(resolve(coreDir, 'models/default.json'), 'utf8')));

// vscode-languageserver is CommonJS; an ESM bundle has no `require` of its own for the Node built-ins it loads.
const requireShim = "import { createRequire as __skimlintCreateRequire } from 'node:module';\n" +
  'const require = __skimlintCreateRequire(import.meta.url);';

const shared = {
  absWorkingDir: coreDir,
  bundle: true,
  platform: 'node',
  format: 'esm',
  // node20, not 22: VS Code runs the language server on its own bundled Node (20 in VS Code 1.91).
  target: 'node20',
  external: ['shiki'],
  define: { SKIMLINT_EMBEDDED_MODEL: JSON.stringify(defaultModel) },
  banner: { js: requireShim },
  legalComments: 'eof',
  logLevel: 'warning',
};

const bundles = [
  { entry: 'src/cli.ts', out: 'skimlint.mjs' },
  { entry: 'src/lsp/server.ts', out: 'skimlint-lsp.mjs' },
];

for (const { entry, out } of bundles) {
  const outfile = resolve(outDir, out);
  const result = await build({ ...shared, entryPoints: [entry], outfile, metafile: true });
  const bytes = Object.values(result.metafile.outputs)[0].bytes;
  console.log(`${outfile}  ${(bytes / 1024).toFixed(0)} KiB`);
}
