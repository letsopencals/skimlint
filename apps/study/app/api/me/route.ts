import { mode } from '../../../lib/config';
import { json } from '../../../lib/http';
import { sessionOf } from '../../../lib/hosted';
import { ghRater } from '../../../lib/session';

/** Who is signed in (hosted mode); local mode has no accounts. */
export async function GET(request: Request) {
  if (mode() !== 'hosted') return json({ mode: 'local', user: null });
  const session = sessionOf(request);
  return json({ mode: 'hosted', user: session ? { login: session.login, rater: ghRater(session.login) } : null });
}
