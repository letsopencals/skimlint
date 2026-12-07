import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Vote } from '../src/study/types.js';
import { observations, readCorpus, readVotes, voteErrors, withWeights, priorOf } from '../src/study/votes.js';
import { consentingProfile, model, syntheticCorpus, syntheticVotes, truthWith } from './study-synthetic.js';

const units = syntheticCorpus();
const ids = [...units.keys()];
const good: Vote = { v: 1, rater: 'gh-octo', a: ids[0], b: ids[1], choice: 'a', kind: 'pair', ms: 5000, at: '2026-12-01T09:00:05Z', servedAt: '2026-12-01T09:00:00Z', seq: 0, client: 'study@0.1.0' };

describe('voteErrors', () => {
  it('accepts a well-formed vote in its own rater directory', () => {
    expect(voteErrors(good, units, 'gh-octo')).toEqual([]);
  });

  it('rejects a vote filed under another rater', () => {
    expect(voteErrors(good, units, 'gh-someone')[0]).toMatch(/does not match its directory/);
  });

  it('rejects unknown fields, unknown units and bad times', () => {
    expect(voteErrors({ ...good, extra: 1 }, units, 'gh-octo')).toContain('unknown field "extra"');
    expect(voteErrors({ ...good, a: 'nope' }, units, 'gh-octo')[0]).toMatch(/not in the corpus/);
    expect(voteErrors({ ...good, at: 'yesterday' }, units, 'gh-octo')).toContain('at must be an ISO time in UTC');
    expect(voteErrors({ ...good, kind: 'repeat' }, units, 'gh-octo')).toContain('repeatOf is required on repeats and only there');
  });

  it('rejects pairs that mix two repos', () => {
    const other = syntheticCorpus('example/other');
    const all = new Map([...units, ...other]);
    expect(voteErrors({ ...good, b: [...other.keys()][0] }, all, 'gh-octo')).toContain('a and b come from different repos');
  });
});

describe('readVotes and readCorpus', () => {
  let dir = '';
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('reads valid lines, reports bad ones with file and line, and drops repeated seqs', () => {
    dir = mkdtempSync(join(tmpdir(), 'skimlint-votes-'));
    const raterDir = join(dir, 'gh-octo');
    mkdirSync(raterDir);
    const lines = [JSON.stringify(good), '{not json', JSON.stringify({ ...good, choice: 'left' }), JSON.stringify(good)];
    writeFileSync(join(raterDir, 'batch1.jsonl'), lines.join('\n') + '\n');
    writeFileSync(join(raterDir, 'profile.json'), JSON.stringify(consentingProfile('gh-octo')));

    const data = readVotes([dir], units);
    expect(data.votes).toHaveLength(1);
    expect(data.profiles.get('gh-octo')?.consent).toBe(true);
    expect(data.errors.map((e) => e.message).join('\n')).toMatch(/batch1\.jsonl:2: not valid JSON[\s\S]*batch1\.jsonl:3: choice/);
    expect(data.errors.some((e) => /seq 0 appears more than once/.test(e.message))).toBe(true);
  });

  it('leaves out corpus units whose text does not match the hash', () => {
    dir = mkdtempSync(join(tmpdir(), 'skimlint-corpus-'));
    mkdirSync(join(dir, 'units'));
    const [first, second] = [...units.values()];
    writeFileSync(join(dir, 'units', 'example__synthetic.jsonl'), [JSON.stringify(first), JSON.stringify({ ...second, text: 'changed' })].join('\n'));
    const corpus = readCorpus(dir);
    expect([...corpus.units.keys()]).toEqual([first.id]);
    expect(corpus.errors[0]).toMatch(/hash does not match/);
  });
});

describe('observations', () => {
  it('turns decisive votes into comparisons and "same" into ties', () => {
    const votes = syntheticVotes(units, { rater: 'gh-a', truth: truthWith({}), votes: 30, seed: 4 });
    votes[0].choice = 'same';
    votes[1].choice = 'skip';
    const obs = observations(votes, units, model);
    expect(obs.decisive).toHaveLength(28);
    expect(obs.ties).toHaveLength(1);
  });
});

describe('withWeights', () => {
  it('keeps the base scale and recomputes quantiles over the units', () => {
    const doubled = priorOf(model).map((w, i) => (i === 0 ? w * 2 : w));
    const next = withWeights(model, doubled, [...units.values()], 'test');
    expect(next.version).toBe(2);
    const sum = (w: Record<string, number>) => Object.values(w).reduce((s, x) => s + Math.abs(x), 0);
    expect(sum(next.weights)).toBeCloseTo(sum(model.weights), 2);
    expect(next.weights.para_max / next.weights.para_p50).toBeCloseTo((2 * model.weights.para_max) / model.weights.para_p50, 2);
    expect(next.source.units).toBe(units.size);
    expect(next.quantiles.map((q) => q.q)).toEqual(model.quantiles.map((q) => q.q));
  });
});
