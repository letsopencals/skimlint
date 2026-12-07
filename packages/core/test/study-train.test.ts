import { describe, expect, it } from 'vitest';
import { FIT_KEYS } from '../src/calibrate/fit.js';
import type { Profile, Vote } from '../src/study/types.js';
import { candidateModel, eligibleRaters, fitPooled, raterBudget, formatTrainReport, leaveOneRaterOut, train, type TrainOptions, DEFAULT_TRAIN } from '../src/study/train.js';
import { priorOf } from '../src/study/votes.js';
import { consentingProfile, model, syntheticCorpus, syntheticVotes, truthWith } from './study-synthetic.js';

const units = syntheticCorpus();
const truth = truthWith({ blank_ratio: -0.5, depth_mean: 0.5 });
const prior = priorOf(model);
const at = (key: string) => FIT_KEYS.indexOf(key);
const fast: Partial<TrainOptions> = { lambdas: [3], iters: 800, folds: 5, cap: 80, now: Date.parse('2026-12-07T00:00:00Z') };

function crowd(count: number, votesEach: number, firstSeed = 100): { votes: Vote[]; profiles: Map<string, Profile> } {
  const votes: Vote[] = [];
  const profiles = new Map<string, Profile>();
  for (let i = 0; i < count; i++) {
    const rater = `gh-rater${i}`;
    votes.push(...syntheticVotes(units, { rater, truth, votes: votesEach, seed: firstSeed + i, checkEvery: 10, repeatEvery: 13, noise: 0.15 }));
    profiles.set(rater, consentingProfile(rater));
  }
  return { votes, profiles };
}

describe('train', () => {
  const { votes, profiles } = crowd(8, 100);
  const result = train(votes, profiles, units, model, { ...fast, minRaters: 5 });

  it('moves the weights the way the raters judge', () => {
    const total = result.weights.reduce((sum, w) => sum + Math.abs(w), 0);
    const share = (key: string) => result.weights[at(key)] / total;
    expect(prior[at('blank_ratio')]).toBeGreaterThan(0);
    expect(share('blank_ratio')).toBeLessThan(0);
    expect(share('depth_mean')).toBeGreaterThan(prior[at('depth_mean')]);
  });

  it('scores held-out raters better than the current model and proposes the candidate', () => {
    expect(result.loro).toHaveLength(8);
    expect(result.loroSummary.gain).toBeGreaterThan(0.02);
    expect(result.gate.conditions.map((c) => c.ok)).toEqual([true, true, true, true, true]);
    expect(result.gate.propose).toBe(true);
  });

  it('refuses to propose below the minimum number of raters', () => {
    const few = train(votes, profiles, units, model, { ...fast, minRaters: 20 });
    expect(few.gate.propose).toBe(false);
    expect(few.gate.conditions[0]).toEqual({ ok: false, text: '8 eligible raters (need 20)' });
    expect(few.gate.conditions.slice(1).every((c) => c.ok)).toBe(true);
  });

  it('writes the tested weights into a version-2 model and a report', () => {
    const list = [...units.values()];
    const candidate = candidateModel(result, model, list, 'community-test');
    expect(candidate.version).toBe(2);
    expect(candidate.norms).toBe(model.norms);
    const report = formatTrainReport(result, model, candidate, list);
    expect(report).toMatch(/^# Training run: propose the candidate/);
    expect(report).toMatch(/## Units that moved most/);
  });
});

describe('per-rater influence', () => {
  const opts = { ...DEFAULT_TRAIN, ...fast } as TrainOptions;
  const base = crowd(6, 100, 300);
  const opposite = truth.map((w) => -w);

  function shift(extra: Vote[], options = opts): number {
    const profiles = new Map(base.profiles);
    for (const vote of extra) profiles.set(vote.rater, consentingProfile(vote.rater));
    const without = eligibleRaters(base.votes, profiles, units, model, options).raters;
    const withExtra = eligibleRaters([...base.votes, ...extra], profiles, units, model, options).raters;
    const before = fitPooled(without, prior, 3, options);
    const after = fitPooled(withExtra, prior, 3, options);
    return Math.hypot(...after.map((w, i) => w - before[i]));
  }

  it('lets a 3,000-vote rater move the fit no more than one ordinary rater', () => {
    const heavy = syntheticVotes(units, { rater: 'gh-heavy', truth: opposite, votes: 3000, seed: 1, noise: 0.15 });
    const normal = syntheticVotes(units, { rater: 'gh-normal', truth: opposite, votes: 100, seed: 2, noise: 0.15 });
    expect(shift(heavy)).toBeLessThanOrEqual(shift(normal) * 1.25);
  }, 30_000);

  it('would let the same rater dominate without the cap', () => {
    const uncapped = { ...opts, cap: Number.MAX_SAFE_INTEGER };
    const heavy = syntheticVotes(units, { rater: 'gh-heavy', truth: opposite, votes: 3000, seed: 1, noise: 0.15 });
    const normal = syntheticVotes(units, { rater: 'gh-normal', truth: opposite, votes: 100, seed: 2, noise: 0.15 });
    expect(shift(heavy, uncapped)).toBeGreaterThan(shift(normal, uncapped) * 1.25);
  }, 30_000);
});

describe('self-inconsistent raters', () => {
  it('count half as much as the same votes from a consistent rater', () => {
    const opts = { ...DEFAULT_TRAIN, ...fast } as TrainOptions;
    const base = crowd(6, 100, 600);
    const odd = syntheticVotes(units, { rater: 'gh-odd', truth: truth.map((w) => -w), votes: 60, seed: 3, noise: 0.15 });
    const profiles = new Map([...base.profiles, ['gh-odd', consentingProfile('gh-odd')]]);
    const raters = eligibleRaters([...base.votes, ...odd], profiles, units, model, opts).raters;
    const others = raters.filter((r) => r.rater !== 'gh-odd');
    const target = raters.find((r) => r.rater === 'gh-odd')!;
    expect(raterBudget(target, opts)).toBe(target.older.decisive.length + target.older.ties.length);

    const alone = fitPooled(others, prior, 3, opts);
    const distance = (consistency: number | undefined) => {
      const w = fitPooled([...others, { ...target, consistency }], prior, 3, opts);
      return Math.hypot(...w.map((x, i) => x - alone[i]));
    };
    expect(raterBudget({ ...target, consistency: 0.4 }, opts)).toBe(Math.floor(raterBudget(target, opts) / 2));
    expect(distance(0.4)).toBeLessThan(distance(0.9));
  }, 30_000);
});

describe('leaveOneRaterOut', () => {
  it('scores every rater once, fitted without them', () => {
    const { votes, profiles } = crowd(4, 60, 500);
    const opts = { ...DEFAULT_TRAIN, ...fast } as TrainOptions;
    const raters = eligibleRaters(votes, profiles, units, model, opts).raters;
    const rows = leaveOneRaterOut(raters, prior, 3, opts);
    expect(rows.map((r) => r.rater).sort()).toEqual(['gh-rater0', 'gh-rater1', 'gh-rater2', 'gh-rater3']);
    for (const row of rows) expect(row.n).toBeGreaterThan(0);
  });
});
