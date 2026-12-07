import { describe, expect, it } from 'vitest';
import { computeFeatures } from '../src/features/index.js';
import { leadingOperator } from '../src/features/waterfall.js';
import { buildGrid } from '../src/grid/grid.js';
import { fitNorms, percentiles, score, zScores } from '../src/score/score.js';
import { FEATURES } from '../src/features/index.js';

const feats = (src: string, unit = 2) => computeFeatures(buildGrid(src).lines, 0, unit);

describe('rhythm', () => {
  it('measures paragraphs and the monolith', () => {
    const f = feats(['a', 'b', 'c', '', 'd', '', 'e', 'f'].join('\n'));
    expect(f.para_max).toBe(3);
    expect(f.para_p50).toBe(2);
    expect(f.monolith_share).toBeCloseTo(3 / 6);
    expect(f.blank_ratio).toBeCloseTo(2 / 8);
  });

  it('flags confetti (overblanking)', () => {
    expect(feats(['a', '', 'b', '', 'c', '', 'd'].join('\n')).overblank).toBe(1);
    expect(feats(['a', 'b', '', 'c', 'd'].join('\n')).overblank).toBe(0);
  });
});

describe('staircase', () => {
  it('measures depth relative to the header in indent steps', () => {
    const f = feats(['f() {', '  a', '    b', '      c', '        d', '}'].join('\n'));
    expect(f.depth_max).toBe(4);
    expect(f.deep_share).toBeCloseTo(1 / 6);
    expect(f.jaggedness).toBeCloseTo(8 / 6);
  });
});

describe('density', () => {
  it('measures nesting on one line and symbol ratio', () => {
    const f = feats('x = f(g(h(1)));');
    expect(f.inline_nesting_max).toBe(3);
    expect(f.symbol_ratio).toBeGreaterThan(0.5);
  });
});

describe('waterfall', () => {
  it('classifies leading operators', () => {
    expect(leadingOperator('? a')).toBe('cascade');
    expect(leadingOperator(': b')).toBe('cascade');
    expect(leadingOperator('&& c')).toBe('cascade');
    expect(leadingOperator('->where()')).toBe('chain');
    expect(leadingOperator('.map(x)')).toBe('chain');
    expect(leadingOperator('...rest,')).toBeNull();
    expect(leadingOperator('<div>')).toBeNull();
    expect(leadingOperator('- item')).toBeNull();
  });

  it('finds the ternary ladder and the chain', () => {
    const ladder = feats(['v =', '  a', '    ? b', '    : c', '      ? d', '      : e;'].join('\n'));
    expect(ladder.cascade_run_max).toBe(4);
    const chain = feats(['q', '  ->where(1)', '  ->orderBy(2)', '  ->get();'].join('\n'));
    expect(chain.chain_run_max).toBe(3);
    expect(chain.cascade_run_max).toBe(0);
  });

  it('counts inline ternaries but not optional chaining', () => {
    expect(feats('x = a ? b : c ? d : e;').inline_ternary_max).toBe(2);
    expect(feats('x = a?.b ?? c;').inline_ternary_max).toBe(0);
  });
});

describe('words and alignment', () => {
  it('counts short names, ignoring idioms, strings and comments', () => {
    const f = feats('const el = cb(e, id); // a b c\nlog("x y")');
    // words: const el cb e id log → el, cb, e are short; id is idiomatic
    expect(f.short_word_share).toBeCloseTo(3 / 6);
    expect(f.comment_share).toBeGreaterThan(0);
  });

  it('detects padded alignment', () => {
    expect(feats(['a     = 1;', 'bbbb  = 2;'].join('\n')).align_share).toBe(1);
    expect(feats(['a = 1;', 'bbbb = 2;'].join('\n')).align_share).toBe(0);
  });
});

describe('scoring', () => {
  it('ranks the denser, deeper unit as worse', () => {
    const calm = feats(['f() {', '  a = 1;', '', '  return a;', '}'].join('\n'));
    const wall = feats(
      ['f() {', ...Array.from({ length: 30 }, (_, i) => '  '.repeat(1 + (i % 5)) + 'x = y(z(w(q))) ? a : b ? c : d;'), '}'].join('\n'),
    );
    const mid = feats(['f() {', '  a = 1;', '  b = 2;', '  if (a) {', '    c();', '  }', '}'].join('\n'));
    const rows = [calm, wall, mid];
    const norms = fitNorms(rows, FEATURES);
    const bad = rows.map((r) => score(zScores(r, norms), FEATURES, r.lines).badness);
    expect(bad[1]).toBeGreaterThan(bad[2]);
    expect(bad[1]).toBeGreaterThan(bad[0]);
    expect(percentiles(bad)[1]).toBe(100);
  });
});
