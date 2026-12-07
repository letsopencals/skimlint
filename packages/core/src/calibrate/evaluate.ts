import type { Viewport } from '../config.js';
import type { FeatureSpec } from '../features/index.js';
import { computeFeatures } from '../features/index.js';
import { buildGrid } from '../grid/grid.js';
import { type Norms, score, zScores } from '../score/score.js';
import { inferIndentUnit } from '../segment/indent.js';
import { latestChoices } from './fit.js';
import type { Item, Rating, Session } from './types.js';

export interface EvalRow {
  name: string;
  decisive: number;
  agree: number;
  byPurpose: Record<string, { n: number; agree: number }>;
  byView: Record<string, { n: number; agree: number }>;
  /** Median |Δbadness| on tie pairs divided by that on decisive pairs: lower = ties look closer, as rated. */
  tieRatio: number;
}

type Tally = EvalRow['byView'];

interface EvalContext {
  session: Session;
  latest: Map<string, Rating>;
  /** Each unit's features, recomputed with today's code. */
  features: Map<string, Record<string, number>>;
  norms: Norms;
  sameRepoOnly: boolean;
}

function recomputeFeatures(session: Session, viewport: Viewport): Map<string, Record<string, number>> {
  const features = new Map<string, Record<string, number>>();
  for (const [id, unit] of Object.entries(session.units)) {
    const lines = buildGrid(unit.text).lines;
    features.set(id, computeFeatures(lines, lines[0]?.indent ?? 0, inferIndentUnit(lines), viewport));
  }
  return features;
}

function count(tally: Tally, key: string, hit: boolean): void {
  const group = (tally[key] ??= { n: 0, agree: 0 });
  group.n++;
  if (hit) group.agree++;
}

/** The middle element (upper middle for an even count), or 0 for none. */
function median(values: number[]): number {
  if (!values.length) return 0;
  return [...values].sort((x, y) => x - y)[values.length >> 1];
}

function evaluateSet(ctx: EvalContext, name: string, specs: FeatureSpec[]): EvalRow {
  const badness = new Map<string, number>();
  for (const [id, values] of ctx.features) {
    badness.set(id, score(zScores(values, ctx.norms), specs, values.lines).badness);
  }

  const row: EvalRow = { name, decisive: 0, agree: 0, byPurpose: {}, byView: {}, tieRatio: 0 };
  const decisiveGaps: number[] = [];
  const tieGaps: number[] = [];
  for (const item of ctx.session.items as Item[]) {
    const crossRepo = ctx.session.units[item.a].root !== ctx.session.units[item.b].root;
    if (ctx.sameRepoOnly && crossRepo) continue;

    const choice = ctx.latest.get(item.id)?.choice;
    const delta = badness.get(item.b)! - badness.get(item.a)!; // > 0: model says left reads better
    if (choice === 'same') tieGaps.push(Math.abs(delta));
    if (choice !== 'a' && choice !== 'b') continue;

    decisiveGaps.push(Math.abs(delta));
    const modelPrefersLeft = delta > 0;
    const modelPrefersRight = delta < 0;
    const hit = choice === 'a' ? modelPrefersLeft : modelPrefersRight;
    row.decisive++;
    if (hit) row.agree++;
    count(row.byPurpose, item.purpose ?? 'base', hit);
    count(row.byView, item.view, hit);
  }

  const decisiveMedian = median(decisiveGaps);
  row.tieRatio = decisiveMedian ? median(tieGaps) / decisiveMedian : 0;
  return row;
}

/**
 * Score a session's units again with the current feature code (so old sessions gain new features), then
 * check how often each weight set orders the decisive pairs the way the rater did.
 */
export function evaluate(
  session: Session,
  ratings: Rating[],
  sets: Record<string, FeatureSpec[]>,
  norms: Norms,
  viewport: Viewport,
  sameRepoOnly = false,
): EvalRow[] {
  const ctx: EvalContext = {
    session,
    latest: latestChoices(ratings),
    features: recomputeFeatures(session, viewport),
    norms,
    sameRepoOnly,
  };
  return Object.entries(sets).map(([name, specs]) => evaluateSet(ctx, name, specs));
}
