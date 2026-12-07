#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { agentMessage, explainFile, formatFinding, previousVersion, reviewEdit } from './agent/feedback.js';
import { type EvalRow, evaluate } from './calibrate/evaluate.js';
import {
  type Baseline,
  type CheckFinding,
  type CheckResult,
  type FileScore,
  check,
  filesInScope,
  scoreFile,
  toBaselineEntry,
  toSarif,
} from './check/check.js';
import { buildModel, findModel, loadModel as loadShapeModel, type ShapeModel, specsOf } from './model/model.js';
import { type Agreement, type FitReport, fitSession, latestChoices } from './calibrate/fit.js';
import { DEFAULT_COMPARE, sampleCompare } from './calibrate/sample2.js';
import { loadConfig, parseViewport, type Viewport } from './config.js';
import { DEFAULT_WEIGHTS, specsFor, WEIGHT_SETS } from './features/weights.js';
import { loadModel, specsFromModel } from './calibrate/model.js';
import { DEFAULT_SAMPLE, sampleSession } from './calibrate/sample.js';
import { readRatings, sessionPaths } from './calibrate/session.js';
import type { Item, Rating, Session } from './calibrate/types.js';
import { renderReport } from './report/html.js';
import { DEFAULT_SCAN, type ScanOptions, type ScanResult, scanPaths, type UnitResult } from './scan/scan.js';
import { DEFAULT_SEGMENT } from './segment/units.js';

const USAGE = `skimlint: score how code looks, for any language

Usage:
  skimlint init <path...> [scan options] [--out .skimlint/model.json]   freeze norms, weights, thresholds
  skimlint baseline [path...] [--model FILE] [--out .skimlint/baseline.json]
  skimlint check [path...] [--changed [--base REF]] [--model FILE] [--baseline FILE]
                  [--tolerance 0.05] [--format text|json|sarif] [--ratchet]
  skimlint explain <path...> [--min-percentile 95] [--top N] [--model FILE]   worst functions + how to fix them
  skimlint hook                       Claude Code PostToolUse hook (reads the hook JSON on stdin)
  skimlint scan <path...> [scan options] [--out DIR] [--top N]
  skimlint calibrate sample <path...> [scan options] [--dir DIR] [--pairs N] [--seed N] [--force]
  skimlint calibrate serve [--dir DIR] [--port N]
  skimlint calibrate fit [--dir DIR] [--model FILE]
  skimlint calibrate compare <path...> [scan options] [--dir DIR] [--against v2] [--pairs N] [--force]
  skimlint calibrate eval [--dir DIR] [--sets v1,v2] [--norms SESSION_JSON]
  skimlint study check|train|profile ...   vote checks, gated training, a voter's reading profile
  skimlint corpus fetch|extract|model ...  build the open-source snippet pool and the default model

Scan options:
  --ext LIST       file extensions to read (default: common source extensions)
  --ignore LIST    skip paths containing any of these substrings
  --min-lines N    smallest unit in lines (default: ${DEFAULT_SEGMENT.minLines})
  --templates      also read template files (.blade.php, .twig, .erb, …); off by default
  --model FILE     score with a fitted model's weights and norms (scan only)
  --weights NAME   score with a named weight set: ${Object.keys(WEIGHT_SETS).join(', ')} (default ${DEFAULT_WEIGHTS})
  --viewport CxR   what fits on your screen, e.g. 110x45 (default: skimlint.config.json, else 100x50)

scan:
  --out DIR        where to write report.html and scan.json (default: ./skimlint-report)
  --top N          worst units shown in the report and printed (default: 50)

calibrate:
  --dir DIR        session folder (default: .corpus/calibration, gitignored: it holds sampled code)
  --pairs N        pairs to sample (default: ${DEFAULT_SAMPLE.pairs}, plus repeats)
  --port N         rating page port (default: 4747)
  --model FILE     where fit writes the model (default: calibration/model.json)
`;

const SCAN_FLAGS = {
  ext: { type: 'string' },
  ignore: { type: 'string' },
  'min-lines': { type: 'string' },
  templates: { type: 'boolean', default: false },
  model: { type: 'string' },
  weights: { type: 'string' },
  viewport: { type: 'string' },
} as const;

