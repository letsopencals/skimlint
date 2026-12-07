import { describe, expect, it } from 'vitest';
import { accuracy, type Comparison, crossValidate, fitWeights, latestChoices, repeatAgreement } from '../src/calibrate/fit.js';
import { rng } from '../src/calibrate/sample.js';
import type { Item, Rating, Session } from '../src/calibrate/types.js';

const at = '2026-12-05T00:00:00Z';

describe('rng', () => {
  it('is deterministic per seed', () => {
    const a = rng(7);
    const b = rng(7);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
    expect(rng(8)()).not.toBe(rng(7)());
  });
});

describe('fit', () => {
  /** Synthetic rater who judges by a hidden weight vector; the fit should recover its preferences. */
  function synthetic(n: number, truth: number[], seed = 3): Comparison[] {
    const r = rng(seed);
    const out: Comparison[] = [];
    for (let i = 0; i < n; i++) {
      const xa = truth.map(() => r() * 4 - 2);
      const xb = truth.map(() => r() * 4 - 2);
      const ba = truth.reduce((s, w, k) => s + w * xa[k], 0);
      const bb = truth.reduce((s, w, k) => s + w * xb[k], 0);
      const [worse, better] = ba > bb ? [xa, xb] : [xb, xa];
      out.push({ item: { id: `p${i}` } as Item, d: worse.map((v, k) => v - better[k]) });
    }
    return out;
  }

  it('moves wrong prior weights towards the rater', () => {
    const truth = [1, 0, -0.5, 0.8];
    const prior = [0.25, 0.25, 0.25, 0.25];
    const train = synthetic(120, truth);
    const test = synthetic(200, truth, 11);
    const w = fitWeights(train, prior, 0.1);
    expect(accuracy(w, test)).toBeGreaterThan(accuracy(prior, test));
    expect(accuracy(w, test)).toBeGreaterThan(0.85);
    expect(w[2]).toBeLessThan(0); // learned that feature 3 is good, not bad
  });

  it('a strong prior keeps the weights near the hand weights', () => {
    const prior = [0.25, 0.25, 0.25, 0.25];
    const w = fitWeights(synthetic(40, [1, 0, -0.5, 0.8]), prior, 1e4);
    w.forEach((v, i) => expect(v).toBeCloseTo(prior[i], 2));
  });

  it('cross-validates', () => {
    const cv = crossValidate(synthetic(100, [1, -1]), [0.5, 0.5], 0.1);
    expect(cv).toBeGreaterThan(0.8);
  });
});

describe('ratings', () => {
  it('latest wins and undo clears', () => {
    const rs: Rating[] = [
      { item: 'p1', choice: 'a', at },
      { item: 'p1', choice: 'b', at },
      { item: 'p2', choice: 'a', at },
      { item: 'p2', choice: 'undo', at },
    ];
    const m = latestChoices(rs);
    expect(m.get('p1')?.choice).toBe('b');
    expect(m.has('p2')).toBe(false);
  });

  it('repeat agreement accounts for the mirror', () => {
    const items: Item[] = [
      { id: 'p1', a: 'u1', b: 'u2', view: 'normal', kind: 'same-lang', gap: 'wide', size: 'matched' },
      { id: 'p1r', a: 'u2', b: 'u1', view: 'normal', kind: 'same-lang', gap: 'wide', size: 'matched', repeatOf: 'p1', repeatKind: 'same-view' },
      { id: 'p2', a: 'u3', b: 'u4', view: 'normal', kind: 'same-lang', gap: 'wide', size: 'matched' },
      { id: 'p2x', a: 'u4', b: 'u3', view: 'squint', kind: 'same-lang', gap: 'wide', size: 'matched', repeatOf: 'p2', repeatKind: 'cross-view' },
    ];
    const session = { items } as Session;
    const rs: Rating[] = [
      { item: 'p1', choice: 'a', at },
      { item: 'p1r', choice: 'b', at }, // same unit chosen: consistent
      { item: 'p2', choice: 'a', at },
      { item: 'p2x', choice: 'a', at }, // other unit chosen: inconsistent
    ];
    expect(repeatAgreement(session, rs, 'same-view')).toEqual({ pairs: 1, agree: 1 });
    expect(repeatAgreement(session, rs, 'cross-view')).toEqual({ pairs: 1, agree: 0 });
  });
});
