import { describe, expect, it } from 'vitest';
import { choosePair, RATES, SIZE_RATIO, type PoolUnit, type Seen } from '../lib/sampler';

/** A deterministic generator, so a failing run can be replayed. */
function seeded(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

function makePool(): PoolUnit[] {
  const pool: PoolUnit[] = [];
  const repos = [
    { repo: 'acme/api', lang: 'ts' },
    { repo: 'acme/web', lang: 'tsx' },
    { repo: 'snake/lib', lang: 'py' },
    { repo: 'gopher/cli', lang: 'go' },
  ];
  for (const { repo, lang } of repos) {
    for (let i = 0; i < 60; i++) {
      pool.push({ id: `${repo}:${i}`, repo, lang, lines: 8 + ((i * 7) % 40), badness: (i % 12) / 4 - 0.5 });
    }
  }
  return pool;
}

/** Runs a voter through `count` answers, always picking the left unit. */
function simulate(count: number, seed = 1) {
  const pool = makePool();
  const byId = new Map(pool.map((unit) => [unit.id, unit]));
  const rng = seeded(seed);
  const history: Seen[] = [];
  for (let seq = 0; seq < count; seq++) {
    const pair = choosePair(pool, history, rng);
    history.push({ ...pair, choice: 'a', seq });
  }
  return { history, byId };
}

describe('choosePair', () => {
  it('pairs units only within one repo and one language', () => {
    const { history, byId } = simulate(600);
    for (const seen of history) {
      const a = byId.get(seen.a)!;
      const b = byId.get(seen.b)!;
      expect(a.repo).toBe(b.repo);
      expect(a.lang).toBe(b.lang);
      expect(seen.a).not.toBe(seen.b);
    }
  });

  it('size-matches normal pairs', () => {
    const { history, byId } = simulate(600);
    const normal = history.filter((seen) => seen.kind === 'pair');
    const matched = normal.filter((seen) => {
      const ratio = byId.get(seen.b)!.lines / byId.get(seen.a)!.lines;
      return ratio >= SIZE_RATIO.min - 1e-9 && ratio <= SIZE_RATIO.max + 1e-9;
    });
    expect(matched.length / normal.length).toBeGreaterThan(0.95);
  });

  it('keeps most normal pairs close in score and some far apart', () => {
    // Short enough that the small test pool doesn't run out of unseen close partners.
    const { history, byId } = simulate(150);
    const gaps = history
      .filter((seen) => seen.kind === 'pair')
      .map((seen) => Math.abs(byId.get(seen.a)!.badness - byId.get(seen.b)!.badness));
    const narrow = gaps.filter((gap) => gap <= 0.5).length / gaps.length;
    const wide = gaps.filter((gap) => gap >= 1).length / gaps.length;
    expect(narrow).toBeGreaterThan(0.55);
    expect(wide).toBeGreaterThan(0.05);
  });

  it('makes about 1 in 12 a repeat and about 1 in 12 a check pair', () => {
    const { history } = simulate(1200, 7);
    const share = (kind: string) => history.filter((seen) => seen.kind === kind).length / history.length;
    expect(share('repeat')).toBeGreaterThan(RATES.repeat * 0.5);
    expect(share('repeat')).toBeLessThan(RATES.repeat * 1.6);
    expect(share('check')).toBeGreaterThan(RATES.check * 0.5);
    expect(share('check')).toBeLessThan(RATES.check * 1.6);
  });

  it('shows a repeat mirrored, pointing at an earlier, not-recent normal pair, once', () => {
    const { history } = simulate(1200, 3);
    const bySeq = new Map(history.map((seen) => [seen.seq, seen]));
    const repeats = history.filter((seen) => seen.kind === 'repeat');
    expect(repeats.length).toBeGreaterThan(0);
    const repeatedSeqs = repeats.map((seen) => seen.repeatOf);
    expect(new Set(repeatedSeqs).size).toBe(repeatedSeqs.length);
    for (const repeat of repeats) {
      const original = bySeq.get(repeat.repeatOf!)!;
      expect(original.kind).toBe('pair');
      expect(repeat.a).toBe(original.b);
      expect(repeat.b).toBe(original.a);
      expect(repeat.seq - original.seq).toBeGreaterThanOrEqual(5);
    }
  });

  it('shows some normal pairs as shapes or blurred, and repeats them the same way', () => {
    const { history } = simulate(1200, 11);
    const normal = history.filter((seen) => seen.kind === 'pair');
    const share = (view: string) => normal.filter((seen) => seen.view === view).length / normal.length;
    expect(share('squint')).toBeGreaterThan(RATES.squint * 0.5);
    expect(share('blur')).toBeGreaterThan(RATES.blur * 0.5);
    expect(history.filter((seen) => seen.kind === 'check' && seen.view).length).toBe(0);
    const bySeq = new Map(history.map((seen) => [seen.seq, seen]));
    for (const repeat of history.filter((seen) => seen.kind === 'repeat')) {
      expect(repeat.view).toBe(bySeq.get(repeat.repeatOf!)!.view);
    }
  });

  it('builds check pairs from opposite ends of the repo score range', () => {
    const { history, byId } = simulate(1200, 5);
    const checks = history.filter((seen) => seen.kind === 'check');
    for (const check of checks) {
      const gap = Math.abs(byId.get(check.a)!.badness - byId.get(check.b)!.badness);
      expect(gap).toBeGreaterThanOrEqual(1.5);
    }
  });

  it('spreads answers over every language and repo', () => {
    const { history, byId } = simulate(400, 11);
    const perLang = new Map<string, number>();
    for (const seen of history) {
      const lang = byId.get(seen.a)!.lang;
      perLang.set(lang, (perLang.get(lang) ?? 0) + 1);
    }
    expect(perLang.size).toBe(4);
    for (const count of perLang.values()) expect(count).toBeGreaterThan(400 / 4 / 2);
  });

  it('never repeats a pair before the group runs out of fresh partners', () => {
    const { history } = simulate(40, 2);
    const keys = history.filter((seen) => seen.kind === 'pair').map((seen) => [seen.a, seen.b].sort().join('|'));
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('still returns a pair from a pool of just two units, for any number of answers', () => {
    const pool: PoolUnit[] = [
      { id: 'x', repo: 'r', lang: 'go', lines: 5, badness: 0 },
      { id: 'y', repo: 'r', lang: 'go', lines: 50, badness: 3 },
      { id: 'lonely', repo: 'other', lang: 'go', lines: 10, badness: 1 },
    ];
    const rng = seeded(9);
    const history: Seen[] = [];
    for (let seq = 0; seq < 100; seq++) {
      const pair = choosePair(pool, history, rng);
      expect([pair.a, pair.b].sort()).toEqual(['x', 'y']);
      history.push({ ...pair, choice: 'b', seq });
    }
  });

  it('ignores earlier answers about units that left the pool', () => {
    const pool = makePool();
    const ids = new Set(pool.map((unit) => unit.id));
    const stale: Seen[] = Array.from({ length: 20 }, (_, seq) => ({ a: `gone:${seq}`, b: `gone:${seq + 1}`, choice: 'a', kind: 'pair', seq }));
    const rng = seeded(4);
    for (let i = 0; i < 200; i++) {
      const pair = choosePair(pool, stale, rng);
      expect(ids.has(pair.a) && ids.has(pair.b)).toBe(true);
      expect(pair.kind).not.toBe('repeat');
    }
  });

  it('refuses a pool where no repo has two units', () => {
    expect(() => choosePair([{ id: 'x', repo: 'r', lang: 'go', lines: 5, badness: 0 }], [])).toThrow();
  });
});

describe('variant pairs', () => {
  const pool = (() => {
    const units: PoolUnit[] = [];
    for (let i = 0; i < 40; i++) units.push({ id: `r/x:${i}`, repo: 'r/x', lang: 'ts', lines: 12 + (i % 10), badness: (i % 8) / 4 });
    return units;
  })();
  const variants = [0, 1, 2, 3, 4].map((i) => ({ id: `r/x:base${i}~axis${i % 2}`, base: `r/x:base${i}`, repo: 'r/x', lang: 'ts', axis: `axis${i % 2}` }));

  it('shows each base once, against its own rewrite, and only as a variant pair', () => {
    const rng = (() => {
      let state = 42;
      return () => ((state = (state * 1664525 + 1013904223) >>> 0) / 2 ** 32);
    })();
    const history: Seen[] = [];
    for (let seq = 0; seq < 400; seq++) history.push({ ...choosePair(pool, history, rng, variants), choice: 'a', seq });
    const variantPairs = history.filter((seen) => seen.kind === 'variant');
    expect(variantPairs).toHaveLength(variants.length);
    for (const pair of variantPairs) {
      const variant = variants.find((v) => v.id === pair.a || v.id === pair.b)!;
      expect([pair.a, pair.b].sort()).toEqual([variant.base, variant.id].sort());
    }
    expect(history.filter((seen) => seen.kind !== 'variant' && variants.some((v) => [seen.a, seen.b].includes(v.base)))).toHaveLength(0);
  });
});
