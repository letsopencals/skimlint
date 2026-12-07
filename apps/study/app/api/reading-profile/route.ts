import type { Vote } from 'skimlint';
import { corpus } from '../../../lib/corpus';
import { fail, json, readBody } from '../../../lib/http';
import { allow, clientIp } from '../../../lib/rate-limit';
import { profileAndModel } from '../../../lib/reading';

const LIMIT = 20_000;

/** The voter's reading profile and personal model, from the votes the page sends. */
export async function POST(request: Request) {
  if (!allow(`profile:${clientIp(request)}`, 60, 60_000)) return fail(429, 'too many requests, slow down a little');
  const body = await readBody<{ votes?: Vote[] }>(request, 8_000_000);
  if (!Array.isArray(body?.votes)) return fail(400, 'expected { votes }');
  const { units, model } = corpus();
  const votes = body.votes
    .slice(-LIMIT)
    .filter((vote) => vote && units.has(vote.a) && units.has(vote.b) && ['a', 'b', 'same', 'skip'].includes(vote.choice));
  return json(profileAndModel(votes, units, model));
}