type Values = Record<string, string | boolean | undefined>;
type SessionFiles = ReturnType<typeof sessionPaths>;

const CALIBRATION_DIR = { type: 'string', default: '.corpus/calibration' } as const;
const COMPARE_DIR = { type: 'string', default: '.corpus/calibration-2' } as const;

const SCAN_COMMAND_FLAGS = {
  ...SCAN_FLAGS,
  out: { type: 'string', default: 'skimlint-report' },
  top: { type: 'string', default: '50' },
} as const;

const SAMPLE_FLAGS = {
  ...SCAN_FLAGS,
  dir: CALIBRATION_DIR,
  pairs: { type: 'string' },
  seed: { type: 'string' },
  force: { type: 'boolean', default: false },
} as const;

const FIT_FLAGS = {
  dir: CALIBRATION_DIR,
  model: { type: 'string', default: 'calibration/model.json' },
} as const;

const COMPARE_FLAGS = {
  ...SCAN_FLAGS,
  dir: COMPARE_DIR,
  against: { type: 'string', default: 'v1' },
  pairs: { type: 'string' },
  seed: { type: 'string' },
  force: { type: 'boolean', default: false },
  replay: { type: 'string' },
  'replay-n': { type: 'string', default: '15' },
} as const;

const EVAL_FLAGS = {
  dir: COMPARE_DIR,
  sets: { type: 'string', default: 'v1,v2' },
  norms: { type: 'string' },
  viewport: { type: 'string' },
  prev: { type: 'string' },
  'all-pairs': { type: 'boolean', default: false },
} as const;

const BASELINE_FLAGS = {
  model: { type: 'string' },
  out: { type: 'string', default: '.skimlint/baseline.json' },
} as const;

const CHECK_FLAGS = {
  model: { type: 'string' },
  baseline: { type: 'string', default: '.skimlint/baseline.json' },
  changed: { type: 'boolean', default: false },
  base: { type: 'string', default: 'HEAD' },
  tolerance: { type: 'string', default: '0.05' },
  format: { type: 'string', default: 'text' },
  ratchet: { type: 'boolean', default: false },
} as const;

const EXPLAIN_FLAGS = {
  model: { type: 'string' },
  'min-percentile': { type: 'string', default: '95' },
  top: { type: 'string', default: '10' },
} as const;

const LEVEL_ICON = { error: '✗', warning: '!', note: '·' } as const;

function listOption(value: string | boolean | undefined, fallback: string[]): string[] {
  return value ? String(value).split(',') : fallback;
}

function optionalNumber(value: string | undefined, fallback: number): number {
  return value ? Number(value) : fallback;
}

function scanOptions(values: Values, withModel: boolean): ScanOptions {
  const minLines = values['min-lines'] ? Number(values['min-lines']) : DEFAULT_SEGMENT.minLines;
  const viewport = values.viewport ? parseViewport(String(values.viewport)) : loadConfig().viewport;
  const options: ScanOptions = {
    ...DEFAULT_SCAN,
    extensions: listOption(values.ext, DEFAULT_SCAN.extensions),
    ignore: listOption(values.ignore, []),
    templates: Boolean(values.templates),
    segment: { ...DEFAULT_SEGMENT, minLines },
    viewport,
  };

  options.specs = specsFor(String(values.weights ?? DEFAULT_WEIGHTS));
  if (withModel && values.model) applyModel(options, String(values.model), Boolean(values.viewport));
  return options;
}

/** Score with a frozen model from `init` (version 2) or a fitted one from `calibrate fit` (version 1). */
function applyModel(options: ScanOptions, modelFile: string, viewportGiven: boolean): void {
  const { version } = JSON.parse(readFileSync(modelFile, 'utf8')) as { version: number };
  if (version === 2) {
    const shapeModel = loadShapeModel(modelFile);
    options.norms = shapeModel.norms;
    if (!viewportGiven) options.viewport = shapeModel.viewport;
    options.specs = specsOf(shapeModel);
    return;
  }

  const fittedModel = loadModel(modelFile);
  options.norms = fittedModel.norms;
  options.specs = specsFromModel(fittedModel);
}

