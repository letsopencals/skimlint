import type { Profile, Vote, VoteChoice } from 'skimlint';
import { verifyTicket } from './ticket';

const CHOICES: VoteChoice[] = ['a', 'b', 'same', 'skip'];

/** The page may measure a little more than the server saw (clock skew, rendering). */
const MS_SLACK = 5000;
/** How far in the future a vote's time may lie (client clock ahead of the server's). */
const FUTURE_SLACK_MS = 2 * 60 * 1000;
/** A page couldn't have shown the pair for longer than this and still be a sensible measurement. */
const MAX_MS = 60 * 60 * 1000;
export const MAX_BATCH = 5000;

export interface SignedVote {
  vote: Vote;
  ticket: string;
}

export interface VoteContext {
  key: string;
  rater: string;
  now: Date;
  /** Unit ids that exist in the corpus. */
  hasUnit: (id: string) => boolean;
}

export type VoteCheck = { ok: true; vote: Vote; nonce: string } | { ok: false; reason: string };

const isIso = (value: unknown): value is string => typeof value === 'string' && Number.isFinite(Date.parse(value));

/**
 * One vote against its ticket: the pair, its kind and servedAt must be the ones the server issued, the rater the
 * signed-in voter, and the timing possible. Returns the vote as it will be stored (only the Vote fields).
 */
export function checkVote(input: SignedVote, ctx: VoteContext): VoteCheck {
  const vote = input?.vote;
  if (!vote || typeof vote !== 'object') return { ok: false, reason: 'missing vote' };
  if (vote.v !== 1) return { ok: false, reason: 'unknown vote version' };
  if (vote.rater !== ctx.rater) return { ok: false, reason: `rater must be ${ctx.rater}` };
  if (!CHOICES.includes(vote.choice)) return { ok: false, reason: 'bad choice' };
  if (!Number.isInteger(vote.seq) || vote.seq < 0) return { ok: false, reason: 'bad seq' };
  if (typeof vote.ms !== 'number' || !Number.isFinite(vote.ms) || vote.ms < 0 || vote.ms > MAX_MS) {
    return { ok: false, reason: 'bad ms' };
  }
  if (!isIso(vote.at)) return { ok: false, reason: 'bad at' };
  if (typeof vote.client !== 'string' || vote.client.length > 40) return { ok: false, reason: 'bad client' };

  const at = new Date(vote.at);
  const ticket = verifyTicket(input.ticket, ctx.key, at);
  if (!ticket.ok) return ticket;
  const t = ticket.body;
  if (vote.a !== t.a || vote.b !== t.b) return { ok: false, reason: 'pair differs from ticket' };
  if (vote.kind !== t.kind || vote.repeatOf !== t.repeatOf) return { ok: false, reason: 'kind differs from ticket' };
  if ((vote.view ?? 'normal') !== (t.view ?? 'normal')) return { ok: false, reason: 'view differs from ticket' };
  if (vote.servedAt !== undefined && vote.servedAt !== t.servedAt) return { ok: false, reason: 'servedAt differs from ticket' };
  if (!ctx.hasUnit(t.a) || !ctx.hasUnit(t.b)) return { ok: false, reason: 'unknown unit' };

  const served = Date.parse(t.servedAt);
  if (at.getTime() < served - MS_SLACK) return { ok: false, reason: 'answered before it was served' };
  if (at.getTime() > ctx.now.getTime() + FUTURE_SLACK_MS) return { ok: false, reason: 'answer time in the future' };
  if (vote.ms > at.getTime() - served + MS_SLACK) return { ok: false, reason: 'ms longer than the pair was shown' };

  const stored: Vote = {
    v: 1,
    rater: ctx.rater,
    a: t.a,
    b: t.b,
    choice: vote.choice,
    kind: t.kind,
    ...(t.repeatOf === undefined ? {} : { repeatOf: t.repeatOf }),
    ms: Math.round(vote.ms),
    servedAt: t.servedAt,
    at: vote.at,
    seq: vote.seq,
    ...(t.view ? { view: t.view } : {}),
    ...(typeof vote.theme === 'string' && vote.theme.length <= 40 ? { theme: vote.theme } : {}),
    client: vote.client,
  };
  return { ok: true, vote: stored, nonce: t.nonce };
}

export type BatchCheck = { ok: true; votes: Vote[] } | { ok: false; errors: string[] };

/** A whole submission: every vote valid, each ticket used once, each seq once, and consent given. */
export function checkBatch(items: SignedVote[], profile: Profile | null, ctx: VoteContext): BatchCheck {
  const errors: string[] = [];
  if (!Array.isArray(items) || items.length === 0) return { ok: false, errors: ['no votes'] };
  if (items.length > MAX_BATCH) return { ok: false, errors: [`at most ${MAX_BATCH} votes per submission`] };
  if (!profile || profile.consent !== true) errors.push('consent is required');
  if (profile && profile.rater !== ctx.rater) errors.push(`profile rater must be ${ctx.rater}`);

  const nonces = new Set<string>();
  const seqs = new Set<number>();
  const votes: Vote[] = [];
  items.forEach((item, index) => {
    const check = checkVote(item, ctx);
    if (!check.ok) return errors.push(`vote ${index}: ${check.reason}`);
    if (nonces.has(check.nonce)) return errors.push(`vote ${index}: ticket used twice`);
    if (seqs.has(check.vote.seq)) return errors.push(`vote ${index}: seq ${check.vote.seq} used twice`);
    nonces.add(check.nonce);
    seqs.add(check.vote.seq);
    votes.push(check.vote);
  });
  return errors.length ? { ok: false, errors: errors.slice(0, 20) } : { ok: true, votes };
}

const LANG_CODE = /^[a-z0-9+#-]{1,12}$/;

/** A profile from the page, reduced to the known fields with sane values. */
export function cleanProfile(input: unknown, rater: string, now = new Date()): Profile {
  const raw = (input && typeof input === 'object' ? input : {}) as Partial<Profile>;
  const langs = (list: unknown) => (Array.isArray(list) ? list.filter((code) => typeof code === 'string' && LANG_CODE.test(code)).slice(0, 40) : []);
  const pick = <T extends string>(value: unknown, allowed: readonly T[]) => (allowed.includes(value as T) ? (value as T) : undefined);
  const text = (value: unknown) => (typeof value === 'string' && value.length <= 40 ? value : undefined);
  const profile: Profile = {
    v: 1,
    rater,
    languages: { daily: langs(raw.languages?.daily), used: langs(raw.languages?.used), never: langs(raw.languages?.never) },
    years: pick(raw.years, ['0-2', '3-5', '6-10', '10+'] as const),
    editor: text(raw.editor),
    theme: text(raw.theme),
    aiShare: pick(raw.aiShare, ['none', 'some', 'most'] as const),
    consent: raw.consent === true,
    at: now.toISOString(),
  };
  for (const key of Object.keys(profile) as (keyof Profile)[]) if (profile[key] === undefined) delete profile[key];
  return profile;
}
