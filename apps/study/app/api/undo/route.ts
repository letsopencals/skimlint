import { mode } from '../../../lib/config';
import { fail, json, readBody } from '../../../lib/http';
import { isBatchId, localRater, removeVote } from '../../../lib/local-store';

/** Local mode: takes the last answer back out of the batch file. Hosted votes live in the browser until submit. */
export async function POST(request: Request) {
  if (mode() !== 'local') return fail(404, 'local mode only');
  const body = await readBody<{ rater?: string; batch?: string; seq?: number }>(request, 10_000);
  const rater = localRater(String(body?.rater ?? '').replace(/^local-/, ''));
  if (!rater || !isBatchId(body?.batch) || !Number.isInteger(body?.seq)) return fail(400, 'expected { rater, batch, seq }');
  return json({ removed: removeVote(rater, body!.batch!, body!.seq!) });
}
