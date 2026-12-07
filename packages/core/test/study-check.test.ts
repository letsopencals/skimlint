import { describe, expect, it } from 'vitest';
import { rng } from '../src/calibrate/sample.js';
import { binomialTwoSided, checkBatch, checkRater, formatCheckMarkdown } from '../src/study/check.js';
import { consentingProfile, model, syntheticCorpus, syntheticVotes, truthWith } from './study-synthetic.js';

const units = syntheticCorpus();
const truth = truthWith({ blank_ratio: -0.5, depth_mean: 0.5 });
const now = Date.parse('2026-12-07T00:00:00Z');
const run = (rater: string, votes: ReturnType<typeof syntheticVotes>) =>
  checkRater({ rater, votes, profile: consentingProfile(rater), errors: [] }, units, model, now);

describe('binomial test', () => {
  it('is 1 at an even split and tiny for 30 of 30', () => {
    expect(binomialTwoSided(20, 10)).toBe(1);
    expect(binomialTwoSided(30, 30)).toBeLessThan(1e-8);
  });
});

describe('checkRater', () => {
  it('passes a consistent human-paced rater', () => {
    const report = run('gh-human', syntheticVotes(units, { rater: 'gh-human', truth, votes: 120, seed: 1, repeatEvery: 12, checkEvery: 11, noise: 0.1 }));
    expect(report.reasons).toEqual([]);
    expect(report.verdict).toBe('clean');
  });

  it('passes a consistent rater whose taste differs from the model on some features', () => {
    const different = truthWith({ blank_ratio: -0.5, depth_mean: -0.3, short_word_share: -0.2 });
    const report = run('gh-different', syntheticVotes(units, { rater: 'gh-different', truth: different, votes: 200, seed: 2, repeatEvery: 12, checkEvery: 7, noise: 0.1 }));
    expect(report.stats.checks.n).toBeGreaterThanOrEqual(5);
    expect(report.reasons).toEqual([]);
  });

  it('only flags, never rejects, a consistent rater who reverses even the clear check pairs', () => {
    const opposite = truthWith({}).map((w) => -w);
    const report = run('gh-contrarian', syntheticVotes(units, { rater: 'gh-contrarian', truth: opposite, votes: 200, seed: 2, repeatEvery: 12, checkEvery: 7, noise: 0.1 }));
    expect(report.verdict).toBe('flagged');
    expect(report.reasons).toHaveLength(1);
    expect(report.reasons[0]).toMatch(/check pairs answered against the clear side/);
  });

  it('rejects a bot that always picks the left side', () => {
    const report = run('gh-leftbot', syntheticVotes(units, { rater: 'gh-leftbot', truth, votes: 100, seed: 3, pick: () => 'a' }));
    expect(report.verdict).toBe('rejected');
    expect(report.reasons.join(' ')).toMatch(/left side/);
  });

  it('flags a rater answering faster than the reading floor', () => {
    const jitter = rng(4);
    const report = run('gh-fast', syntheticVotes(units, { rater: 'gh-fast', truth, votes: 100, seed: 4, ms: () => 700 + jitter() * 400 }));
    expect(report.verdict).not.toBe('clean');
    expect(report.reasons.join(' ')).toMatch(/reading floor|votes per minute/);
  });

  it('flags a rater whose mirrored repeats disagree', () => {
    const coin = rng(42);
    const report = run('gh-coin', syntheticVotes(units, { rater: 'gh-coin', truth, votes: 300, seed: 5, repeatEvery: 3, pick: () => (coin() < 0.5 ? 'a' : 'b') }));
    expect(report.verdict).toBe('flagged');
    expect(report.reasons.join(' ')).toMatch(/mirrored repeats agree/);
  });

  it('rejects answers timed before the pair was served', () => {
    const votes = syntheticVotes(units, { rater: 'gh-forger', truth, votes: 30, seed: 6 });
    votes[3].servedAt = new Date(Date.parse(votes[3].at) + 1000).toISOString();
    expect(run('gh-forger', votes).verdict).toBe('rejected');
  });

  it('rejects a GitHub rater without recorded consent', () => {
    const votes = syntheticVotes(units, { rater: 'gh-quiet', truth, votes: 30, seed: 7 });
    const report = checkRater({ rater: 'gh-quiet', votes, errors: [] }, units, model, now);
    expect(report.reasons[0]).toMatch(/consent/);
  });
});

describe('checkBatch', () => {
  it('takes the worst rater verdict and keeps echoed strings inert in markdown', () => {
    const votes = syntheticVotes(units, { rater: 'gh-human', truth, votes: 40, seed: 8 });
    const report = checkBatch(
      { votes, profiles: new Map([['gh-human', consentingProfile('gh-human')]]), errors: [{ rater: 'gh-human', message: 'x.jsonl:1: unit a is not in the corpus: @maintainer <img>' }] },
      units,
      model,
      now,
    );
    expect(report.verdict).toBe('rejected');
    const markdown = formatCheckMarkdown(report);
    expect(markdown).not.toMatch(/@maintainer|<img>/);
  });
});
