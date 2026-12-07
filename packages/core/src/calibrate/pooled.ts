import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Viewport } from '../config.js';
import type { FeatureValues } from '../features/context.js';
import { computeFeatures, FEATURES, type FeatureSpec } from '../features/index.js';
import { buildGrid } from '../grid/grid.js';
import { l1Features, L1_KEYS } from '../highlight/features.js';
import { tokenize } from '../highlight/highlight.js';
import { exposure, type Norms, zScores } from '../score/score.js';
import { inferIndentUnit } from '../segment/indent.js';
import { type Comparison, fitWeightsTies, latestChoices } from './fit.js';
import { readRatings, sessionPaths } from './server.js';
import type { Item, Session } from './types.js';

/** L0 + pattern keys the pooled fit may move (size and data classifiers stay out, as in fit.ts). */
export const L0_KEYS = FEATURES.filter(
  (f) => f.family !== 'size' && !['literal_share', 'comma_end_share', 'vocabulary'].includes(f.key),
).map((f) => f.key);

export interface PooledObs {
  session: number;
  item: Item;
  /** Difference vector: worse − better for decisive pairs; right − left for ties. */
  d: number[];
  tie: boolean;
}

/** Features of a frozen unit recomputed with today's code: L0 + pattern, and L1 from the IDE tokens. */
export async function unitFeatures(text: string, ext: string, viewport: Viewport, withL1: boolean): Promise<FeatureValues> {
  const lines = buildGrid(text).lines;
  const f = computeFeatures(lines, lines[0]?.indent ?? 0, inferIndentUnit(lines), viewport);
  return withL1 ? { ...f, ...l1Features(await tokenize(text, ext)) } : f;
}

interface VectorSpace {
  keys: string[];
  norms: Norms;
  viewport: Viewport;
  withL1: boolean;
}

/** A unit's point in the fit's space: exposure × z on `keys`, computed once per unit and cached. */
function unitVectors(session: Session, space: VectorSpace): (id: string) => Promise<number[]> {
  const cache = new Map<string, number[]>();
  return async (id) => {
    if (!cache.has(id)) {
      const unit = session.units[id];
      const features = await unitFeatures(unit.text, unit.ext, space.viewport, space.withL1);
      const z = zScores(features, space.norms);
      const unitExposure = exposure(features.lines);
      cache.set(id, space.keys.map((key) => (z[key] ?? 0) * unitExposure));
    }
    return cache.get(id)!;
  };
}

/** Difference vector `to − from`. */
const difference = (to: number[], from: number[]) => to.map((value, i) => value - from[i]);

type CountedChoice = 'a' | 'b' | 'same';

function isCounted(choice: string | undefined): choice is CountedChoice {
  return choice === 'a' || choice === 'b' || choice === 'same';
}

/** A tie gives right − left; a decision gives worse − better. */
function observe(session: number, item: Item, choice: CountedChoice, left: number[], right: number[]): PooledObs {
  if (choice === 'same') return { session, item, d: difference(right, left), tie: true };
  const [better, worse] = choice === 'a' ? [left, right] : [right, left];
  return { session, item, d: difference(worse, better), tie: false };
}

/** Same-repo items rated a, b or same in one session dir (cross-repo pairs are left out). */
async function sessionObservations(sessionIndex: number, dir: string, space: VectorSpace): Promise<PooledObs[]> {
  const paths = sessionPaths(resolve(dir));
  const session = JSON.parse(readFileSync(paths.session, 'utf8')) as Session;
  const latest = latestChoices(readRatings(paths.ratings));
  const vectorOf = unitVectors(session, space);

  const observations: PooledObs[] = [];
  for (const item of session.items) {
    if (session.units[item.a].root !== session.units[item.b].root) continue;
    const choice = latest.get(item.id)?.choice;
    if (!isCounted(choice)) continue;

    const left = await vectorOf(item.a);
    const right = await vectorOf(item.b);
    observations.push(observe(sessionIndex, item, choice, left, right));
  }
  return observations;
}

export async function pooledObservations(
  dirs: string[],
  keys: string[],
  norms: Norms,
  viewport: Viewport,
): Promise<PooledObs[]> {
  const space: VectorSpace = { keys, norms, viewport, withL1: keys.some((key) => key.startsWith('l1_')) };
  let observations: PooledObs[] = [];
  for (const [sessionIndex, dir] of dirs.entries()) {
    observations = observations.concat(await sessionObservations(sessionIndex, dir, space));
  }
  return observations;
}

/** The prior: a weight set's weights on `keys`, normalised like score() does (Σ|w| over the set). */
export function priorFor(specs: FeatureSpec[], keys: string[]): number[] {
  const total = specs.reduce((s, f) => s + Math.abs(f.weight), 0) || 1;
  const w = new Map(specs.map((f) => [f.key, f.weight / total]));
  return keys.map((k) => w.get(k) ?? 0);
}

const dot = (a: number[], b: number[]) => a.reduce((s, v, i) => s + v * b[i], 0);

export interface LosoResult {
  lambda: number;
  /** Held-out decisive agreement per session, fitted and prior. */
  folds: { session: number; n: number; fitted: number; prior: number }[];
  fitted: number;
  prior: number;
}

/** Leave one session out: fit on the others (ties included), score the held-out session's decisive pairs. */
export function leaveOneSessionOut(obs: PooledObs[], w0: number[], lambda: number): LosoResult {
  const sessions = [...new Set(obs.map((o) => o.session))];
  const folds = sessions.map((s) => {
    const train = obs.filter((o) => o.session !== s);
    const test = obs.filter((o) => o.session === s && !o.tie);
    const cs: Comparison[] = train.filter((o) => !o.tie).map((o) => ({ item: o.item, d: o.d }));
    const w = fitWeightsTies(cs, train.filter((o) => o.tie).map((o) => o.d), w0, lambda, 2500);
    return {
      session: s,
      n: test.length,
      fitted: test.filter((o) => dot(w, o.d) > 0).length,
      prior: test.filter((o) => dot(w0, o.d) > 0).length,
    };
  });
  const n = folds.reduce((a, f) => a + f.n, 0) || 1;
  return {
    lambda,
    folds,
    fitted: folds.reduce((a, f) => a + f.fitted, 0) / n,
    prior: folds.reduce((a, f) => a + f.prior, 0) / n,
  };
}

export function fitAll(obs: PooledObs[], w0: number[], lambda: number): number[] {
  const cs: Comparison[] = obs.filter((o) => !o.tie).map((o) => ({ item: o.item, d: o.d }));
  return fitWeightsTies(cs, obs.filter((o) => o.tie).map((o) => o.d), w0, lambda);
}

export { L1_KEYS };
