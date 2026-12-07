import { readFileSync } from 'node:fs';
import { buildGrid } from '../grid/grid.js';
import type { ScanResult, UnitResult } from '../scan/scan.js';
import type { Item, Session, UnitSnap, View } from './types.js';

/** Small seeded PRNG (mulberry32), so a session can be regenerated exactly. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Coarse visual families, only for balancing cross-language pairs. */
export function langGroup(ext: string): string {
  if (['ts', 'js', 'mjs', 'cjs'].includes(ext)) return 'script';
  if (['tsx', 'jsx', 'vue', 'svelte'].includes(ext)) return 'markup-script';
  return ext;
}

export interface SampleOptions {
  pairs: number;
  /** Extra repeated items measuring self-consistency (same view, mirrored). */
  sameViewRepeats: number;
  /** Extra repeated items in another view (squint/blur vs normal), mirrored. */
  crossViewRepeats: number;
  minLines: number;
  maxLines: number;
  /** Paths matching this are left out (tests, mocks, stories). */
  exclude: RegExp;
  seed: number;
  /** Pair only units from the same repo and language family: cross-repo pairs measure the repo, not the shape. */
  sameRepo: boolean;
}

export const DEFAULT_SAMPLE: SampleOptions = {
  pairs: 80,
  sameViewRepeats: 8,
  crossViewRepeats: 8,
  minLines: 6,
  maxLines: 250,
  exclude: /(^|\/)(tests?|__tests__|spec|specs|mocks?|__mocks__|stories|fixtures?|e2e|cypress)(\/|$)|\.(test|spec|stories|mock)\.\w+$/i,
  seed: 1,
  sameRepo: true,
};

export function snap(u: UnitResult, text: string): UnitSnap {
  return {
    id: u.id,
    root: u.root,
    path: u.path,
    ext: u.ext,
    startLine: u.startLine,
    endLine: u.endLine,
    text,
    features: u.features,
    z: u.z,
    shape: u.shape,
    exposure: u.exposure,
    badness: u.badness,
    percentile: u.percentile,
  };
}

export type Random = () => number;

/** One element of `list`, chosen by the seeded generator. */
export function randomPick<T>(random: Random, list: T[]): T {
  return list[Math.floor(random() * list.length)];
}

/** Fisher–Yates shuffle in place. */
export function shuffleInPlace<T>(random: Random, list: T[]): void {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
}

/** The left/right order of a pair, chosen at random. */
export function randomOrder<T>(random: Random, first: T, second: T): [T, T] {
  return random() < 0.5 ? [first, second] : [second, first];
}

export function groupByRoot(units: UnitResult[]): Map<string, UnitResult[]> {
  const byRoot = new Map<string, UnitResult[]>();
  for (const unit of units) {
    if (!byRoot.has(unit.root)) byRoot.set(unit.root, []);
    byRoot.get(unit.root)!.push(unit);
  }
  return byRoot;
}

/** How often each unit was paired (each may appear at most twice), and the units in first-use order. */
export class UnitUsage {
  private readonly counts = new Map<string, number>();
  readonly chosen: UnitResult[] = [];

  isFree(unit: UnitResult): boolean {
    return (this.counts.get(unit.id) ?? 0) < 2;
  }

  record(...units: UnitResult[]): void {
    for (const unit of units) {
      this.counts.set(unit.id, (this.counts.get(unit.id) ?? 0) + 1);
      if (!this.chosen.includes(unit)) this.chosen.push(unit);
    }
  }
}

/** A repeat of `item` shown mirrored: left and right swapped. */
export function mirroredRepeat(item: Item, suffix: string, repeatKind: Item['repeatKind']): Item {
  return { ...item, id: `${item.id}${suffix}`, a: item.b, b: item.a, repeatOf: item.id, repeatKind };
}

/** Frozen copies of the chosen units, each file read once. */
export function snapshotUnits(chosen: UnitResult[]): Record<string, UnitSnap> {
  const fileLines = new Map<string, string[]>();
  const units: Record<string, UnitSnap> = {};
  for (const unit of chosen) {
    if (!fileLines.has(unit.abs)) {
      const grid = buildGrid(readFileSync(unit.abs, 'utf8'));
      fileLines.set(unit.abs, grid.lines.map((line) => line.text));
    }
    const text = fileLines.get(unit.abs)!.slice(unit.startLine - 1, unit.endLine).join('\n');
    units[unit.id] = snap(unit, text);
  }
  return units;
}

function pickView(random: Random): View {
  const roll = random();
  if (roll < 0.5) return 'normal';
  if (roll < 0.8) return 'squint';
  return 'blur';
}

/** Size buckets: short (≤ 20 lines), medium (≤ 60) and long. */
function sizeBucket(lines: number): number {
  if (lines <= 20) return 0;
  if (lines <= 60) return 1;
  return 2;
}

type PairPlan = Pick<Item, 'kind' | 'gap' | 'size'>;

function planPair(random: Random, opt: SampleOptions): PairPlan {
  const kind: Item['kind'] = !opt.sameRepo && random() < 0.2 ? 'cross-lang' : 'same-lang';
  const gap: Item['gap'] = random() < 0.4 ? 'wide' : 'narrow';
  const size: Item['size'] = random() < 0.25 ? 'free' : 'matched';
  return { kind, gap, size };
}

interface BaseContext {
  random: Random;
  opt: SampleOptions;
  pool: UnitResult[];
  byRoot: Map<string, UnitResult[]>;
  roots: string[];
  usage: UnitUsage;
}

