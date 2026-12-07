import { NextResponse, type NextRequest } from 'next/server';
import { hostedConfig, missingHostedVars, mode, secret } from '../../../../lib/config';
import { fail } from '../../../../lib/http';
import { callbackUrl } from '../../../../lib/hosted';
import { signedInUser } from '../../../../lib/oauth';
import { SESSION_COOKIE, SESSION_TTL_S, STATE_COOKIE, sessionToken } from '../../../../lib/session';
import { verifyValue } from '../../../../lib/signing';

/** GitHub sends the voter back here; the state cookie proves this browser started the sign-in. */
export async function GET(request: NextRequest) {
  if (mode() !== 'hosted') return fail(404, 'sign-in is only used in hosted mode');
  if (missingHostedVars().length) return fail(503, `the server is not fully configured: ${missingHostedVars().join(', ')} missing`);
  const config = hostedConfig();
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const saved = verifyValue<{ state: string; next: string }>(request.cookies.get(STATE_COOKIE)?.value ?? '', secret());
  if (!code || !saved || saved.state !== url.searchParams.get('state')) return fail(400, 'sign-in expired, please try again');

  const user = await signedInUser(
    { webUrl: config.webUrl, apiUrl: config.apiUrl, clientId: config.clientId, clientSecret: config.clientSecret, redirectUri: callbackUrl(request) },
    code,
  );
  const response = NextResponse.redirect(new URL(saved.next, config.publicUrl ?? url.origin));
  response.cookies.delete({ name: STATE_COOKIE, path: '/api/auth' });
  response.cookies.set(SESSION_COOKIE, sessionToken(user, secret()), {
    httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge: SESSION_TTL_S,
  });
  return response;
}
