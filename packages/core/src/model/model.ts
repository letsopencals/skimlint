import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Viewport } from '../config.js';
import { FEATURES, type FeatureSpec } from '../features/index.js';
import { specsFor } from '../features/weights.js';
import type { ScanResult } from '../scan/scan.js';
import { EXPOSURE_LINES, type Norms } from '../score/score.js';

/**
 * Everything needed to score one file the same way everywhere (CLI, CI, editor): weights, norms, the
 * reader's viewport, and where the corpus' badness percentiles lie. Committed as `.skimlint/model.json`.
 */
export interface ShapeModel {
  version: 2;
  createdAt: string;
  weightsName: string;
  weights: Record<string, number>;
  norms: Norms;
  viewport: Viewport;
  exposureLines: number;
  /** Badness at corpus quantiles (code units), ascending. */
  quantiles: { q: number; badness: number }[];
  /** Diagnostic thresholds: badness at p95 (info) and p99 (warning) of the corpus. */
  thresholds: { info: number; warning: number };
  source: { roots: string[]; files: number; units: number };
}

const QS = [0.5, 0.75, 0.9, 0.95, 0.98, 0.99, 0.995, 0.999];

/** The value at quantile `quantile` of an ascending list (nearest rank below); 0 for an empty list. */
function valueAt(sorted: number[], quantile: number): number {
  return sorted[Math.min(sorted.length - 1, Math.floor(quantile * (sorted.length - 1)))] ?? 0;
}

export function buildModel(scan: ScanResult, weightsName: string, viewport: Viewport): ShapeModel {
  const badness = scan.units.map((unit) => unit.badness).sort((left, right) => left - right);
  const at = (quantile: number) => valueAt(badness, quantile);
  const weighted = specsFor(weightsName).filter((spec) => spec.weight !== 0);
  const rootNames = scan.meta.roots.map((root) => root.split('/').pop() ?? root);

  return {
    version: 2,
    createdAt: new Date().toISOString(),
    weightsName,
    weights: Object.fromEntries(weighted.map((spec) => [spec.key, spec.weight])),
    norms: scan.norms,
    viewport,
    exposureLines: EXPOSURE_LINES,
    quantiles: QS.map((q) => ({ q, badness: Math.round(at(q) * 1e4) / 1e4 })),
    thresholds: { info: at(0.95), warning: at(0.99) },
    source: { roots: rootNames, files: scan.meta.files, units: scan.meta.units },
  };
}

export function specsOf(m: ShapeModel): FeatureSpec[] {
  return FEATURES.map((f) => ({ ...f, weight: m.weights[f.key] ?? 0 }));
}

/** Approximate corpus percentile of a badness value, from the model's quantile table. */
export function percentileOf(m: ShapeModel, badness: number): number {
  const qs = m.quantiles;
  if (badness <= qs[0].badness) return 50 * Math.max(0, Math.min(1, badness / (qs[0].badness || 1)));
  for (let i = 1; i < qs.length; i++) {
    if (badness <= qs[i].badness) {
      const t = (badness - qs[i - 1].badness) / (qs[i].badness - qs[i - 1].badness || 1);
      return 100 * (qs[i - 1].q + t * (qs[i].q - qs[i - 1].q));
    }
  }
  return 100 * qs[qs.length - 1].q;
}

/**
 * The text of `models/default.json`, inlined by the single-file bundles (scripts/bundle.mjs), which have no
 * models folder next to them. Undefined when running from `src` or `dist`.
 */
declare const SKIMLINT_EMBEDDED_MODEL: string | undefined;

function readModelText(file: string): string {
  const embedded = typeof SKIMLINT_EMBEDDED_MODEL === 'string' ? SKIMLINT_EMBEDDED_MODEL : undefined;
  if (embedded !== undefined && file === DEFAULT_MODEL) return embedded;
  return readFileSync(file, 'utf8');
}

export function loadModel(file: string): ShapeModel {
  const m = JSON.parse(readModelText(file)) as ShapeModel;
  if (m.version !== 2) throw new Error(`${file}: expected a model of version 2 (from \`skimlint init\`), got ${m.version}`);
  return m;
}

/** The model bundled with skimlint, used when a repo has none. */
export const DEFAULT_MODEL = resolve(dirname(fileURLToPath(import.meta.url)), '../../models/default.json');

/** `.skimlint/model.json` in `start` or the nearest parent, else the bundled default. */
export function findModel(start: string): string {
  let dir = resolve(start);
  for (;;) {
    const candidate = join(dir, '.skimlint', 'model.json');
    if (existsSync(candidate)) return candidate;
    const parent = dirname(dir);
    if (parent === dir) return DEFAULT_MODEL;
    dir = parent;
  }
}