function out(s: string) {
  process.stdout.write(s);
}

function fail(message: string): number {
  process.stderr.write(message);
  return 1;
}

function writeFileMakingDir(file: string, text: string): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

function modelFileFrom(model: string | undefined): string {
  return model ? resolve(model) : findModel(process.cwd());
}

function cmdScan(args: string[]): number {
  const { values, positionals } = parseArgs({ args, allowPositionals: true, options: SCAN_COMMAND_FLAGS });
  if (positionals.length === 0) return fail(USAGE);

  const top = Number(values.top);
  const result = scanPaths(positionals, scanOptions(values, true));
  const reportDir = resolve(values.out!);
  writeScanFiles(reportDir, result, top);

  out(scanSummary(result.meta, values.model));
  printWorstUnits(result.units.slice(0, Math.min(top, 15)));
  out(`\nreport: ${join(reportDir, 'report.html')}\n`);
  return 0;
}

function writeScanFiles(reportDir: string, result: ScanResult, top: number): void {
  const round = (_key: string, value: unknown) => {
    const isFraction = typeof value === 'number' && !Number.isInteger(value);
    return isFraction ? Math.round(value * 1e4) / 1e4 : value;
  };
  // z-scores are recomputable from `norms`; leave them and absolute paths out to keep the file small.
  const slim = (unit: UnitResult) => ({ ...unit, z: undefined, abs: undefined });
  const slimResult = { ...result, units: result.units.map(slim), data: result.data.map(slim) };

  mkdirSync(reportDir, { recursive: true });
  writeFileSync(join(reportDir, 'scan.json'), JSON.stringify(slimResult, round));
  writeFileSync(join(reportDir, 'report.html'), renderReport(result, { top, best: 12 }));
}

function scanSummary(meta: ScanResult['meta'], model: string | undefined): string {
  const counts = `${meta.files} files, ${meta.units} code units, ${meta.dataUnits} data units`;
  const seconds = (meta.millis / 1000).toFixed(1);
  const modelNote = model ? ` (model ${model})` : '';
  return `${counts}, ${meta.skipped.length} skipped, ${seconds}s${modelNote}\n\n`;
}

function printWorstUnits(units: UnitResult[]): void {
  for (const [i, unit] of units.entries()) {
    const rank = String(i + 1).padStart(3);
    const badness = unit.badness.toFixed(2).padStart(5);
    const location = `${unit.root}/${unit.path}:${unit.startLine}-${unit.endLine}`;
    const shape = `shape ${unit.shape.toFixed(2)} × ${unit.exposure.toFixed(2)}`;
    const why = unit.drivers.map((driver) => driver.key).join(', ');
    out(`${rank}  ${badness}  ${location}  (${shape}; ${unit.features.lines} lines; ${why})\n`);
  }
}

function hasRatings(ratingsFile: string): boolean {
  return existsSync(ratingsFile) && readRatings(ratingsFile).length > 0;
}

function readSession(file: string): Session {
  return JSON.parse(readFileSync(file, 'utf8')) as Session;
}

/** Writes a new session; with --force, also empties the old ratings (they no longer match). */
function saveSession(paths: SessionFiles, session: Session, force: boolean): void {
  writeFileMakingDir(paths.session, JSON.stringify(session));
  if (force && existsSync(paths.ratings)) writeFileSync(paths.ratings, '');
}

function sessionCounts(session: Session, pairCount: number): string {
  const total = session.items.length;
  const units = Object.keys(session.units).length;
  return `session: ${total} items (${pairCount} pairs + ${total - pairCount} repeats) over ${units} units\n`;
}

