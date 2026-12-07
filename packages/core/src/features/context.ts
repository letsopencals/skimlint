import type { Viewport } from '../config.js';
import type { GridLine } from '../grid/grid.js';

/** What every feature family sees: the unit's lines and where its left edge is. */
export interface FeatureContext {
  lines: GridLine[];
  /** Indent of the unit's header, in cells: depth 0. */
  baseIndent: number;
  /** The file's indent step, in cells. */
  indentUnit: number;
  /** What fits on the reader's screen. */
  viewport: Viewport;
}

export type FeatureValues = Record<string, number>;

export function quantile(values: number[], q: number): number {
  if (values.length === 0) return 0;
  const s = [...values].sort((a, b) => a - b);
  const pos = (s.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return s[lo] + (s[hi] - s[lo]) * (pos - lo);
}

export function mean(values: number[]): number {
  return values.length === 0 ? 0 : values.reduce((a, b) => a + b, 0) / values.length;
}

export function std(values: number[]): number {
  if (values.length < 2) return 0;
  const m = mean(values);
  return Math.sqrt(values.reduce((s, v) => s + (v - m) ** 2, 0) / values.length);
}
