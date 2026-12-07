import type { FeatureValues } from '../features/context.js';
import type { Norms } from '../score/score.js';

export type View = 'normal' | 'squint' | 'blur';
export type Choice = 'a' | 'b' | 'same' | 'skip' | 'undo';

/** A frozen copy of a unit, so ratings stay valid when the source repo changes. */
export interface UnitSnap {
  id: string;
  root: string;
  path: string;
  ext: string;
  startLine: number;
  endLine: number;
  text: string;
  features: FeatureValues;
  z: FeatureValues;
  shape: number;
  exposure: number;
  badness: number;
  percentile: number;
}

export interface Item {
  id: string;
  /** Left unit id. */
  a: string;
  /** Right unit id. */
  b: string;
  view: View;
  kind: 'same-lang' | 'cross-lang';
  gap: 'wide' | 'narrow';
  /** Size matched (within ×0.6–1.6) or free (to learn how size matters). */
  size: 'matched' | 'free';
  /** Session 2+: why the pair is in the session. `disagree` = the weight sets under test order it differently. */
  purpose?: 'disagree' | 'narrow' | 'replay';
  /** For replays: the item id in the previous session (shown mirrored). */
  replayOf?: string;
  /** For repeats: the item this repeats (mirrored left/right). */
  repeatOf?: string;
  /** `same-view` measures self-consistency; `cross-view` compares squint/blur with normal. */
  repeatKind?: 'same-view' | 'cross-view';
}

export interface Session {
  version: 1;
  createdAt: string;
  seed: number;
  roots: string[];
  /** Norms the snapshots' z-scores were computed with; the fitted model keeps them. */
  norms: Norms;
  units: Record<string, UnitSnap>;
  items: Item[];
}

export interface Rating {
  item: string;
  choice: Choice;
  /** Optional reason tags: dense, deep, wall, chain, names, blanks, noise. */
  tags?: string[];
  ms?: number;
  at: string;
}

export const TAGS = ['dense', 'deep', 'wall', 'chain', 'names', 'blanks', 'noise'] as const;
