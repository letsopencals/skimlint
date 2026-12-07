import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { comparisons, type Comparison, FIT_KEYS, ties } from '../calibrate/fit.js';
import type { Item, Rating, Session, UnitSnap } from '../calibrate/types.js';
import type { FeatureValues } from '../features/context.js';
import { computeFeatures } from '../features/index.js';
import { buildGrid } from '../grid/grid.js';
import type { ShapeModel } from '../model/model.js';
import { specsOf } from '../model/model.js';
import { exposure, percentiles, score, zScores } from '../score/score.js';
import { inferIndentUnit } from '../segment/indent.js';
import type { CorpusUnit, Profile, Vote } from './types.js';

/** `gh-<login>` or `local-<name>`: lowercase and safe as a directory name. */
export const RATER_ID = /^(gh|local)-[a-z0-9][a-z0-9._-]{0,63}$/;
const ISO_TIME = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{1,9})?Z$/;
const VOTE_KEYS = new Set(['v', 'rater', 'a', 'b', 'choice', 'kind', 'repeatOf', 'ms', 'servedAt', 'at', 'seq', 'view', 'theme', 'client']);
const CHOICES = new Set(['a', 'b', 'same', 'skip']);
const KINDS = new Set(['pair', 'repeat', 'check', 'variant']);

export interface CorpusData {
  units: Map<string, CorpusUnit>;
  errors: string[];
}