function cmdSample(args: string[]): number {
  const { values, positionals } = parseArgs({ args, allowPositionals: true, options: SAMPLE_FLAGS });
  if (positionals.length === 0) return fail(USAGE);

  const paths = sessionPaths(resolve(values.dir!));
  if (hasRatings(paths.ratings) && !values.force) {
    const why = 'pass --force to start a new session (the old ratings would no longer match)';
    return fail(`${paths.ratings} already has ratings; ${why}.\n`);
  }

  const scan = scanPaths(positionals, scanOptions(values, false));
  const session = sampleSession(scan, {
    ...DEFAULT_SAMPLE,
    pairs: optionalNumber(values.pairs, DEFAULT_SAMPLE.pairs),
    seed: optionalNumber(values.seed, DEFAULT_SAMPLE.seed),
  });
  saveSession(paths, session, values.force);

  printSampleSummary(session);
  out(`written: ${paths.session}\nnext: skimlint calibrate serve\n`);
  return 0;
}

function printSampleSummary(session: Session): void {
  const pairs = session.items.filter((item) => !item.repeatOf);
  const count = (matches: (item: Item) => boolean) => pairs.filter(matches).length;
  const views = ['normal', 'squint', 'blur'].map((view) => `${view} ${count((item) => item.view === view)}`);
  const crossLanguage = count((item) => item.kind === 'cross-lang');
  const wideGap = count((item) => item.gap === 'wide');
  const sizeFree = count((item) => item.size === 'free');

  const unitsPerRoot: Record<string, number> = {};
  for (const unit of Object.values(session.units)) {
    unitsPerRoot[unit.root] = (unitsPerRoot[unit.root] ?? 0) + 1;
  }
  const roots = Object.entries(unitsPerRoot).map(([root, units]) => `${root} ${units}`);

  out(sessionCounts(session, pairs.length));
  out(`  views: ${views.join(', ')}\n`);
  out(`  cross-language ${crossLanguage}, wide gap ${wideGap}, size-free ${sizeFree}\n`);
  out(`  units per repo: ${roots.join(', ')}\n`);
}

async function cmdServe(args: string[]): Promise<number> {
  const { values } = parseArgs({
    args,
    options: { dir: { type: 'string', default: '.corpus/calibration' }, port: { type: 'string', default: '4747' } },
  });
  // Loaded here because the rating page needs Shiki, which the scoring commands must not require.
  const { serve } = await import('./calibrate/server.js');
  const url = await serve(resolve(values.dir!), Number(values.port));
  out(`rating page: ${url}\nratings are saved as you go; stop with Ctrl+C and come back any time.\n`);
  return new Promise(() => {}); // run until interrupted
}

function pct(n: number) {
  return `${(100 * n).toFixed(0)}%`;
}

function cmdFit(args: string[]): number {
  const { values } = parseArgs({ args, options: FIT_FLAGS });
  const paths = sessionPaths(resolve(values.dir!));
  const report = fitSession(readSession(paths.session), readRatings(paths.ratings));
  const { fit } = report.model;
  if (fit.comparisons < 10) {
    return fail(`only ${fit.comparisons} usable comparisons; rate more pairs first.\n`);
  }

  printAgreement(fit);
  printFitDiagnostics(report);
  printWeightChanges(report.table);

  const modelFile = resolve(values.model!);
  writeFileMakingDir(modelFile, JSON.stringify(report.model, null, 2) + '\n');
  out(`\nmodel: ${modelFile}\nuse it: skimlint scan <paths> --model ${values.model}\n`);
  return 0;
}

function agreementRatio(agreement: Agreement): string {
  return agreement.pairs ? `${agreement.agree}/${agreement.pairs}` : 'n/a';
}

function printAgreement(fit: FitReport['model']['fit']): void {
  out(`comparisons: ${fit.comparisons} (left/right choices; "same" and skips are not used)\n`);
  out(`agreement with your choices:\n`);
  out(`  hand weights (before):     ${pct(fit.priorAccuracy)}\n`);
  out(`  fitted, cross-validated:   ${pct(fit.cvAccuracy)}   (λ = ${fit.lambda}; the honest number)\n`);
  out(`  fitted, on training pairs: ${pct(fit.trainAccuracy)}\n`);
  out(`  you vs yourself (repeats): ${agreementRatio(fit.selfConsistency)}   (the ceiling)\n`);
  out(`  squint/blur vs normal:     ${agreementRatio(fit.crossView)}   (does the shape alone carry it?)\n`);
}

