import { mode } from '../../../lib/config';
import { fail, json } from '../../../lib/http';
import { localRater, readProfile, readVotes } from '../../../lib/local-store';

/** Local mode: a returning voter's votes and profile from disk, so a session continues where it stopped. */
export async function GET(request: Request) {
  if (mode() !== 'local') return fail(404, 'local mode only');
  const name = new URL(request.url).searchParams.get('name') ?? '';
  const rater = localRater(name);
  if (!rater) return fail(400, 'bad rater name');
  return json({ rater, votes: readVotes(rater), profile: readProfile(rater) });
}
