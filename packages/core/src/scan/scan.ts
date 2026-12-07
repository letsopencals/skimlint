import { readFileSync, statSync } from 'node:fs';
import { basename, extname, relative, resolve } from 'node:path';
import type { FeatureValues } from '../features/context.js';
import { computeFeatures, FEATURES, type FeatureSpec } from '../features/index.js';
import { DEFAULT_VIEWPORT, type Viewport } from '../config.js';
import { buildGrid, type Grid } from '../grid/grid.js';
import { fitNorms, type Norms, percentiles, score, zScores } from '../score/score.js';
import { DEFAULT_SEGMENT, segment, type SegmentOptions } from '../segment/units.js';
import { DEFAULT_EXTENSIONS, walk } from './walk.js';

export type UnitKind = 'code' | 'data';

/** Data-ness threshold on comma_end_share + literal_share: big lists, translations and fixtures sit above it. */
export const DATA_THRESHOLD = 0.9;

export function unitKind(f: FeatureValues): UnitKind {
  return (f.comma_end_share ?? 0) + (f.literal_share ?? 0) >= DATA_THRESHOLD ? 'data' : 'code';
}

export interface UnitResult {
  id: string;
  root: string;
  path: string;
  /** Absolute file path, for reports. */
  abs: string;
  ext: string;
  /** 1-based inclusive line range. */
  startLine: number;
  endLine: number;
  indentUnit: number;
  baseIndent: number;
  /** `data` = dominated by literals and comma-ended lines (lists, maps, fixtures); ranked apart from code. */
  kind: UnitKind;
  features: FeatureValues;
  z: FeatureValues;
  /** Per-line look, size-independent. */
  shape: number;
  exposure: number;
  /** shape × exposure: the ranking score. */
  badness: number;
  percentile: number;
  drivers: { key: string; contribution: number; z: number }[];
}

export interface FileResult {
  root: string;
  path: string;
  ext: string;
  lines: number;
  units: number;
  /** Reading burden: sum of the positive badness of the file's code units. */
  badness: number;
  worstUnit: string | null;
  percentile: number;
}

export interface ScanResult {
  meta: {
    roots: string[];
    files: number;
    skipped: { path: string; reason: string }[];
    units: number;
    dataUnits: number;
    millis: number;
    createdAt: string;
  };
  norms: Norms;
  /** Code units, worst first. */
  units: UnitResult[];
  /** Data units, largest first. */
  data: UnitResult[];
  files: FileResult[];
}

export interface ScanOptions {
  extensions: string[];
  ignore: string[];
  /** Also read template files (`.blade.php`, `.twig`, …). Off by default: they are markup. */
  templates: boolean;
  segment: SegmentOptions;
  /** Use these norms instead of fitting them to this scan (e.g. from a calibration). */
  norms?: Norms;
  /** Use these feature weights instead of the hand-set ones (e.g. from a calibration). */
  specs?: FeatureSpec[];
  viewport: Viewport;
}

export const DEFAULT_SCAN: ScanOptions = { extensions: DEFAULT_EXTENSIONS, ignore: [], templates: false, segment: DEFAULT_SEGMENT, viewport: DEFAULT_VIEWPORT };

/** Files that are clearly not hand-written: minified or machine-generated walls. */
function generatedReason(grid: Grid): string | null {
  const lens = grid.lines.map((l) => l.text.length);
  if (lens.some((n) => n > 1000)) return 'line over 1000 cells (minified?)';
  return null;
}

export interface AnalyzedUnit {
  /** 0-based inclusive start line, exclusive end. */
  start: number;
  end: number;
  indent: number;
  indentUnit: number;
  features: FeatureValues;
}

/** Text → units with features (no scoring). `null` when the text is binary or machine-generated. */
export function analyzeText(
  text: string,
  opt: Pick<ScanOptions, 'segment' | 'viewport'>,
): { units: AnalyzedUnit[]; lines: number; skipped?: string } {
  if (text.includes('\u0000')) return { units: [], lines: 0, skipped: 'binary' };
  const grid = buildGrid(text);
  const why = generatedReason(grid);
  if (why) return { units: [], lines: grid.lines.length, skipped: why };
  const seg = segment(grid.lines, opt.segment);
  return {
    lines: grid.lines.length,
    units: seg.units.map((u) => ({
      start: u.start,
      end: u.end,
      indent: u.indent,
      indentUnit: seg.indentUnit,
      features: computeFeatures(grid.lines.slice(u.start, u.end), u.indent, seg.indentUnit, opt.viewport),
    })),
  };
}

export interface ScoredUnit extends AnalyzedUnit {
  kind: UnitKind;
  shape: number;
  exposure: number;
  badness: number;
  drivers: { key: string; contribution: number; z: number }[];
}

/** Score one file's text against fixed norms and weights (a model): what `check` and the language server use. */
export function scoreText(
  text: string,
  opt: Pick<ScanOptions, 'segment' | 'viewport'> & { specs: FeatureSpec[]; norms: Norms },
): { units: ScoredUnit[]; lines: number; skipped?: string } {
  const a = analyzeText(text, opt);
  return {
    ...a,
    units: a.units.map((u) => {
      const s = score(zScores(u.features, opt.norms), opt.specs, u.features.lines);
      return { ...u, kind: unitKind(u.features), shape: s.shape, exposure: s.exposure, badness: s.badness, drivers: s.drivers };
    }),
  };
}

