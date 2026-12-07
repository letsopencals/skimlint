import type { FeatureSpec } from '../features/index.js';
import type { ScanResult, UnitResult } from '../scan/scan.js';
import { score } from '../score/score.js';
import {
  DEFAULT_SAMPLE,
  groupByRoot,
  langGroup,
  mirroredRepeat,
  type Random,
  randomOrder,
  randomPick,
  rng,
  shuffleInPlace,
  snapshotUnits,
  UnitUsage,
} from './sample.js';
import type { Item, Session, View } from './types.js';

export interface CompareOptions {
  pairs: number;
  /** Share of pairs where the two weight sets disagree on the order; the rest are narrow pairs. */
  disagreeShare: number;
  /** Only units at or above this percentile (of weight set A) enter the pool: where ranking matters. */
  minPercentile: number;
  repeats: number;
  squintShare: number;
  minLines: number;
  maxLines: number;
  exclude: RegExp;
  seed: number;
  /** Pair only units from the same repo and language family: cross-repo pairs measure the repo, not the shape. */
  sameRepo: boolean;
}

export const DEFAULT_COMPARE: CompareOptions = {
  pairs: 50,
  disagreeShare: 0.6,
  minPercentile: 70,
  repeats: 6,
  squintShare: 0.2,
  minLines: 6,
  maxLines: 300,
  exclude: DEFAULT_SAMPLE.exclude,
  seed: 2,
  sameRepo: true,
};

type Purpose = Item['purpose'];

interface CompareContext {
  random: Random;
  opt: CompareOptions;
  pool: UnitResult[];
  /** Units by repo: the repo is picked first, evenly, so the biggest repo does not fill the session. */
  byRoot: Map<string, UnitResult[]>;
  roots: string[];
  usage: UnitUsage;
  /** Badness of each pool unit under weight set B. */
  badnessB: Map<string, number>;
  /** Median |badness| under A and under B, so the two differences are comparable. */
  scaleA: number;
  scaleB: number;
}

/** Median of the absolute values, or 1 when that is 0. */
function medianMagnitude(values: number[]): number {
  const sorted = [...values].map(Math.abs).sort((x, y) => x - y);
  return sorted[Math.floor(sorted.length / 2)] || 1;
}

/** Both weight sets see a clear difference, and they order the pair the opposite way. */
function setsDisagree(ctx: CompareContext, first: UnitResult, candidate: UnitResult): boolean {
  const diffA = (candidate.badness - first.badness) / ctx.scaleA;
  const diffB = (ctx.badnessB.get(candidate.id)! - ctx.badnessB.get(first.id)!) / ctx.scaleB;
  const bothClear = Math.abs(diffA) > 0.15 && Math.abs(diffB) > 0.15;
  return Math.sign(diffA) !== Math.sign(diffB) && bothClear;
}

function fitsPurpose(ctx: CompareContext, first: UnitResult, candidate: UnitResult, purpose: Purpose): boolean {
  const sameUnit = candidate.id === first.id || candidate.abs === first.abs;
  if (sameUnit || !ctx.usage.isFree(candidate)) return false;

  const sameFamily = candidate.root === first.root && langGroup(candidate.ext) === langGroup(first.ext);
  if (ctx.opt.sameRepo && !sameFamily) return false;

  const ratio = candidate.features.lines / first.features.lines;
  if (ratio < 0.5 || ratio > 2) return false;

  if (purpose === 'narrow') return Math.abs(candidate.percentile - first.percentile) <= 8;
  return setsDisagree(ctx, first, candidate);
}

function findPartner(ctx: CompareContext, first: UnitResult, rootPool: UnitResult[], purpose: Purpose) {
  const searchPool = ctx.opt.sameRepo ? rootPool : ctx.pool;
  for (let attempt = 0; attempt < 300; attempt++) {
    const candidate = randomPick(ctx.random, searchPool);
    if (fitsPurpose(ctx, first, candidate, purpose)) return candidate;
  }
  return undefined;
}

