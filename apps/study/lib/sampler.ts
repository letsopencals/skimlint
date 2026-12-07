import type { PairKind, VoteChoice, VoteView } from 'skimlint';

/** What the sampler knows about a unit. */
export interface PoolUnit {
  id: string;
  repo: string;
  lang: string;
  lines: number;
  badness: number;
}

/** One earlier answer of this voter, as far as the sampler cares. */
export interface Seen {
  a: string;
  b: string;
  choice: VoteChoice;
  kind: PairKind;
  seq: number;
  repeatOf?: number;
  view?: VoteView;
}

export interface Pair {
  a: string;
  b: string;
  kind: PairKind;
  repeatOf?: number;
  /** Absent means the code is shown as code. */
  view?: VoteView;
}

/** A rewritten copy of a pool unit, paired only with its base. */
export interface VariantRef {
  id: string;
  base: string;
  repo: string;
  lang: string;
  axis: string;
}

export const RATES = {
  /** Share of variant pairs (a function against a one-change rewrite of it), when any are left for this voter. */
  variant: 1 / 6,
  /** Share of mirrored repeats of an earlier answer. */
  repeat: 1 / 12,
  /** Share of clear check pairs (one unit from each end of its repo's score range). */
  check: 1 / 12,
  /** Among normal pairs: share with a wide score gap instead of a narrow one. */
  wide: 0.2,
  /** Among normal pairs: share shown as shapes only (squint) or blurred, to see whether the outline alone decides. */
  squint: 1 / 8,
  blur: 1 / 12,
};

/**
 * Lines of the second unit relative to the first. Every pair is size-matched: a 6-line function next to a
 * 47-line one is decided by size alone and tells nothing about how either reads.
 */
export const SIZE_RATIO = { min: 0.75, max: 1.34 };

/** A repeat needs enough history, and never repeats one of the last few answers. */
const REPEAT_MIN_HISTORY = 8;
const REPEAT_MIN_DISTANCE = 5;
/** Units of the last few pairs are kept off screen, so pairs don't feel recycled. */
const RECENT_PAIRS = 3;
/** Narrow pairs: the second unit is one of this many closest in score. */
const NARROW_POOL = 3;

export type Rng = () => number;

const pickOne = <T>(items: T[], rng: Rng): T => items[Math.floor(rng() * items.length) % items.length];

function pickWeighted<T>(items: T[], weight: (item: T) => number, rng: Rng): T {
  const total = items.reduce((sum, item) => sum + weight(item), 0);
  let roll = rng() * total;
  for (const item of items) {
    roll -= weight(item);
    if (roll < 0) return item;
  }
  return items[items.length - 1];
}

const pairKey = (a: string, b: string) => (a < b ? `${a}\n${b}` : `${b}\n${a}`);
const sizeMatched = (a: PoolUnit, b: PoolUnit) => b.lines >= a.lines * SIZE_RATIO.min && b.lines <= a.lines * SIZE_RATIO.max;

/**
 * About 1 in 6 pairs, a base function against its rewrite, if this voter has one left: each base is shown at most
 * once per voter, and axes they answered least come first, so every kind of change gets votes.
 */
function variantPair(variants: VariantRef[], history: Seen[], rng: Rng): Pair | null {
  if (!variants.length || rng() >= RATES.variant) return null;
  const seenUnits = new Set(history.flatMap((seen) => [seen.a, seen.b]));
  const left = variants.filter((variant) => !seenUnits.has(variant.base) && !seenUnits.has(variant.id));
  if (!left.length) return null;
  const perAxis = new Map<string, number>();
  const axisOf = new Map(variants.map((variant) => [variant.id, variant.axis]));
  for (const seen of history) {
    if (seen.kind !== 'variant') continue;
    const axis = axisOf.get(seen.a) ?? axisOf.get(seen.b);
    if (axis) perAxis.set(axis, (perAxis.get(axis) ?? 0) + 1);
  }
  const chosen = pickWeighted(left, (variant) => 1 / (1 + (perAxis.get(variant.axis) ?? 0)), rng);
  return rng() < 0.5 ? { a: chosen.base, b: chosen.id, kind: 'variant' } : { a: chosen.id, b: chosen.base, kind: 'variant' };
}

/** A mirrored repeat of a decisive or tied earlier answer that wasn't repeated yet, if one is due. */
function repeatFrom(history: Seen[], rng: Rng): Pair | null {
  if (history.length < REPEAT_MIN_HISTORY) return null;
  const repeated = new Set(history.filter((seen) => seen.kind === 'repeat').map((seen) => seen.repeatOf));
  const lastSeq = Math.max(...history.map((seen) => seen.seq));
  const eligible = history.filter(
    (seen) => seen.kind === 'pair' && seen.choice !== 'skip' && !repeated.has(seen.seq) && lastSeq - seen.seq >= REPEAT_MIN_DISTANCE,
  );
  if (!eligible.length) return null;
  const original = pickOne(eligible, rng);
  // A repeat is shown the same way as the original, so it measures consistency and not the view.
  return { a: original.b, b: original.a, kind: 'repeat', repeatOf: original.seq, ...(original.view ? { view: original.view } : {}) };
}

type Group = { key: string; repo: string; lang: string; units: PoolUnit[] };

/** Units grouped by repo and language, since a pair never mixes either. Groups of one can't make a pair. */
export function groupPool(pool: PoolUnit[]): Group[] {
  const groups = new Map<string, Group>();
  for (const unit of pool) {
    const key = `${unit.repo}\n${unit.lang}`;
    if (!groups.has(key)) groups.set(key, { key, repo: unit.repo, lang: unit.lang, units: [] });
    groups.get(key)!.units.push(unit);
  }
  return [...groups.values()].filter((group) => group.units.length >= 2);
}