function printFitDiagnostics(report: FitReport): void {
  out(`by view (fitted / hand):\n`);
  for (const [view, stats] of Object.entries(report.byView)) {
    const fitted = pct(stats.fitted / stats.n);
    const prior = pct(stats.prior / stats.n);
    out(`  ${view.padEnd(7)} ${stats.n} pairs: ${fitted} / ${prior}\n`);
  }

  const lambdas = report.lambdas.map((search) => `${search.lambda}→${pct(search.cv)}`);
  out(`λ search (cv): ${lambdas.join('  ')}\n`);
  if (Object.keys(report.missTags).length) {
    out(`tags on pairs the model gets wrong: ${JSON.stringify(report.missTags)}\n`);
  }
}

function printWeightChanges(table: FitReport['table']): void {
  const change = (row: FitReport['table'][number]) => Math.abs(row.fitted - row.prior);
  const largestFirst = [...table].sort((left, right) => change(right) - change(left));

  out(`\nweights (hand → fitted), largest change first:\n`);
  for (const row of largestFirst) {
    const prior = row.prior.toFixed(3).padStart(7);
    const fitted = row.fitted.toFixed(3).padStart(7);
    out(`  ${row.key.padEnd(20)} ${prior} → ${fitted}\n`);
  }
}

function cmdCompare(args: string[]): number {
  const { values, positionals } = parseArgs({ args, allowPositionals: true, options: COMPARE_FLAGS });
  if (positionals.length === 0) return fail(USAGE);

  const paths = sessionPaths(resolve(values.dir!));
  if (hasRatings(paths.ratings) && !values.force) {
    return fail(`${paths.ratings} already has ratings; pass --force to start a new session.\n`);
  }

  const options = scanOptions(values, true);
  const scan = scanPaths(positionals, options);
  const session = sampleCompare(scan, specsFor(values.against!), {
    ...DEFAULT_COMPARE,
    pairs: optionalNumber(values.pairs, DEFAULT_COMPARE.pairs),
    seed: optionalNumber(values.seed, DEFAULT_COMPARE.seed),
  });
  if (values.replay) addReplays(session, values.replay, Number(values['replay-n']));
  saveSession(paths, session, values.force);

  const weightSets = `${values.weights ?? DEFAULT_WEIGHTS} vs ${values.against}`;
  printCompareSummary(session, values.replay, weightSets, options.viewport);
  out(`written: ${paths.session}\nnext: skimlint calibrate serve --dir ${values.dir}\n`);
  return 0;
}

/** Re-ask decisive pairs from an earlier session, mirrored, spread through this one. */
function addReplays(session: Session, replayDir: string, limit: number): void {
  const previousPaths = sessionPaths(resolve(replayDir));
  const previous = readSession(previousPaths.session);
  const picked = decisivePairs(previous, readRatings(previousPaths.ratings)).slice(0, limit);

  picked.forEach((item, index) => {
    session.units[item.a] ??= previous.units[item.a];
    session.units[item.b] ??= previous.units[item.b];
    const position = Math.floor(((index + 0.5) / picked.length) * session.items.length);
    session.items.splice(position, 0, mirroredReplay(item));
  });
}

/** Pairs the rater picked a side on, the ones the weight sets disagreed on first. */
function decisivePairs(previous: Session, ratings: Rating[]): Item[] {
  const latest = latestChoices(ratings);
  const isDecisive = (item: Item) => !item.repeatOf && ['a', 'b'].includes(latest.get(item.id)?.choice ?? '');
  const disagreeFirst = (item: Item) => (item.purpose === 'disagree' ? 0 : 1);
  return previous.items.filter(isDecisive).sort((left, right) => disagreeFirst(left) - disagreeFirst(right));
}

function mirroredReplay(item: Item): Item {
  return {
    ...item,
    id: `r-${item.id}`,
    a: item.b,
    b: item.a,
    view: 'normal',
    purpose: 'replay',
    replayOf: item.id,
    repeatOf: undefined,
    repeatKind: undefined,
  };
}

