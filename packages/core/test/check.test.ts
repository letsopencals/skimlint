import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { type Baseline, check, scoreFile, toBaselineEntry } from '../src/check/check.js';
import { DEFAULT_MODEL, loadModel, percentileOf } from '../src/model/model.js';

const model = loadModel(DEFAULT_MODEL);

const clean = ['export function total(items: Item[]): number {', '  let sum = 0;', '', '  for (const it of items) {', '    sum += it.price;', '  }', '', '  return sum;', '}'].join('\n');

/** A deep, dense, ternary-laden wall: the kind of unit the ratchet must stop. */
const ugly = [
  'export function total(items: Item[], m: M, x: X): number {',
  ...Array.from({ length: 70 }, (_, i) =>
    '  '.repeat(1 + (i % 6)) +
    `if (a${i} && b${i} || c${i}) { r = q ? w(e(t(y(u)))) : z ? v : n ? m(o[p], k[l]) : j; s.x.y.z(a, b, c, d, e, f, g, h, i, k, l) }`,
  ),
  '  return r;',
  '}',
].join('\n');

describe('check (ratchet)', () => {
  const root = mkdtempSync(join(tmpdir(), 'skimlint-check-'));
  const file = join(root, 'a.ts');

  it('flags a file that got worse than its baseline', () => {
    writeFileSync(file, clean);
    const f = scoreFile(file, 'a.ts', model)!;
    const baseline: Baseline = { version: 1, createdAt: '', weightsName: model.weightsName, files: { 'a.ts': toBaselineEntry(f) } };
    expect(check(root, [file], model, baseline, 0.05).failed).toBe(false);

    writeFileSync(file, ugly);
    const r = check(root, [file], model, baseline, 0.05);
    expect(r.failed).toBe(true);
    expect(r.findings.some((x) => x.kind === 'regression' && x.path === 'a.ts')).toBe(true);
  });

  it('flags a new file with a unit above the warning threshold', () => {
    const fresh = join(root, 'b.ts');
    writeFileSync(fresh, ugly);
    const r = check(root, [fresh], model, { version: 1, createdAt: '', weightsName: 'v2', files: {} }, 0.05);
    expect(r.findings.some((x) => x.kind === 'new-file' && x.level === 'error')).toBe(true);
  });

  it('reports improvements so the ratchet can lower the baseline', () => {
    writeFileSync(file, ugly);
    const before = scoreFile(file, 'a.ts', model)!;
    const baseline: Baseline = { version: 1, createdAt: '', weightsName: 'v2', files: { 'a.ts': toBaselineEntry(before) } };
    writeFileSync(file, clean);
    const r = check(root, [file], model, baseline, 0.05);
    expect(r.failed).toBe(false);
    expect(r.improved.map((f) => f.path)).toEqual(['a.ts']);
  });

  it('maps badness to corpus percentiles monotonically', () => {
    const ps = [0, 0.5, 1, 2, 4, 8].map((b) => percentileOf(model, b));
    for (let i = 1; i < ps.length; i++) expect(ps[i]).toBeGreaterThanOrEqual(ps[i - 1]);
    expect(percentileOf(model, model.thresholds.warning)).toBeCloseTo(99, 0);
  });
});