/**
 * Spread over languages first, then repos: each is weighted by 1 / (1 + answers already given there), so thin
 * languages and repos catch up, and languages the voter never uses come up as often as any other.
 */
function chooseGroup(groups: Group[], history: Seen[], byId: Map<string, PoolUnit>, rng: Rng): Group {
  const perLang = new Map<string, number>();
  const perRepo = new Map<string, number>();
  for (const seen of history) {
    const unit = byId.get(seen.a);
    if (!unit) continue;
    perLang.set(unit.lang, (perLang.get(unit.lang) ?? 0) + 1);
    perRepo.set(unit.repo, (perRepo.get(unit.repo) ?? 0) + 1);
  }
  const langs = [...new Set(groups.map((group) => group.lang))];
  const lang = pickWeighted(langs, (code) => 1 / (1 + (perLang.get(code) ?? 0)), rng);
  const inLang = groups.filter((group) => group.lang === lang);
  return pickWeighted(inLang, (group) => 1 / (1 + (perRepo.get(group.repo) ?? 0)), rng);
}

/**
 * Both ends of the group's score range: a unit from the best quarter against a same-size one from the worst.
 * The good unit is drawn among those that have such a partner, so a check pair is never decided by size.
 */
function checkPair(units: PoolUnit[], rng: Rng): [PoolUnit, PoolUnit] {
  const sorted = [...units].sort((left, right) => left.badness - right.badness);
  const quarter = Math.max(1, Math.floor(sorted.length / 4));
  const best = sorted.slice(0, quarter);
  const worst = sorted.slice(-quarter);
  const partners = (good: PoolUnit) => worst.filter((unit) => unit !== good && sizeMatched(good, unit));
  const withPartner = best.filter((good) => partners(good).length);
  if (withPartner.length) {
    const good = pickOne(withPartner, rng);
    return [good, pickOne(partners(good), rng)];
  }
  const good = pickOne(best, rng);
  return [good, pickOne(worst.filter((unit) => unit !== good), rng)];
}

/**
 * The pair's second unit, close in score (narrow) or far (wide). Tiers go from best to last resort: a matching
 * size matters more than a partner the voter hasn't seen with this unit yet.
 */
function partnerFor(first: PoolUnit, tiers: PoolUnit[][], rng: Rng, wide: boolean): PoolUnit | null {
  const sized = tiers.map((tier) => tier.filter((unit) => sizeMatched(first, unit)));
  const pool = [...sized, ...tiers].find((tier) => tier.length);
  if (!pool) return null;
  const byGap = [...pool].sort((left, right) => Math.abs(left.badness - first.badness) - Math.abs(right.badness - first.badness));
  if (wide) return pickOne(byGap.slice(Math.floor(byGap.length / 2)), rng);
  return pickOne(byGap.slice(0, NARROW_POOL), rng);
}

/**
 * The next pair for a voter. Always size-matched, mostly narrow-gap pairs within one repo and language; about 1 in 12
 * is a mirrored repeat of an earlier answer and about 1 in 12 a clear check pair. Constraints relax rather than
 * fail, so any pool with one group of two units always yields a pair.
 */
export function choosePair(pool: PoolUnit[], allHistory: Seen[], rng: Rng = Math.random, variants: VariantRef[] = []): Pair {
  const variant = variantPair(variants, allHistory, rng);
  if (variant) return variant;
  const byId = new Map(pool.map((unit) => [unit.id, unit]));
  // Answers about units no longer in the pool (an older corpus) can't be repeated or counted.
  const history = allHistory.filter((seen) => byId.has(seen.a) && byId.has(seen.b));
  const roll = rng();
  if (roll < RATES.repeat) {
    const repeat = repeatFrom(history, rng);
    if (repeat) return repeat;
  }

  const groups = groupPool(pool);
  if (!groups.length) throw new Error('the corpus has no repo with two units in one language');
  const group = chooseGroup(groups, history, byId, rng);

  const ordered = [...history].sort((left, right) => left.seq - right.seq);
  const recent = new Set(ordered.slice(-RECENT_PAIRS).flatMap((seen) => [seen.a, seen.b]));
  const shown = new Set(history.map((seen) => pairKey(seen.a, seen.b)));

  let first: PoolUnit;
  let second: PoolUnit;
  let kind: PairKind = 'pair';
  if (roll >= RATES.repeat && roll < RATES.repeat + RATES.check) {
    [first, second] = checkPair(group.units, rng);
    kind = 'check';
  } else {
    const fresh = group.units.filter((unit) => !recent.has(unit.id));
    first = pickOne(fresh.length >= 2 ? fresh : group.units, rng);
    const others = group.units.filter((unit) => unit !== first);
    const unseen = others.filter((unit) => !shown.has(pairKey(first.id, unit.id)));
    const unseenFresh = unseen.filter((unit) => !recent.has(unit.id));
    const wide = rng() < RATES.wide;
    second = partnerFor(first, [unseenFresh, unseen, others], rng, wide) ?? others[0];
  }

  const pair: Pair = rng() < 0.5 ? { a: first.id, b: second.id, kind } : { a: second.id, b: first.id, kind };
  if (kind === 'pair') {
    const look = rng();
    if (look < RATES.squint) pair.view = 'squint';
    else if (look < RATES.squint + RATES.blur) pair.view = 'blur';
  }
  return pair;
}
