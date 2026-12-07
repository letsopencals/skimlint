import type { Profile } from 'skimlint';
import { hostedConfig, mode, secret } from '../../../lib/config';
import { corpus } from '../../../lib/corpus';
import { gitHubApp, sessionOf } from '../../../lib/hosted';
import { fail, json, readBody } from '../../../lib/http';
import { batchId } from '../../../lib/local-store';
import { allow } from '../../../lib/rate-limit';
import { ghRater } from '../../../lib/session';
import { checkBatch, cleanProfile, type SignedVote } from '../../../lib/votes';
import { submissionFiles, pullRequestText } from '../../../lib/submission';

/**
 * Hosted submission: re-checks every vote (ticket, rater = signed-in login, consent), then the GitHub App commits
 * the batch to votes/gh-<login> and opens or updates that voter's pull request.
 */
export async function POST(request: Request) {
  if (mode() !== 'hosted') return fail(404, 'local mode writes votes to disk as you go; there is nothing to submit');
  const session = sessionOf(request);
  if (!session) return fail(401, 'sign in with GitHub first');
  const rater = ghRater(session.login);
  if (!allow(`submit:${rater}`, 10, 3600_000)) return fail(429, 'too many submissions this hour, try again later');

  const body = await readBody<{ votes?: SignedVote[]; profile?: Profile }>(request, 8_000_000);
  if (!body) return fail(400, 'expected JSON');
  if (body.profile?.rater !== rater) return fail(400, `profile rater must be ${rater}`);
  const profile = cleanProfile(body.profile, rater);
  const units = corpus().units;
  const check = checkBatch(body.votes ?? [], profile, { key: secret(), rater, now: new Date(), hasUnit: (id) => units.has(id) });
  if (!check.ok) return fail(400, 'the batch was not accepted', check.errors);

  const batch = batchId();
  const files = submissionFiles(rater, batch, check.votes, profile);
  const text = pullRequestText(session.login, check.votes, hostedConfig().repo);
  try {
    const result = await gitHubApp().submit(`votes/${rater}`, files, text.commit, text.pr);
    return json({ ok: true, count: check.votes.length, batch, pr: result.pr });
  } catch (error) {
    console.error('submit failed', error);
    return fail(502, 'GitHub did not accept the batch; your votes are still in this browser, try again later');
  }
}
