import { mode } from '../../../lib/config';
import { fail, json, readBody } from '../../../lib/http';
import { localRater, writeProfile } from '../../../lib/local-store';
import { cleanProfile } from '../../../lib/votes';

/** Local mode: writes data/votes/local-<name>/profile.json. Hosted profiles travel with the submission. */
export async function POST(request: Request) {
  if (mode() !== 'local') return fail(404, 'local mode only');
  const body = await readBody<{ rater?: string; profile?: unknown }>(request, 20_000);
  const rater = localRater(String(body?.rater ?? '').replace(/^local-/, ''));
  if (!rater) return fail(400, 'bad rater name');
  const profile = cleanProfile(body?.profile, rater);
  writeProfile(rater, profile);
  return json({ profile });
}
