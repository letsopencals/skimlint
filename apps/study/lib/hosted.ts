import { hostedConfig, secret } from './config';
import { GitHubApp } from './github';
import { readSession, SESSION_COOKIE, type Session } from './session';

const cache = globalThis as typeof globalThis & { __studyGitHub?: GitHubApp };

/** One GitHub App client per process, so its installation token is reused. */
export function gitHubApp(): GitHubApp {
  const config = hostedConfig();
  cache.__studyGitHub ??= new GitHubApp({
    apiUrl: config.apiUrl,
    appId: config.appId,
    privateKey: config.privateKey,
    installationId: config.installationId,
    repo: config.repo,
    baseBranch: config.baseBranch,
  });
  return cache.__studyGitHub;
}

/** Reads the signed session cookie from a request's Cookie header. */
export function sessionOf(request: Request): Session | null {
  const header = request.headers.get('cookie') ?? '';
  const match = header.split(/;\s*/).find((part) => part.startsWith(`${SESSION_COOKIE}=`));
  return readSession(match ? decodeURIComponent(match.slice(SESSION_COOKIE.length + 1)) : undefined, secret());
}

/** The OAuth callback URL: STUDY_PUBLIC_URL when set (behind proxies), else the request's own origin. */
export function callbackUrl(request: Request): string {
  const base = hostedConfig().publicUrl ?? new URL(request.url).origin;
  return `${base}/api/auth/callback`;
}
