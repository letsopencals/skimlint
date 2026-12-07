import { describe, expect, it } from 'vitest';
import type { Profile, Vote } from 'skimlint';
import { issueTicket } from '../lib/ticket';
import { checkBatch, checkVote, cleanProfile, type SignedVote, type VoteContext } from '../lib/votes';

const KEY = 'k';
const SERVED = new Date('2026-12-07T10:00:00Z');
const A = 'o/r@abc:x.ts#L1-9';
const B = 'o/r@abc:y.ts#L1-12';
const ctx: VoteContext = { key: KEY, rater: 'gh-octocat', now: new Date('2026-12-07T10:05:00Z'), hasUnit: (id) => id === A || id === B };

function signed(overrides: Partial<Vote> = {}, pair: { kind?: 'pair' | 'repeat' | 'check'; repeatOf?: number } = {}): SignedVote {
  const { token, body } = issueTicket({ a: A, b: B, kind: pair.kind ?? 'pair', repeatOf: pair.repeatOf }, KEY, SERVED);
  const vote: Vote = {
    v: 1, rater: 'gh-octocat', a: A, b: B, choice: 'a', kind: body.kind, ...(body.repeatOf === undefined ? {} : { repeatOf: body.repeatOf }),
    ms: 6000, at: '2026-12-07T10:00:07Z', seq: 0, client: 'study@0.1.0', ...overrides,
  };
  return { vote, ticket: token };
}

const profile: Profile = { v: 1, rater: 'gh-octocat', languages: { daily: ['ts'], used: [], never: ['go'] }, consent: true, at: '2026-12-07T10:00:00Z' };

describe('checkVote', () => {
  it('accepts a well-formed vote and stamps servedAt from the ticket', () => {
    const check = checkVote(signed(), ctx);
    expect(check.ok).toBe(true);
    if (check.ok) expect(check.vote.servedAt).toBe(SERVED.toISOString());
  });

  it('keeps only Vote fields in the stored line', () => {
    const input = signed();
    (input.vote as unknown as Record<string, unknown>).extra = 'x';
    const check = checkVote(input, ctx);
    expect(check.ok && Object.keys(check.vote)).not.toContain('extra');
  });

  it.each([
    ['another rater', { rater: 'gh-mallory' }, 'rater must be gh-octocat'],
    ['swapped units', { a: B, b: A }, 'pair differs from ticket'],
    ['a different kind', { kind: 'check' as const }, 'kind differs from ticket'],
    ['a forged servedAt', { servedAt: '2026-12-07T09:00:00.000Z' }, 'servedAt differs from ticket'],
    ['an unknown choice', { choice: 'left' as never }, 'bad choice'],
    ['a negative seq', { seq: -1 }, 'bad seq'],
    ['a time longer than the pair was shown', { ms: 60_000 }, 'ms longer than the pair was shown'],
    ['an answer before the pair was served', { at: '2026-12-07T09:59:00Z', ms: 10 }, 'answered before it was served'],
    ['an answer in the future', { at: '2026-12-07T11:00:00Z' }, 'answer time in the future'],
  ])('rejects %s', (_, overrides, reason) => {
    expect(checkVote(signed(overrides), ctx)).toEqual({ ok: false, reason });
  });

  it('rejects a vote without a valid ticket', () => {
    expect(checkVote({ ...signed(), ticket: 'nope' }, ctx).ok).toBe(false);
  });

  it('rejects units missing from the corpus', () => {
    expect(checkVote(signed(), { ...ctx, hasUnit: () => false })).toEqual({ ok: false, reason: 'unknown unit' });
  });

  it('carries repeatOf from the ticket', () => {
    const check = checkVote(signed({}, { kind: 'repeat', repeatOf: 3 }), ctx);
    expect(check.ok && check.vote.repeatOf).toBe(3);
  });
});

describe('checkBatch', () => {
  it('accepts distinct tickets and seqs with consent', () => {
    const batch = [signed({ seq: 0 }), signed({ seq: 1 })];
    const check = checkBatch(batch, profile, ctx);
    expect(check.ok && check.votes.map((vote) => vote.seq)).toEqual([0, 1]);
  });

  it('requires consent', () => {
    expect(checkBatch([signed()], { ...profile, consent: false }, ctx)).toEqual({ ok: false, errors: ['consent is required'] });
    expect(checkBatch([signed()], null, ctx).ok).toBe(false);
  });

  it('rejects a profile of another rater', () => {
    expect(checkBatch([signed()], { ...profile, rater: 'gh-other' }, ctx).ok).toBe(false);
  });

  it('rejects the same ticket answered twice', () => {
    const one = signed({ seq: 0 });
    const check = checkBatch([one, { ...one, vote: { ...one.vote, seq: 1 } }], profile, ctx);
    expect(check).toEqual({ ok: false, errors: ['vote 1: ticket used twice'] });
  });

  it('rejects a seq used twice', () => {
    const check = checkBatch([signed({ seq: 4 }), signed({ seq: 4 })], profile, ctx);
    expect(check).toEqual({ ok: false, errors: ['vote 1: seq 4 used twice'] });
  });

  it('rejects an empty batch', () => {
    expect(checkBatch([], profile, ctx).ok).toBe(false);
  });
});

describe('cleanProfile', () => {
  it('drops unknown fields and bad values and forces the rater', () => {
    const cleaned = cleanProfile(
      { rater: 'gh-x', languages: { daily: ['ts', '<script>'], used: 'go', never: [] }, years: '99', aiShare: 'most', consent: 'yes', hack: 1 },
      'gh-octocat',
      new Date('2026-12-07T00:00:00Z'),
    );
    expect(cleaned).toEqual({
      v: 1, rater: 'gh-octocat', languages: { daily: ['ts'], used: [], never: [] }, aiShare: 'most', consent: false, at: '2026-12-07T00:00:00.000Z',
    });
  });
});
