import { randomBytes } from 'node:crypto';
import { NextResponse } from 'next/server';
import { hostedConfig, missingHostedVars, mode, secret } from '../../../../lib/config';
import { fail } from '../../../../lib/http';
import { callbackUrl } from '../../../../lib/hosted';
import { authorizeUrl } from '../../../../lib/oauth';
import { STATE_COOKIE } from '../../../../lib/session';
import { signValue } from '../../../../lib/signing';

/** `next` as a path on this site, or `/me` when it would lead anywhere else. */
function samePath(requested: string | null, origin: string): string {
  if (!requested?.startsWith('/')) return '/me';
  const target = new URL(requested, origin);
  return target.origin === origin ? target.pathname + target.search : '/me';
}

/** Starts GitHub sign-in. `next` is the page to return to (same-site paths only). */
export async function GET(request: Request) {
  if (mode() !== 'hosted') return fail(404, 'sign-in is only used in hosted mode');
  if (missingHostedVars().length) return fail(503, `the server is not fully configured: ${missingHostedVars().join(', ')} missing`);
  const config = hostedConfig();
  const next = samePath(new URL(request.url).searchParams.get('next'), new URL(request.url).origin);
  const state = randomBytes(16).toString('base64url');

  const response = NextResponse.redirect(authorizeUrl(config.webUrl, config.clientId, callbackUrl(request), state));
  response.cookies.set(STATE_COOKIE, signValue({ state, next }, secret()), {
    httpOnly: true, secure: true, sameSite: 'lax', path: '/api/auth', maxAge: 600,
  });
  return response;
}