/** One attempt at the next pair: a repo, a free first unit, then a partner that serves the purpose. */
function tryComparePair(ctx: CompareContext, id: string, purpose: Purpose): Item | undefined {
  const { random } = ctx;
  const rootPool = ctx.byRoot.get(randomPick(random, ctx.roots))!;
  const first = randomPick(random, rootPool);
  if (!ctx.usage.isFree(first)) return undefined;

  const partner = findPartner(ctx, first, rootPool, purpose);
  if (!partner) return undefined;

  ctx.usage.record(first, partner);
  const [left, right] = randomOrder(random, first, partner);
  const view: View = random() < ctx.opt.squintShare ? 'squint' : 'normal';
  const sameLang = langGroup(first.ext) === langGroup(partner.ext);
  return {
    id,
    a: left.id,
    b: right.id,
    view,
    kind: sameLang ? 'same-lang' : 'cross-lang',
    gap: 'narrow',
    size: 'matched',
    purpose,
  };
}

/** Disagreement pairs first, then narrow pairs, until the session is full or the attempts run out. */
function sampleComparePairs(ctx: CompareContext): Item[] {
  const { pairs } = ctx.opt;
  const disagreeCount = Math.round(pairs * ctx.opt.disagreeShare);
  const items: Item[] = [];
  for (let attempt = 0; items.length < pairs && attempt < pairs * 200; attempt++) {
    const purpose: Purpose = items.length < disagreeCount ? 'disagree' : 'narrow';
    const item = tryComparePair(ctx, `q${items.length + 1}`, purpose);
    if (item) items.push(item);
  }
  return items;
}

/** Mirrored same-view repeats of random items, each placed late and at least 15 items after its original. */
function insertRepeats(random: Random, items: Item[], count: number): void {
  const originals = [...items].sort(() => random() - 0.5).slice(0, count);
  for (const item of originals) {
    const original = items.findIndex((other) => other.id === item.id);
    const earliest = Math.max(original + 15, Math.floor(items.length * 0.6));
    const at = Math.min(items.length, earliest + Math.floor(random() * 5));
    items.splice(at, 0, mirroredRepeat(item, 'r', 'same-view'));
  }
}

function compareContext(scan: ScanResult, specsB: FeatureSpec[], opt: CompareOptions): CompareContext {
  const pool = scan.units.filter((unit) => {
    const lines = unit.features.lines;
    const inRange = lines >= opt.minLines && lines <= opt.maxLines;
    return unit.percentile >= opt.minPercentile && inRange && !opt.exclude.test(unit.path);
  });
  const badnessB = new Map(pool.map((unit) => [unit.id, score(unit.z, specsB, unit.features.lines).badness]));
  const byRoot = groupByRoot(pool);

  return {
    random: rng(opt.seed),
    opt,
    pool,
    byRoot,
    roots: [...byRoot.keys()],
    usage: new UnitUsage(),
    badnessB,
    scaleA: medianMagnitude(pool.map((unit) => unit.badness)),
    scaleB: medianMagnitude([...badnessB.values()]),
  };
}

/**
 * A session that tests weight set B against A (the scan's own weights) on fresh pairs: mostly pairs the two
 * order differently (so each rating decides between them), plus narrow pairs among the worst units.
 */
export function sampleCompare(
  scan: ScanResult,
  specsB: FeatureSpec[],
  opt: CompareOptions = DEFAULT_COMPARE,
): Session {
  const ctx = compareContext(scan, specsB, opt);
  const items = sampleComparePairs(ctx);
  shuffleInPlace(ctx.random, items);
  insertRepeats(ctx.random, items, opt.repeats);

  return {
    version: 1,
    createdAt: new Date().toISOString(),
    seed: opt.seed,
    roots: scan.meta.roots,
    norms: scan.norms,
    units: snapshotUnits(ctx.usage.chosen),
    items,
  };
}