function printCompareSummary(
  session: Session,
  replayDir: string | undefined,
  weightSets: string,
  viewport: Viewport,
): void {
  const pairs = session.items.filter((item) => !item.repeatOf && item.purpose !== 'replay');
  const replays = session.items.filter((item) => item.purpose === 'replay').length;
  const count = (matches: (item: Item) => boolean) => pairs.filter(matches).length;
  const disagree = count((item) => item.purpose === 'disagree');
  const narrow = count((item) => item.purpose === 'narrow');
  const squint = count((item) => item.view === 'squint');

  out(`  replays from ${replayDir ?? '-'}: ${replays}\n`);
  out(sessionCounts(session, pairs.length));
  out(`  ${weightSets} disagree on ${disagree}, narrow ${narrow}; squint ${squint}; `);
  out(`viewport ${viewport.cols}x${viewport.rows}\n`);
}

function cmdEval(args: string[]): number {
  const { values } = parseArgs({ args, options: EVAL_FLAGS });
  const paths = sessionPaths(resolve(values.dir!));
  const session = readSession(paths.session);
  const norms = values.norms ? readSession(values.norms).norms : session.norms;
  const viewport = values.viewport ? parseViewport(values.viewport) : loadConfig().viewport;
  const sets = Object.fromEntries(values.sets!.split(',').map((name) => [name, specsFor(name)]));

  // Cross-repo pairs measure the rater's view of the repo more than the shape;
  // left out unless --all-pairs.
  const sameRepoOnly = !values['all-pairs'];
  const rows = evaluate(session, readRatings(paths.ratings), sets, norms, viewport, sameRepoOnly);
  if (sameRepoOnly) out(`(same-repo pairs only; --all-pairs to include cross-repo)\n`);
  for (const row of rows) out(evalRowLine(row));

  if (values.prev) printReplayConsistency(session, values.prev, paths.ratings);
  return 0;
}

function tallies(groups: Record<string, { n: number; agree: number }>): string {
  return Object.entries(groups).map(([key, tally]) => `${key} ${tally.agree}/${tally.n}`).join(', ');
}

function evalRowLine(row: EvalRow): string {
  const score = `${row.agree}/${row.decisive} = ${pct(row.agree / (row.decisive || 1))}`;
  const breakdown = `by purpose: ${tallies(row.byPurpose)}   by view: ${tallies(row.byView)}`;
  const ties = `tie closeness ${row.tieRatio.toFixed(2)} (lower is better)`;
  return `${row.name.padEnd(4)} ${score}   ${breakdown}   ${ties}\n`;
}

/** Did the same pair get the same verdict with IDE colours as before? (Replays are mirrored.) */
function printReplayConsistency(session: Session, previousDir: string, ratingsFile: string): void {
  const before = latestChoices(readRatings(sessionPaths(resolve(previousDir)).ratings));
  const now = latestChoices(readRatings(ratingsFile));
  let rerated = 0;
  let same = 0;
  let toTie = 0;

  for (const item of session.items.filter((candidate) => candidate.replayOf)) {
    const earlier = before.get(item.replayOf!)?.choice;
    const current = now.get(item.id)?.choice;
    const unrated = !earlier || !current || current === 'skip';
    if (unrated) continue;

    rerated++;
    if (current === 'same') toTie++;
    else if ((current === 'a' ? 'b' : 'a') === earlier) same++;
  }

  const flipped = rerated - same - toTie;
  out(`replays: ${rerated} re-rated; same verdict ${same}, now "same" ${toTie}, flipped ${flipped}\n`);
}

function cmdInit(args: string[]): number {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: { ...SCAN_FLAGS, out: { type: 'string', default: '.skimlint/model.json' } },
  });
  if (positionals.length === 0) {
    process.stderr.write('skimlint init <path...>: the code the norms and thresholds are taken from (e.g. the repo itself)\n');
    return 1;
  }
  const opt = scanOptions(values, true);
  const scan = scanPaths(positionals, opt);
  const model = buildModel(scan, String(values.weights ?? DEFAULT_WEIGHTS), opt.viewport);
  const file = resolve(values.out!);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(model, null, 1) + '\n');
  out(`model: ${file}\n  weights ${model.weightsName}, viewport ${model.viewport.cols}x${model.viewport.rows}, from ${scan.meta.files} files / ${scan.meta.units} units\n`);
  out(`  thresholds: info (p95) ${model.thresholds.info.toFixed(2)}, warning (p99) ${model.thresholds.warning.toFixed(2)}\n`);
  return 0;
}