export interface VoteData {
  votes: Vote[];
  profiles: Map<string, Profile>;
  errors: { rater?: string; message: string }[];
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isTime = (value: unknown) => typeof value === 'string' && ISO_TIME.test(value) && Number.isFinite(Date.parse(value));
const isCount = (value: unknown) => Number.isInteger(value) && (value as number) >= 0;

/** First 16 hex chars of sha256(text), as the corpus stores it. */
export function textHash(text: string): string {
  return createHash('sha256').update(text).digest('hex').slice(0, 16);
}

/** Lines of a JSONL file with their 1-based numbers, blank lines skipped. */
function jsonLines(file: string): { line: number; text: string }[] {
  return readFileSync(file, 'utf8')
    .split('\n')
    .map((text, i) => ({ line: i + 1, text: text.replace(/\r$/, '') }))
    .filter((row) => row.text.trim() !== '');
}

function unitErrors(raw: unknown): string[] {
  if (!isObject(raw)) return ['not a JSON object'];
  const errors: string[] = [];
  for (const key of ['id', 'repo', 'sha', 'path', 'ext', 'lang', 'text', 'hash']) {
    if (typeof raw[key] !== 'string') errors.push(`${key} must be a string`);
  }
  if (!isCount(raw.startLine) || !isCount(raw.endLine)) errors.push('startLine and endLine must be whole numbers');
  if (errors.length === 0 && textHash(raw.text as string) !== raw.hash) errors.push('hash does not match the text');
  return errors;
}

/** Every unit in `<dir>/units/*.jsonl`. Units with a wrong shape or hash are reported and left out. */
export function readCorpus(dir: string): CorpusData {
  const unitsDir = join(dir, 'units');
  const units = new Map<string, CorpusUnit>();
  const errors: string[] = [];
  if (!existsSync(unitsDir)) return { units, errors: [`${unitsDir}: no corpus units`] };

  for (const name of readdirSync(unitsDir).filter((n) => n.endsWith('.jsonl')).sort()) {
    const file = join(unitsDir, name);
    for (const { line, text } of jsonLines(file)) {
      let raw: unknown;
      try {
        raw = JSON.parse(text);
      } catch {
        errors.push(`${file}:${line}: not valid JSON`);
        continue;
      }
      const problems = unitErrors(raw);
      if (problems.length > 0) errors.push(`${file}:${line}: ${problems.join('; ')}`);
      else if (units.has((raw as CorpusUnit).id)) errors.push(`${file}:${line}: duplicate unit id`);
      else units.set((raw as CorpusUnit).id, raw as CorpusUnit);
    }
  }
  readVariants(dir, units, errors);
  return { units, errors };
}

function shapeErrors(raw: Record<string, unknown>): string[] {
  const errors: string[] = [];
  for (const key of Object.keys(raw)) if (!VOTE_KEYS.has(key)) errors.push(`unknown field "${key}"`);
  if (raw.v !== 1) errors.push('v must be 1');
  if (typeof raw.rater !== 'string' || !RATER_ID.test(raw.rater)) errors.push('rater must look like gh-<login> or local-<name>');
  if (typeof raw.a !== 'string' || typeof raw.b !== 'string') errors.push('a and b must be unit ids');
  if (!CHOICES.has(raw.choice as string)) errors.push('choice must be a, b, same or skip');
  if (!KINDS.has(raw.kind as string)) errors.push('kind must be pair, repeat, check or variant');
  if (raw.view !== undefined && !['normal', 'squint', 'blur'].includes(raw.view as string)) errors.push('view must be normal, squint or blur');
  if (raw.kind === 'repeat' ? !isCount(raw.repeatOf) : raw.repeatOf !== undefined) errors.push('repeatOf is required on repeats and only there');
  if (typeof raw.ms !== 'number' || !Number.isFinite(raw.ms) || raw.ms < 0) errors.push('ms must be a non-negative number');
  if (raw.servedAt !== undefined && !isTime(raw.servedAt)) errors.push('servedAt must be an ISO time in UTC');
  if (!isTime(raw.at)) errors.push('at must be an ISO time in UTC');
  if (!isCount(raw.seq)) errors.push('seq must be a whole number');
  if (raw.theme !== undefined && typeof raw.theme !== 'string') errors.push('theme must be a string');
  if (typeof raw.client !== 'string' || !raw.client.startsWith('study@')) errors.push('client must look like study@<version>');
  return errors;
}

/** Ids name real units from one repo (pairs never mix repos). */
function unitRefErrors(vote: Vote, units: Map<string, CorpusUnit>): string[] {
  const left = units.get(vote.a);
  const right = units.get(vote.b);
  const errors: string[] = [];
  if (!left) errors.push(`unit a is not in the corpus: ${vote.a}`);
  if (!right) errors.push(`unit b is not in the corpus: ${vote.b}`);
  if (vote.a === vote.b) errors.push('a and b are the same unit');
  if (left && right && left.repo !== right.repo) errors.push('a and b come from different repos');
  return errors;
}

/** Problems with one parsed vote line; empty when it is valid. `raterDir` is the directory the file sits in. */
export function voteErrors(raw: unknown, units: Map<string, CorpusUnit>, raterDir: string): string[] {
  if (!isObject(raw)) return ['not a JSON object'];
  const errors = shapeErrors(raw);
  if (errors.length > 0) return errors;
  const vote = raw as unknown as Vote;
  if (vote.rater !== raterDir) errors.push(`rater "${vote.rater}" does not match its directory "${raterDir}"`);
  return errors.concat(unitRefErrors(vote, units));
}

/** Problems with a profile.json; empty when it is valid. */
export function profileErrors(raw: unknown, raterDir: string): string[] {
  if (!isObject(raw)) return ['not a JSON object'];
  const errors: string[] = [];
  const langs = raw.languages;
  const isList = (value: unknown) => Array.isArray(value) && value.every((item) => typeof item === 'string');
  if (raw.v !== 1) errors.push('v must be 1');
  if (raw.rater !== raterDir) errors.push(`rater "${String(raw.rater)}" does not match its directory "${raterDir}"`);
  if (!isObject(langs) || !isList(langs.daily) || !isList(langs.used) || !isList(langs.never)) errors.push('languages must hold daily, used and never lists');
  if (typeof raw.consent !== 'boolean') errors.push('consent must be true or false');
  if (!isTime(raw.at)) errors.push('at must be an ISO time in UTC');
  return errors;
}

/** Collects vote files: a `.jsonl` file as given, a directory's `.jsonl` files, or each rater directory below it. */
export function voteFiles(paths: string[]): string[] {
  const out: string[] = [];
  for (const path of paths) {
    if (!statSync(path).isDirectory()) {
      out.push(path);
      continue;
    }
    for (const name of readdirSync(path).sort()) {
      const child = join(path, name);
      if (statSync(child).isDirectory()) out.push(...voteFiles([child]));
      else if (name.endsWith('.jsonl')) out.push(child);
    }
  }
  return out;
}

function readVoteFile(file: string, units: Map<string, CorpusUnit>, data: VoteData): void {
  const raterDir = basename(dirname(file));
  const rater = RATER_ID.test(raterDir) ? raterDir : undefined;
  if (!file.endsWith('.jsonl')) {
    data.errors.push({ rater, message: `${file}: vote files must end in .jsonl` });
    return;
  }
  for (const { line, text } of jsonLines(file)) {
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch {
      data.errors.push({ rater, message: `${file}:${line}: not valid JSON` });
      continue;
    }
    const problems = voteErrors(raw, units, raterDir);
    if (problems.length > 0) data.errors.push({ rater, message: `${file}:${line}: ${problems.join('; ')}` });
    else data.votes.push(raw as Vote);
  }
}

function readProfile(raterDir: string, dir: string, data: VoteData): void {
  const file = join(dir, 'profile.json');
  if (!existsSync(file)) return;
  try {
    const raw: unknown = JSON.parse(readFileSync(file, 'utf8'));
    const problems = profileErrors(raw, raterDir);
    if (problems.length > 0) data.errors.push({ rater: raterDir, message: `${file}: ${problems.join('; ')}` });
    else data.profiles.set(raterDir, raw as Profile);
  } catch {
    data.errors.push({ rater: raterDir, message: `${file}: not valid JSON` });
  }
}

/** A seq used twice by one rater makes repeats ambiguous; the later copies are dropped and reported. */
function dropDuplicateSeqs(data: VoteData): void {
  const seen = new Set<string>();
  data.votes = data.votes.filter((vote) => {
    const key = `${vote.rater}#${vote.seq}`;
    if (!seen.has(key)) {
      seen.add(key);
      return true;
    }
    data.errors.push({ rater: vote.rater, message: `${vote.rater}: seq ${vote.seq} appears more than once` });
    return false;
  });
}

/** Reads and validates vote files (see `voteFiles`) and the profile.json next to them. */
export function readVotes(paths: string[], units: Map<string, CorpusUnit>): VoteData {
  const data: VoteData = { votes: [], profiles: new Map(), errors: [] };
  const files = voteFiles(paths);
  for (const file of files) readVoteFile(file, units, data);
  for (const dir of new Set(files.map((file) => dirname(file)))) readProfile(basename(dir), dir, data);
  dropDuplicateSeqs(data);
  return data;
}

/** A corpus unit seen through a model: features from today's code, z against the model's norms. */
export interface UnitPoint {
  features: FeatureValues;
  z: FeatureValues;
  exposure: number;
  badness: number;
}

const featureCache = new Map<string, FeatureValues>();

/** L0 features of a unit's text for a viewport; cached by text hash, since the text is frozen. */
export function unitFeatures(unit: CorpusUnit, model: ShapeModel): FeatureValues {
  const key = `${unit.hash}:${model.viewport.cols}x${model.viewport.rows}`;
  let features = featureCache.get(key);
  if (!features) {
    const lines = buildGrid(unit.text).lines;
    features = computeFeatures(lines, lines[0]?.indent ?? 0, inferIndentUnit(lines), model.viewport);
    featureCache.set(key, features);
  }
  return features;
}

export function unitPoint(unit: CorpusUnit, model: ShapeModel): UnitPoint {
  const features = unitFeatures(unit, model);
  const z = zScores(features, model.norms);
  const scored = score(z, specsOf(model), features.lines);
  return { features, z, exposure: scored.exposure, badness: scored.badness };
}

/** The model's weights on the fit's keys, normalised like `score()` does (÷ Σ|w| over all its weights). */
export function priorOf(model: ShapeModel): number[] {
  const total = Object.values(model.weights).reduce((sum, w) => sum + Math.abs(w), 0) || 1;
  return FIT_KEYS.map((key) => (model.weights[key] ?? 0) / total);
}

/** Item id of a vote inside a study session. */
export const itemId = (rater: string, seq: number) => `${rater}#${seq}`;

function snapOf(unit: CorpusUnit, model: ShapeModel): UnitSnap {
  const point = unitPoint(unit, model);
  return {
    id: unit.id,
    root: unit.repo,
    path: unit.path,
    ext: unit.ext,
    startLine: unit.startLine,
    endLine: unit.endLine,
    text: unit.text,
    features: point.features,
    z: point.z,
    shape: point.exposure > 0 ? point.badness / point.exposure : 0,
    exposure: point.exposure,
    badness: point.badness,
    percentile: 0,
  };
}

function itemOf(vote: Vote): Item {
  const item: Item = { id: itemId(vote.rater, vote.seq), a: vote.a, b: vote.b, view: vote.view ?? 'normal', kind: 'same-lang', gap: 'narrow', size: 'free' };
  if (vote.kind === 'repeat') {
    item.repeatOf = itemId(vote.rater, vote.repeatOf!);
    item.repeatKind = 'same-view';
  }
  return item;
}

/**
 * Votes as a calibration session, so fit.ts reads them like the local rating page's output:
 * one item per vote, units snapped with today's features and z-scores against the model's norms.
 */
export function toSession(votes: Vote[], units: Map<string, CorpusUnit>, model: ShapeModel): { session: Session; ratings: Rating[] } {
  const snaps: Record<string, UnitSnap> = {};
  for (const vote of votes) {
    for (const id of [vote.a, vote.b]) snaps[id] ??= snapOf(units.get(id)!, model);
  }
  const session: Session = { version: 1, createdAt: new Date(0).toISOString(), seed: 0, roots: [], norms: model.norms, units: snaps, items: votes.map(itemOf) };
  const ratings: Rating[] = votes.map((vote) => ({ item: itemId(vote.rater, vote.seq), choice: vote.choice, ms: vote.ms, at: vote.at }));
  return { session, ratings };
}

/** Decisive comparisons (worse − better) and tie differences of some votes, in the fit's space. */
export interface Observations {
  decisive: Comparison[];
  ties: number[][];
}

export function observations(votes: Vote[], units: Map<string, CorpusUnit>, model: ShapeModel): Observations {
  const { session, ratings } = toSession(votes, units, model);
  return { decisive: comparisons(session, ratings), ties: ties(session, ratings) };
}

const QUANTILE_POINTS = [0.5, 0.75, 0.9, 0.95, 0.98, 0.99, 0.995, 0.999];

/** Value at quantile `q` of an ascending list (nearest rank below), as model.ts computes it. */
function valueAt(sorted: number[], q: number): number {
  return sorted[Math.min(sorted.length - 1, Math.floor(q * (sorted.length - 1)))] ?? 0;
}

/** Fewer units than this give quantiles too coarse to replace the base model's. */
const MIN_UNITS_FOR_QUANTILES = 50;

/**
 * A copy of `base` with `fitted` (weights on FIT_KEYS) rescaled so Σ|w| equals the base's: score() divides by
 * Σ|w| anyway, so only the proportions carry over, and the file stays comparable with the base. Quantiles
 * and thresholds are badness values under the weights, so they are recomputed over `units` when there are
 * enough of them; otherwise the base's are kept.
 */
export function withWeights(base: ShapeModel, fitted: number[], units: CorpusUnit[], weightsName: string): ShapeModel {
  const total = Object.values(base.weights).reduce((sum, w) => sum + Math.abs(w), 0) || 1;
  const kept = Object.entries(base.weights).filter(([key]) => !FIT_KEYS.includes(key));
  const keptTotal = kept.reduce((sum, [, w]) => sum + Math.abs(w), 0);
  const fittedTotal = fitted.reduce((sum, w) => sum + Math.abs(w), 0) || 1;
  const scale = (total - keptTotal) / fittedTotal;
  const weights: Record<string, number> = Object.fromEntries(kept);
  FIT_KEYS.forEach((key, i) => {
    const value = Math.round(fitted[i] * scale * 1e4) / 1e4;
    if (value !== 0) weights[key] = value;
    else delete weights[key];
  });
  const model: ShapeModel = { ...base, createdAt: new Date().toISOString(), weightsName, weights };
  if (units.length < MIN_UNITS_FOR_QUANTILES) return model;

  const sorted = units.map((unit) => unitPoint(unit, model).badness).sort((a, b) => a - b);
  const points = base.quantiles.length > 0 ? base.quantiles.map((q) => q.q) : QUANTILE_POINTS;
  model.quantiles = points.map((q) => ({ q, badness: Math.round(valueAt(sorted, q) * 1e4) / 1e4 }));
  model.thresholds = { info: valueAt(sorted, 0.95), warning: valueAt(sorted, 0.99) };
  model.source = {
    roots: [...new Set(units.map((unit) => unit.repo))],
    files: new Set(units.map((unit) => `${unit.repo}:${unit.path}`)).size,
    units: units.length,
  };
  return model;
}

/** Corpus percentile (0 = best, 100 = worst) of each unit under a model, by rank within `units`. */
export function corpusPercentiles(units: CorpusUnit[], model: ShapeModel): Map<string, number> {
  const ranks = percentiles(units.map((unit) => unitPoint(unit, model).badness));
  return new Map(units.map((unit, i) => [unit.id, ranks[i]]));
}

/** The rewritten variants in `<dir>/variants.jsonl`, added to `units` so votes on variant pairs resolve. */
function readVariants(dir: string, units: Map<string, CorpusUnit>, errors: string[]): void {
  const file = join(dir, 'variants.jsonl');
  if (!existsSync(file)) return;
  for (const { line, text } of jsonLines(file)) {
    let raw: Record<string, unknown>;
    try {
      raw = JSON.parse(text) as Record<string, unknown>;
    } catch {
      errors.push(`${file}:${line}: not valid JSON`);
      continue;
    }
    const problems = unitErrors(raw);
    for (const key of ['base', 'axis', 'from', 'to', 'change']) if (typeof raw[key] !== 'string') problems.push(`${key} must be a string`);
    if (typeof raw.base === 'string' && !units.has(raw.base)) problems.push(`base ${raw.base} is not in the corpus`);
    if (problems.length > 0) errors.push(`${file}:${line}: ${problems.join('; ')}`);
    else if (units.has(raw.id as string)) errors.push(`${file}:${line}: duplicate unit id`);
    else units.set(raw.id as string, raw as unknown as CorpusUnit);
  }
}
