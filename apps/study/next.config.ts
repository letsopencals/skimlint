import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { NextConfig } from 'next';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, '../..');

const nextConfig: NextConfig = {
  // The workspace's node_modules and packages/core sit above the app.
  turbopack: { root: repoRoot },
  outputFileTracingRoot: repoRoot,
  // skimlint locates its bundled model with import.meta.url and loads Shiki grammars lazily, so it must run
  // from node_modules as plain Node code, not be bundled.
  serverExternalPackages: ['skimlint', 'shiki'],
  // Files read from disk at runtime, which the tracer can't see through the imports.
  outputFileTracingIncludes: {
    '/api/**': ['../../packages/core/models/**', '../../data/corpus/**', './fixtures/**'],
    '/**': ['../../packages/core/models/**', '../../data/corpus/**', './fixtures/**'],
  },
  poweredByHeader: false,
  // No generated AGENTS.md in the app folder.
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default nextConfig;