function repoRoot(): string {
  try {
    return execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return process.cwd();
  }
}

function cmdBaseline(args: string[]): number {
  const { values, positionals } = parseArgs({ args, allowPositionals: true, options: BASELINE_FLAGS });
  const root = repoRoot();
  const modelFile = modelFileFrom(values.model);
  const baseline = buildBaseline(root, filesInScope(root, positionals, null), loadShapeModel(modelFile));

  const file = resolve(values.out!);
  writeFileMakingDir(file, JSON.stringify(baseline, null, 1) + '\n');
  const fileCount = Object.keys(baseline.files).length;
  out(`baseline: ${file} (${fileCount} files, model ${relative(process.cwd(), modelFile)})\n`);
  return 0;
}

function buildBaseline(root: string, files: string[], model: ShapeModel): Baseline {
  const createdAt = new Date().toISOString();
  const baseline: Baseline = { version: 1, createdAt, weightsName: model.weightsName, files: {} };
  for (const abs of files) {
    const rel = relative(root, abs);
    const score = scoreFile(abs, rel, model);
    if (score) baseline.files[rel] = toBaselineEntry(score);
  }
  return baseline;
}

function cmdCheck(args: string[]): number {
  const { values, positionals } = parseArgs({ args, allowPositionals: true, options: CHECK_FLAGS });
  const root = repoRoot();
  const model = loadShapeModel(modelFileFrom(values.model));
  const baselineFile = resolve(values.baseline!);
  const baseline = readBaseline(baselineFile);
  const files = filesInScope(root, positionals, values.changed ? values.base! : null);
  const result = check(root, files, model, baseline, Number(values.tolerance));

  if (values.ratchet && baseline) ratchetBaseline(baselineFile, baseline, result.improved);
  if (values.format === 'json') out(checkJson(result));
  else if (values.format === 'sarif') out(JSON.stringify(toSarif(result), null, 1) + '\n');
  else printCheckText(result, baseline !== null, values.ratchet);
  return result.failed ? 1 : 0;
}

function readBaseline(file: string): Baseline | null {
  return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as Baseline) : null;
}

/** Lowers the baseline to the new burden of each file that improved. */
function ratchetBaseline(baselineFile: string, baseline: Baseline, improved: FileScore[]): void {
  if (improved.length === 0) return;
  for (const score of improved) baseline.files[score.path] = toBaselineEntry(score);
  writeFileSync(baselineFile, JSON.stringify(baseline, null, 1) + '\n');
}

function checkJson(result: CheckResult): string {
  // Improved files are listed by path and burden only.
  const slimImproved = (key: string, value: unknown) => {
    if (key !== 'improved') return value;
    return (value as FileScore[]).map((score) => ({ path: score.path, burden: score.burden }));
  };
  return JSON.stringify(result, slimImproved, 1) + '\n';
}

function printCheckText(result: CheckResult, hasBaseline: boolean, ratchet: boolean): void {
  for (const finding of result.findings.sort((left, right) => left.level.localeCompare(right.level))) {
    const line = finding.startLine ? `:${finding.startLine}` : '';
    out(`${LEVEL_ICON[finding.level]} ${finding.path}${line}  ${finding.message}\n`);
  }

  const levelCount = (level: CheckFinding['level']) => {
    return result.findings.filter((finding) => finding.level === level).length;
  };
  const scope = hasBaseline ? '' : ' (no baseline: new-file rules only)';
  const errors = levelCount('error');
  const warnings = levelCount('warning');
  const notes = levelCount('note');
  const counts = `${errors} errors, ${warnings} warnings, ${notes} notes`;
  out(`\n${result.files} files checked${scope}; ${counts}`);
  out(`${improvedNote(result.improved.length, ratchet)}\n`);
}

function improvedNote(improvedCount: number, ratchet: boolean): string {
  if (improvedCount === 0) return '';
  const hint = ratchet ? ' (baseline lowered)' : ' (--ratchet to lower the baseline)';
  return `; ${improvedCount} improved${hint}`;
}