/** Whether `candidate` may pair with `first`; `strict` also enforces the plan's language, size and gap. */
function fitsPlan(ctx: BaseContext, first: UnitResult, candidate: UnitResult, plan: PairPlan, strict: boolean) {
  const sameUnit = candidate.id === first.id || candidate.abs === first.abs;
  if (sameUnit || !ctx.usage.isFree(candidate)) return false;
  if (ctx.opt.sameRepo && candidate.root !== first.root) return false;
  if (!strict) return true;

  const sameLang = langGroup(candidate.ext) === langGroup(first.ext);
  const wantsSameLang = plan.kind !== 'cross-lang';
  if (sameLang !== wantsSameLang) return false;

  const ratio = candidate.features.lines / first.features.lines;
  const sizeMismatch = ratio < 0.6 || ratio > 1.6;
  if (plan.size === 'matched' && sizeMismatch) return false;

  const percentileGap = Math.abs(candidate.percentile - first.percentile);
  if (plan.gap === 'wide' && percentileGap < 40) return false;
  if (plan.gap === 'narrow' && percentileGap > 15) return false;
  return true;
}

/** Up to 400 random tries; the first 300 are strict, the rest only avoid repeats and other repos. */
function findPartner(ctx: BaseContext, first: UnitResult, plan: PairPlan): UnitResult | undefined {
  for (let attempt = 0; attempt < 400; attempt++) {
    const candidate = randomPick(ctx.random, ctx.pool);
    if (fitsPlan(ctx, first, candidate, plan, attempt < 300)) return candidate;
  }
  return undefined;
}

/** One attempt at the next base pair: a repo, a size bucket, a first unit, then a partner for it. */
function tryBasePair(ctx: BaseContext, id: string): Item | undefined {
  const { random } = ctx;
  const bucket = [0, 1, 1, 2, 2][Math.floor(random() * 5)];
  const rootUnits = ctx.byRoot.get(randomPick(random, ctx.roots))!;
  const candidates = rootUnits.filter((unit) => sizeBucket(unit.features.lines) === bucket && ctx.usage.isFree(unit));
  if (candidates.length === 0) return undefined;

  const first = randomPick(random, candidates);
  const plan = planPair(random, ctx.opt);
  const partner = findPartner(ctx, first, plan);
  if (!partner) return undefined;

  ctx.usage.record(first, partner);
  const [left, right] = randomOrder(random, first, partner);
  return { id, a: left.id, b: right.id, view: pickView(random), ...plan };
}

function sampleBasePairs(ctx: BaseContext): Item[] {
  const items: Item[] = [];
  const maxAttempts = ctx.opt.pairs * 100; // beyond this, the corpus is too small for the constraints
  for (let attempts = 1; items.length < ctx.opt.pairs && attempts <= maxAttempts; attempts++) {
    const item = tryBasePair(ctx, `p${items.length + 1}`);
    if (item) items.push(item);
  }
  return items;
}

/** The view a cross-view repeat is shown in: squint or blur for a normal item, normal otherwise. */
function otherView(random: Random, view: View): View {
  if (view !== 'normal') return 'normal';
  return random() < 0.6 ? 'squint' : 'blur';
}

/** Mirrored repeats of random base items: some in the same view, some in another view. */
function buildRepeats(random: Random, bases: Item[], opt: SampleOptions): Item[] {
  const shuffled = [...bases].sort(() => random() - 0.5);
  const sameView = shuffled.slice(0, opt.sameViewRepeats);
  const crossView = shuffled.slice(opt.sameViewRepeats, opt.sameViewRepeats + opt.crossViewRepeats);

  const repeats = sameView.map((item) => mirroredRepeat(item, 'r', 'same-view'));
  for (const item of crossView) {
    const view = otherView(random, item.view);
    repeats.push({ ...mirroredRepeat(item, 'x', 'cross-view'), view });
  }
  return repeats;
}

/** Insert each repeat in the second half, at least 20 items after its original. */
function insertRepeats(random: Random, items: Item[], repeats: Item[]): void {
  for (const repeat of repeats) {
    const original = items.findIndex((item) => item.id === repeat.repeatOf);
    const earliest = Math.max(original + 20, Math.floor(items.length / 2));
    const spread = Math.max(1, items.length - earliest + 1);
    const at = Math.min(items.length, earliest + Math.floor(random() * spread));
    items.splice(at, 0, repeat);
  }
}

/**
 * Build a rating session from a scan: stratified by repo and size, mostly size-matched pairs (so size
 * does not decide), some size-free pairs (so exposure can be learned), ~20% cross-language, a mix of
 * wide and narrow badness gaps, plus mirrored repeats for consistency and the squint experiment.
 */
export function sampleSession(scan: ScanResult, opt: SampleOptions = DEFAULT_SAMPLE): Session {
  const random = rng(opt.seed);
  const pool = scan.units.filter((unit) => {
    const lines = unit.features.lines;
    return lines >= opt.minLines && lines <= opt.maxLines && !opt.exclude.test(unit.path);
  });
  const byRoot = groupByRoot(pool);
  const usage = new UnitUsage();
  const items = sampleBasePairs({ random, opt, pool, byRoot, roots: [...byRoot.keys()], usage });

  shuffleInPlace(random, items);
  insertRepeats(random, items, buildRepeats(random, items, opt));

  return {
    version: 1,
    createdAt: new Date().toISOString(),
    seed: opt.seed,
    roots: scan.meta.roots,
    norms: scan.norms,
    units: snapshotUnits(usage.chosen),
    items,
  };
}
