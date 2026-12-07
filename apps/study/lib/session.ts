import { signValue, verifyValue } from './signing';

export const SESSION_COOKIE = 'study_session';
export const STATE_COOKIE = 'study_oauth_state';
export const SESSION_TTL_S = 7 * 24 * 3600;

export interface Session {
  t: 'session';
  login: string;
  id: number;
  exp: number;
}

export function sessionToken(user: { login: string; id: number }, key: string, now = Date.now()): string {
  const session: Session = { t: 'session', login: user.login, id: user.id, exp: Math.floor(now / 1000) + SESSION_TTL_S };
  return signValue(session, key);
}

export function readSession(token: string | undefined, key: string, now = Date.now()): Session | null {
  if (!token) return null;
  const session = verifyValue<Session>(token, key);
  if (!session || session.t !== 'session' || session.exp * 1000 < now) return null;
  return session;
}

/** GitHub logins are case-insensitive; the rater id is the lowercase form. */
export const ghRater = (login: string) => `gh-${login.toLowerCase()}`;