function cmdExplain(args: string[]): number {
  const { values, positionals } = parseArgs({ args, allowPositionals: true, options: EXPLAIN_FLAGS });
  const minPercentile = values['min-percentile']!;

  const root = repoRoot();
  const model = loadShapeModel(modelFileFrom(values.model));
  const files = filesInScope(root, positionals, null);
  const explain = (abs: string) => explainFile(abs, model, relative(root, abs), Number(minPercentile));
  const findings = files.flatMap(explain);
  findings.sort((left, right) => right.badness - left.badness);
  const worst = findings.slice(0, Number(values.top));

  const scope = `above the ${minPercentile}th percentile in ${files.length} file(s)`;
  if (worst.length === 0) {
    out(`skimlint: nothing ${scope}.\n`);
    return 0;
  }

  const shown = findings.length > worst.length ? `; worst ${worst.length}` : '';
  const viewport = `${model.viewport.cols}x${model.viewport.rows}`;
  out(`skimlint: ${findings.length} function(s) ${scope}${shown} (viewport ${viewport}):\n`);
  out(worst.map(formatFinding).join('\n') + '\n');
  return 0;
}

/**
 * Claude Code PostToolUse hook: after Edit/MultiEdit/Write, score the edited file against its git HEAD
 * version and, if the edit added or worsened a hard-to-scan function, hand the agent a refactoring note.
 * Never fails the tool call; set SKIMLINT_HOOK=off to disable.
 */
function cmdHook(): number {
  if (process.env.SKIMLINT_HOOK === 'off') return 0;
  let input: { tool_input?: { file_path?: string }; cwd?: string };
  try {
    input = JSON.parse(readFileSync(0, 'utf8'));
  } catch {
    return 0;
  }
  const file = input.tool_input?.file_path;
  if (!file) return 0;
  const abs = resolve(input.cwd ?? process.cwd(), file);
  const ext = abs.split('.').pop()?.toLowerCase() ?? '';
  if (!DEFAULT_SCAN.extensions.includes(ext) || /\.(blade|twig)\./.test(abs) || !existsSync(abs)) return 0;
  try {
    const model = loadShapeModel(findModel(dirname(abs)));
    const findings = reviewEdit(abs, model, previousVersion(abs), relative(input.cwd ?? process.cwd(), abs));
    if (findings.length === 0) return 0;
    out(JSON.stringify({ decision: 'block', reason: agentMessage(findings, model) }) + '\n');
  } catch (e) {
    process.stderr.write(`skimlint hook: ${String(e)}\n`);
  }
  return 0;
}

async function main(argv: string[]): Promise<number> {
  const [cmd, sub, ...rest] = argv;
  if (cmd === 'scan') return cmdScan(argv.slice(1));
  if (cmd === 'init') return cmdInit(argv.slice(1));
  if (cmd === 'explain') return cmdExplain(argv.slice(1));
  if (cmd === 'hook') return cmdHook();
  if (cmd === 'baseline') return cmdBaseline(argv.slice(1));
  if (cmd === 'check') return cmdCheck(argv.slice(1));
  if (cmd === 'calibrate' && sub === 'sample') return cmdSample(rest);
  if (cmd === 'calibrate' && sub === 'serve') return cmdServe(rest);
  if (cmd === 'calibrate' && sub === 'fit') return cmdFit(rest);
  if (cmd === 'calibrate' && sub === 'compare') return cmdCompare(rest);
  if (cmd === 'calibrate' && sub === 'eval') return cmdEval(rest);
  // Study and corpus commands load lazily: the hook and the editor never need them.
  if (cmd === 'study') return (await import('./study/study-cli.js')).cmdStudy(argv.slice(1));
  if (cmd === 'corpus') return (await import('./study/corpus-cli.js')).cmdCorpus(argv.slice(1));
  out(USAGE);
  return cmd === undefined || cmd === '--help' || cmd === '-h' ? 0 : 1;
}

main(process.argv.slice(2)).then((code) => (process.exitCode = code));
