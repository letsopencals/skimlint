import { describe, expect, it } from 'vitest';
import { personalModel, readingProfile } from '../src/index.js';
import { model, syntheticCorpus, syntheticVotes, truthWith } from './study-synthetic.js';

const units = syntheticCorpus();

describe('readingProfile', () => {
  const truth = truthWith({ blank_ratio: -0.2 });
  const votes = syntheticVotes(units, { rater: 'gh-reader', truth, votes: 150, seed: 9, repeatEvery: 10, noise: 0.1 });
  const profile = readingProfile(votes, units, model);

  it('names what this reader weighs differently from the global model', () => {
    expect(profile.top).toHaveLength(3);
    const blank = profile.top.find((driver) => driver.key === 'blank_ratio');
    expect(blank).toMatchObject({ direction: 'less', label: 'blank lines' });
    expect(profile.top.reduce((sum, d) => sum + d.strength, 0)).toBeLessThanOrEqual(1);
  });

  it('counts answers and mirrored-repeat consistency', () => {
    expect(profile.n).toBe(votes.filter((v) => v.kind !== 'repeat').length);
    expect(profile.consistency).toBeGreaterThan(0.6);
  });

  it('builds a downloadable model on the global scale', () => {
    const personal = personalModel(votes, units, model);
    const sum = (w: Record<string, number>) => Object.values(w).reduce((s, x) => s + Math.abs(x), 0);
    expect(personal.version).toBe(2);
    expect(personal.weightsName).toBe('personal:gh-reader');
    expect(sum(personal.weights)).toBeCloseTo(sum(model.weights), 0);
  });

  it('has no drivers and no consistency without votes', () => {
    const empty = readingProfile([], units, model);
    expect(empty).toMatchObject({ n: 0, consistency: null, top: [] });
  });
});
