import { mode, secret } from '../../../lib/config';
import { corpus } from '../../../lib/corpus';
import { fail, json, readBody, sourceOf } from '../../../lib/http';
import { appendVote, isBatchId, localRater, nextSeq } from '../../../lib/local-store';
import { allow, clientIp } from '../../../lib/rate-limit';
import { checkVote, type SignedVote } from '../../../lib/votes';

/**
 * Checks one answer against its ticket and reveals where the two units come from. In local mode the vote is also
 * written to data/votes/local-<name>/<batch>.jsonl, with its seq taken from disk.
 */
export async function POST(request: Request) {
  if (!allow(`answer:${clientIp(request)}`, 240, 60_000)) return fail(429, 'too many requests, slow down a little');
  const body = await readBody<SignedVote & { batch?: string }>(request, 100_000);
  if (!body?.vote) return fail(400, 'expected { vote, ticket }');

  const units = corpus().units;
  const local = mode() === 'local';
  const rater = local ? localRater(String(body.vote.rater ?? '').replace(/^local-/, '')) : String(body.vote.rater ?? '');
  if (!rater) return fail(400, 'bad rater name');
  const seq = local ? nextSeq(rater) : body.vote.seq;

  // The server's clock stamps the answer, matching the server-stamped servedAt in the ticket.
  const check = checkVote(
    { vote: { ...body.vote, seq, at: new Date().toISOString() }, ticket: body.ticket },
    { key: secret(), rater, now: new Date(), hasUnit: (id) => units.has(id) },
  );
  if (!check.ok) return fail(400, check.reason);

  if (local) {
    if (!isBatchId(body.batch)) return fail(400, 'bad batch id');
    appendVote(rater, body.batch, check.vote);
  }
  return json({
    vote: check.vote,
    reveal: { a: sourceOf(units.get(check.vote.a)!), b: sourceOf(units.get(check.vote.b)!) },
  });
}