type RawUnit = Omit<UnitResult, 'kind' | 'z' | 'shape' | 'exposure' | 'badness' | 'percentile' | 'drivers'>;

/** A file that was read and segmented, with the indexes of its units in the collection. */
interface CollectedFile {
  root: string;
  path: string;
  ext: string;
  lines: number;
  unitIdx: number[];
}

/** Everything read from disk, before scoring. */
interface Collection {
  units: RawUnit[];
  files: CollectedFile[];
  skipped: ScanResult['meta']['skipped'];
}

/** A file to read: absolute path, plus the root's label and the path under it, for ids and reports. */
interface SourceFile {
  abs: string;
  root: string;
  path: string;
}

function rawUnit(file: SourceFile, ext: string, unit: AnalyzedUnit): RawUnit {
  return {
    id: `${file.root}/${file.path}:${unit.start + 1}-${unit.end}`,
    root: file.root,
    path: file.path,
    abs: file.abs,
    ext,
    startLine: unit.start + 1,
    endLine: unit.end,
    indentUnit: unit.indentUnit,
    baseIndent: unit.indent,
    features: unit.features,
  };
}

/** Read and segment one file into the collection, or record why it was skipped. */
function collectFile(collection: Collection, file: SourceFile, opt: ScanOptions): void {
  const label = `${file.root}/${file.path}`;
  let text: string;
  try {
    text = readFileSync(file.abs, 'utf8');
  } catch (error) {
    collection.skipped.push({ path: label, reason: String(error) });
    return;
  }

  const analyzed = analyzeText(text, opt);
  if (analyzed.skipped) {
    collection.skipped.push({ path: label, reason: analyzed.skipped });
    return;
  }

  const ext = extname(file.abs).slice(1).toLowerCase();
  const info: CollectedFile = { root: file.root, path: file.path, ext, lines: analyzed.lines, unitIdx: [] };
  for (const unit of analyzed.units) {
    info.unitIdx.push(collection.units.length);
    collection.units.push(rawUnit(file, ext, unit));
  }
  collection.files.push(info);
}

/** Read every file under the roots (a root may also be a single file). */
function collect(roots: string[], opt: ScanOptions): Collection {
  const collection: Collection = { units: [], files: [], skipped: [] };
  for (const root of roots) {
    const isDir = statSync(root).isDirectory();
    const label = basename(root);
    const list = isDir ? walk(root, opt) : [root];
    for (const abs of list) {
      const path = isDir ? relative(root, abs) : basename(abs);
      collectFile(collection, { abs, root: label, path }, opt);
    }
  }
  return collection;
}

function unscored(unit: RawUnit): UnitResult {
  const kind = unitKind(unit.features);
  return { ...unit, kind, z: {}, shape: 0, exposure: 0, badness: 0, drivers: [], percentile: 0 };
}

/** Score every unit against the norms, then rank the code units by percentile. */
function scoreUnits(all: UnitResult[], code: UnitResult[], norms: Norms, specs: FeatureSpec[]): void {
  for (const unit of all) {
    unit.z = zScores(unit.features, norms);
    const scored = score(unit.z, specs, unit.features.lines);
    unit.shape = scored.shape;
    unit.exposure = scored.exposure;
    unit.badness = scored.badness;
    unit.drivers = scored.drivers;
  }
  percentiles(code.map((unit) => unit.badness)).forEach((percentile, i) => (code[i].percentile = percentile));
}

function fileRow(file: CollectedFile, all: UnitResult[]): FileResult {
  const units = file.unitIdx.map((index) => all[index]).filter((unit) => unit.kind === 'code');
  const worst = units.reduce((best, unit) => (unit.badness > best.badness ? unit : best));
  return {
    root: file.root,
    path: file.path,
    ext: file.ext,
    lines: file.lines,
    units: units.length,
    badness: units.reduce((sum, unit) => sum + Math.max(0, unit.badness), 0),
    worstUnit: worst.id,
    percentile: 0,
  };
}

/** One row per file with code units, ranked by percentile, worst first. */
function rankFiles(files: CollectedFile[], all: UnitResult[]): FileResult[] {
  const rows = files
    .filter((file) => file.unitIdx.some((index) => all[index].kind === 'code'))
    .map((file) => fileRow(file, all));
  percentiles(rows.map((row) => row.badness)).forEach((percentile, i) => (rows[i].percentile = percentile));
  return rows.sort((left, right) => right.badness - left.badness);
}

export function scanPaths(paths: string[], opt: ScanOptions = DEFAULT_SCAN): ScanResult {
  const startedAt = Date.now();
  const roots = paths.map((path) => resolve(path));
  const collection = collect(roots, opt);

  const all = collection.units.map(unscored);
  const code = all.filter((unit) => unit.kind === 'code');
  const norms = opt.norms ?? fitNorms(code.map((unit) => unit.features), FEATURES);
  scoreUnits(all, code, norms, opt.specs ?? FEATURES);
  const files = rankFiles(collection.files, all);

  code.sort((left, right) => right.badness - left.badness);
  const data = all.filter((unit) => unit.kind === 'data');
  data.sort((left, right) => right.features.lines - left.features.lines);

  return {
    meta: {
      roots,
      files: collection.files.length,
      skipped: collection.skipped,
      units: code.length,
      dataUnits: data.length,
      millis: Date.now() - startedAt,
      createdAt: new Date().toISOString(),
    },
    norms,
    units: code,
    data,
    files,
  };
}
