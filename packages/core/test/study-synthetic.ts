import { FIT_KEYS } from '../src/calibrate/fit.js';
import { rng } from '../src/calibrate/sample.js';
import { specsFor } from '../src/features/weights.js';
import type { ShapeModel } from '../src/model/model.js';
import { EXPOSURE_LINES, fitNorms } from '../src/score/score.js';
import type { CorpusUnit, Profile, Vote } from '../src/study/types.js';
import { priorOf, textHash, unitFeatures, unitPoint, withWeights } from '../src/study/votes.js';

/** Shape knobs of a hand-made unit: how deep its body sits, how often a blank line breaks it, how wide its lines are. */
interface Knobs {
  depth: number;
  blankEvery: number;
  wide: boolean;
  lines: number;
}

function bodyLine(i: number, wide: boolean): string {
  if (!wide) return `const v${i} = load(item${i});`;
  return `const value${i} = await repository.loadEverything(item${i}, { include: ['owner', 'tags'], limit: ${i * 10} });`;
}

/** A small JavaScript-like function with the given shape. */
export function unitText(name: string, k: Knobs): string {
  const out = [`function ${name}(input) {`];
  for (let d = 0; d < k.depth; d++) out.push(`${'  '.repeat(d + 1)}if (input.flag${d}) {`);
  const pad = '  '.repeat(k.depth + 1);
  for (let i = 0; i < k.lines; i++) {
    if (k.blankEvery > 0 && i > 0 && i % k.blankEvery === 0) out.push('');
    out.push(pad + bodyLine(i, k.wide));
  }
  for (let d = k.depth - 1; d >= 0; d--) out.push(`${'  '.repeat(d + 1)}}`);
  out.push('}');
  return out.join('\n');
}

function unitOf(repo: string, index: number, k: Knobs): CorpusUnit {
  const text = unitText(`unit${index}`, k);
  const lines = text.split('\n').length;
  const path = `src/unit${index}.js`;
  return { id: `${repo}@abcdef0:${path}#L1-${lines}`, repo, sha: 'abcdef0'.padEnd(40, '0'), path, ext: 'js', lang: 'js', startLine: 1, endLine: lines, text, hash: textHash(text) };
}

/** Every combination of the knobs, in one repo. */
export function syntheticCorpus(repo = 'example/synthetic'): Map<string, CorpusUnit> {
  const units = new Map<string, CorpusUnit>();
  let index = 0;
  for (const depth of [0, 1, 2, 3, 4])
    for (const blankEvery of [0, 3, 6])
      for (const wide of [false, true])
        for (const lines of [8, 18]) {
          const unit = unitOf(repo, index++, { depth, blankEvery, wide, lines });
          units.set(unit.id, unit);
        }
  return units;
}

/**
 * The model the tests score with: weight set v2, norms fitted on the synthetic units themselves, quantiles
 * over them. Built here so the tests do not move when the shipped default model is regenerated.
 */
function syntheticModel(): ShapeModel {
  const specs = specsFor('v2');
  const units = [...syntheticCorpus().values()];
  const draft: ShapeModel = {
    version: 2,
    createdAt: '2026-12-01T00:00:00Z',
    weightsName: 'v2',
    weights: Object.fromEntries(specs.filter((s) => s.weight !== 0).map((s) => [s.key, s.weight])),
    norms: {},
    viewport: { cols: 100, rows: 50 },
    exposureLines: EXPOSURE_LINES,
    quantiles: [0.5, 0.75, 0.9, 0.95, 0.98, 0.99, 0.995, 0.999].map((q) => ({ q, badness: 0 })),
    thresholds: { info: 0, warning: 0 },
    source: { roots: [], files: 0, units: 0 },
  };
  draft.norms = fitNorms(units.map((unit) => unitFeatures(unit, draft)), specs);
  return withWeights(draft, priorOf(draft), units, 'v2');
}

export const model: ShapeModel = syntheticModel();

/** Hidden badness of a unit for a rater who judges by `truth` (normalised weights on FIT_KEYS). */
export function hiddenBadness(unit: CorpusUnit, truth: number[]): number {
  const point = unitPoint(unit, model);
  return FIT_KEYS.reduce((sum, key, i) => sum + truth[i] * (point.z[key] ?? 0) * point.exposure, 0);
}

/** The default model's weights with some features reweighted (values on the normalised scale). */
export function truthWith(changes: Record<string, number>): number[] {
  return priorOf(model).map((w, i) => changes[FIT_KEYS[i]] ?? w);
}

export interface RaterSpec {
  rater: string;
  truth: number[];
  votes: number;
  seed: number;
  /** Logistic noise scale: larger means a sloppier rater. */
  noise?: number;
  /** Every this-many votes is a mirrored repeat of the previous pair vote. */
  repeatEvery?: number;
  checkEvery?: number;
  ms?: () => number;
  pick?: (badA: number, badB: number, random: () => number) => Vote['choice'];
  start?: string;
}

const START = Date.parse('2026-12-01T09:00:00Z');

function bradleyTerry(noise: number) {
  return (badA: number, badB: number, random: () => number): Vote['choice'] => {
    const pLeft = 1 / (1 + Math.exp((badA - badB) / noise));
    return random() < pLeft ? 'a' : 'b';
  };
}

/** A synthetic rater's votes over random same-repo pairs, timed like an unhurried human. */
export function syntheticVotes(units: Map<string, CorpusUnit>, spec: RaterSpec): Vote[] {
  const random = rng(spec.seed);
  const list = [...units.values()];
  const pick = spec.pick ?? bradleyTerry(spec.noise ?? 0.3);
  const ms = spec.ms ?? (() => 4000 + random() * 8000);
  const votes: Vote[] = [];
  let clock = spec.start ? Date.parse(spec.start) : START;
  let lastPair: Vote | undefined;

  for (let seq = 0; seq < spec.votes; seq++) {
    let a = list[Math.floor(random() * list.length)];
    let b = list[Math.floor(random() * list.length)];
    while (b.id === a.id) b = list[Math.floor(random() * list.length)];
    const isRepeat = spec.repeatEvery !== undefined && lastPair !== undefined && seq % spec.repeatEvery === 0;
    const isCheck = !isRepeat && spec.checkEvery !== undefined && seq % spec.checkEvery === 0;
    if (isRepeat) [a, b] = [units.get(lastPair!.b)!, units.get(lastPair!.a)!];

    const answerMs = Math.round(ms());
    const servedAt = new Date(clock).toISOString();
    clock += answerMs + 500;
    const vote: Vote = {
      v: 1,
      rater: spec.rater,
      a: a.id,
      b: b.id,
      choice: pick(hiddenBadness(a, spec.truth), hiddenBadness(b, spec.truth), random),
      kind: isRepeat ? 'repeat' : isCheck ? 'check' : 'pair',
      ms: answerMs,
      servedAt,
      at: new Date(clock).toISOString(),
      seq,
      client: 'study@0.1.0',
    };
    if (isRepeat) vote.repeatOf = lastPair!.seq;
    else if (vote.kind === 'pair') lastPair = vote;
    votes.push(vote);
    if (seq % 40 === 39) clock += 5 * 60_000;
  }
  return votes;
}

export function consentingProfile(rater: string): Profile {
  return { v: 1, rater, languages: { daily: ['js'], used: [], never: [] }, consent: true, at: '2026-12-01T08:59:00Z' };
}
