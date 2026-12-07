import type { Fetch } from './github';

export interface GitHubUser {
  login: string;
  id: number;
}

/** GitHub's sign-in page; `read:user` only, so the app never gets write access to the voter's repos. */
export function authorizeUrl(webUrl: string, clientId: string, redirectUri: string, state: string): string {
  const params = new URLSearchParams({ client_id: clientId, redirect_uri: redirectUri, scope: 'read:user', state, allow_signup: 'true' });
  return `${webUrl}/login/oauth/authorize?${params}`;
}

/** Trades the callback's code for a user token, reads who signed in, and forgets the token. */
export async function signedInUser(
  options: { webUrl: string; apiUrl: string; clientId: string; clientSecret: string; redirectUri: string; fetch?: Fetch },
  code: string,
): Promise<GitHubUser> {
  const http = options.fetch ?? fetch;
  const exchange = await http(`${options.webUrl}/login/oauth/access_token`, {
    method: 'POST',
    headers: { accept: 'application/json', 'content-type': 'application/json', 'user-agent': 'skimlint-study' },
    body: JSON.stringify({ client_id: options.clientId, client_secret: options.clientSecret, code, redirect_uri: options.redirectUri }),
  });
  const token = (await exchange.json()) as { access_token?: string; error?: string };
  if (!token.access_token) throw new Error(`GitHub sign-in failed: ${token.error ?? exchange.status}`);

  const response = await http(`${options.apiUrl}/user`, {
    headers: { accept: 'application/vnd.github+json', authorization: `Bearer ${token.access_token}`, 'user-agent': 'skimlint-study' },
  });
  if (!response.ok) throw new Error(`GitHub user lookup failed: ${response.status}`);
  const user = (await response.json()) as GitHubUser;
  return { login: user.login, id: user.id };
}
