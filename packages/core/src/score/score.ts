import type { FeatureValues } from '../features/context.js';
import { quantile } from '../features/context.js';
import type { FeatureSpec } from '../features/index.js';

export interface Norm {
  median: number;
  scale: number;
}

export type Norms = Record<string, Norm>;

/** z-scores are clipped so a single extreme feature cannot dominate a unit's badness. */
export const Z_CLIP = 4;

/** Robust per-feature normalisation: median and MAD (falling back to mean absolute deviation). */
export function fitNorms(rows: FeatureValues[], specs: FeatureSpec[]): Norms {
  const norms: Norms = {};
  for (const { key } of specs) {
    const xs = rows.map((r) => r[key] ?? 0);
    const median = quantile(xs, 0.5);
    const dev = xs.map((x) => Math.abs(x - median));
    let scale = 1.4826 * quantile(dev, 0.5);
    if (scale === 0) scale = 1.2533 * (dev.reduce((a, b) => a + b, 0) / (dev.length || 1));
    norms[key] = { median, scale };
  }
  return norms;
}

export function zScores(f: FeatureValues, norms: Norms): FeatureValues {
  const z: FeatureValues = {};
  for (const [key, { median, scale }] of Object.entries(norms)) {
    const v = scale > 0 ? ((f[key] ?? 0) - median) / scale : 0;
    z[key] = Math.max(-Z_CLIP, Math.min(Z_CLIP, v));
  }
  return z;
}

/** Lines at which exposure is 1. */
export const EXPOSURE_LINES = 20;

/**
 * How much of the shape a reader is exposed to: grows with the log of the size, so ugliness
 * accumulates with size, but a small ugly unit cannot dominate. 16 lines → 0.85, 92 → 2.5, 463 → 4.6.
 */
export function exposure(lines: number): number {
  return Math.log2(1 + lines / EXPOSURE_LINES);
}

export interface Scored {
  /** How it looks per line: weighted mean z, independent of size. */
  shape: number;
  exposure: number;
  /** Ranking score: shape × exposure when shape is above typical, else shape. */
  badness: number;
  /** Features that pushed badness up the most: weight × z, largest first. */
  drivers: { key: string; contribution: number; z: number }[];
}

export function score(z: FeatureValues, specs: FeatureSpec[], lines: number): Scored {
  const total = specs.reduce((s, f) => s + Math.abs(f.weight), 0) || 1;
  let shape = 0;
  const drivers: Scored['drivers'] = [];
  for (const f of specs) {
    if (f.weight === 0) continue;
    const c = (f.weight * (z[f.key] ?? 0)) / total;
    shape += c;
    if (c > 0) drivers.push({ key: f.key, contribution: c, z: z[f.key] ?? 0 });
  }
  drivers.sort((a, b) => b.contribution - a.contribution);
  const exp = exposure(lines);
  return { shape, exposure: exp, badness: shape > 0 ? shape * exp : shape, drivers: drivers.slice(0, 6) };
}

/** Percentile rank of each value within the list (0 = best, 100 = worst). */
export function percentiles(values: number[]): number[] {
  const order = values.map((v, i) => [v, i] as const).sort((a, b) => a[0] - b[0]);
  const out = new Array<number>(values.length);
  order.forEach(([, i], rank) => {
    out[i] = values.length > 1 ? (100 * rank) / (values.length - 1) : 50;
  });
  return out;
}
