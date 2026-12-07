import { describe, expect, it } from 'vitest';
import { fitWeights, fitWeightsTies, type Comparison } from '../src/calibrate/fit.js';
import type { Item } from '../src/calibrate/types.js';
import { parseViewport } from '../src/config.js';
import { computeFeatures } from '../src/features/index.js';
import { pattern, signature } from '../src/features/pattern.js';
import { specsFor } from '../src/features/weights.js';
import { buildGrid } from '../src/grid/grid.js';

const ctx = (src: string) => ({ lines: buildGrid(src).lines, baseIndent: 0, indentUnit: 4, viewport: { cols: 110, rows: 45 } });

describe('pattern', () => {
  it('signature keeps symbols and drops names', () => {
    expect(signature(buildGrid("$row['email'] = $item->email; // x").lines[0])).toBe('w[q]=w->w;');
  });

  it('column assignments are one pattern', () => {
    const src = ["$row['a'] = $x->a;", "$row['b'] = $x->b;", '', "$row['c'] = $x->c;", "$row['d'] = $x->d;"].join('\n');
    const f = pattern(ctx(src));
    expect(f.repeat_share).toBe(1);
    expect(f.prefix_share).toBe(1);
    expect(f.shape_entropy).toBe(0);
  });

  it('random code has no pattern and high entropy', () => {
    const src = ['if (a && b) {', '    foo(bar[1]);', '}', 'return x ? y : z;'].join('\n');
    const f = pattern(ctx(src));
    expect(f.repeat_share).toBe(0);
    expect(f.shape_entropy).toBe(1);
  });
});

describe('viewport', () => {
  it('parses and drives long lines and overflow', () => {
    expect(parseViewport('110x45')).toEqual({ cols: 110, rows: 45 });
    const lines = buildGrid([...Array(90)].map(() => 'x'.repeat(105)).join('\n')).lines;
    const narrow = computeFeatures(lines, 0, 4, { cols: 100, rows: 45 });
    const wide = computeFeatures(lines, 0, 4, { cols: 110, rows: 45 });
    expect(narrow.long_share).toBe(1);
    expect(wide.long_share).toBe(0);
    expect(wide.overflow_rows).toBe(1);
  });

  it('weight sets override only named features', () => {
    const v2 = specsFor('v2');
    expect(v2.find((f) => f.key === 'repeat_share')!.weight).toBe(-1);
    expect(v2.find((f) => f.key === 'len_p95')!.weight).toBe(1);
    expect(() => specsFor('nope')).toThrow();
  });
});

describe('ties', () => {
  it('ties shrink the weight on a feature that does not separate the pairs', () => {
    const cs: Comparison[] = [...Array(30)].map((_, i) => ({ item: { id: `p${i}` } as Item, d: [1, 0] }));
    const tieDiffs = [...Array(30)].map(() => [0, 2]); // feature 2 differs a lot, but rated "same"
    const prior = [0.5, 0.5];
    const plain = fitWeights(cs, prior, 0.1);
    const tied = fitWeightsTies(cs, tieDiffs, prior, 0.1);
    expect(Math.abs(tied[1])).toBeLessThan(Math.abs(plain[1]));
  });
});
