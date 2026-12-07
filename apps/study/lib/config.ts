import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

/**
 * The monorepo root: the nearest parent of the working directory that holds `packages/core` (a checkout) or
 * `data/corpus/manifest.json` (a deployment, where only the traced files ship and `packages/core` has no
 * package.json).
 */
export function repoRoot(): string {
  if (process.env.STUDY_REPO_ROOT) return resolve(process.env.STUDY_REPO_ROOT);
  let dir = process.cwd();
  for (;;) {
    if (existsSync(join(dir, 'packages', 'core', 'package.json'))) return dir;
    if (existsSync(join(dir, 'data', 'corpus', 'manifest.json'))) return dir;
    const parent = dirname(dir);
    if (parent === dir) return process.cwd();
    dir = parent;
  }
}

/** The app's own folder, where the dev fixtures and the dev secret live. */
export function appDir(): string {
  const root = repoRoot();
  const inRepo = join(root, 'apps', 'study');
  return existsSync(inRepo) ? inRepo : process.cwd();
}

// The tracer can't follow these runtime paths; next.config.ts lists the files to ship instead.
export const corpusDir = () => resolve(/*turbopackIgnore: true*/ process.env.STUDY_CORPUS_DIR ?? join(repoRoot(), 'data', 'corpus'));
export const votesDir = () => resolve(/*turbopackIgnore: true*/ process.env.STUDY_VOTES_DIR ?? join(repoRoot(), 'data', 'votes'));

export type Mode = 'local' | 'hosted';

/** Hosted as soon as a GitHub OAuth app is configured; everything else runs in local mode. */
export function mode(): Mode {
  return process.env.GITHUB_CLIENT_ID ? 'hosted' : 'local';
}

export interface HostedConfig {
  clientId: string;
  clientSecret: string;
  appId: string;
  privateKey: string;
  installationId: string;
  repo: string;
  baseBranch: string;
  apiUrl: string;
  webUrl: string;
  publicUrl?: string;
}

const REQUIRED_HOSTED = [
  'STUDY_SECRET', 'GITHUB_CLIENT_ID', 'GITHUB_CLIENT_SECRET', 'GITHUB_APP_ID', 'GITHUB_APP_PRIVATE_KEY',
  'GITHUB_APP_INSTALLATION_ID', 'STUDY_REPO',
];

/** The names of required hosted variables that are not set. */
export const missingHostedVars = () => REQUIRED_HOSTED.filter((name) => !process.env[name]);

/** Hosted settings; throws naming every missing variable, so a half-configured deployment fails loudly. */
export function hostedConfig(): HostedConfig {
  const missing = missingHostedVars();
  if (missing.length) throw new Error(`hosted mode needs ${missing.join(', ')}`);
  const env = process.env as Record<string, string>;
  return {
    clientId: env.GITHUB_CLIENT_ID,
    clientSecret: env.GITHUB_CLIENT_SECRET,
    appId: env.GITHUB_APP_ID,
    // Vercel and .env files often hold the PEM on one line with literal "\n".
    privateKey: env.GITHUB_APP_PRIVATE_KEY.replace(/\\n/g, '\n'),
    installationId: env.GITHUB_APP_INSTALLATION_ID,
    repo: env.STUDY_REPO,
    baseBranch: env.STUDY_BASE_BRANCH || 'main',
    apiUrl: (env.GITHUB_API_URL || 'https://api.github.com').replace(/\/$/, ''),
    webUrl: (env.GITHUB_WEB_URL || 'https://github.com').replace(/\/$/, ''),
    publicUrl: env.STUDY_PUBLIC_URL?.replace(/\/$/, ''),
  };
}

const globalState = globalThis as typeof globalThis & { __studySecret?: string };

/**
 * The HMAC key for tickets and the session cookie. Hosted mode requires STUDY_SECRET. Locally a random key is
 * kept in apps/study/.cache so tickets survive dev-server restarts and hot reloads.
 */
export function secret(): string {
  if (process.env.STUDY_SECRET) return process.env.STUDY_SECRET;
  if (mode() === 'hosted') throw new Error('hosted mode needs STUDY_SECRET');
  if (globalState.__studySecret) return globalState.__studySecret;

  const file = join(appDir(), '.cache', 'dev-secret');
  if (existsSync(file)) {
    globalState.__studySecret = readFileSync(file, 'utf8').trim();
  } else {
    globalState.__studySecret = randomBytes(32).toString('hex');
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, globalState.__studySecret);
  }
  return globalState.__studySecret;
}
