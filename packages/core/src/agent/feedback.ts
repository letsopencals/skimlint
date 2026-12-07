import { execFileSync } from 'node:child_process';
import { readFileSync, realpathSync } from 'node:fs';
import { dirname, relative } from 'node:path';
import { scoreFile, type FileScore } from '../check/check.js';
import { explain, isWorthMentioning, typical } from '../lsp/explain.js';
import { type ShapeModel, percentileOf } from '../model/model.js';

/** What to do about each driver: concrete refactoring moves, phrased for an agent. */
export const HINTS: Record<string, string> = {
  para_max: 'split the long block into steps separated by blank lines, or extract named helpers',
  para_p50: 'break long paragraphs into smaller steps, one idea each',
  monolith_share: 'separate the logical steps with blank lines or extract them into helpers',
  overblank: 'remove blank lines between closely related one-liners; keep blank lines only between steps',
  blank_ratio: 'remove blank lines that do not separate steps',
  depth_max: 'flatten nesting with guard clauses / early returns, or extract the inner block',
  depth_mean: 'flatten nesting with guard clauses / early returns, or extract the inner block',
  jaggedness: 'reduce in-and-out indentation: early returns, extract nested blocks',
  deep_share: 'extract deeply nested blocks into well-named functions',
  ink_p90: 'make dense lines lighter: one operation per line, name intermediate values',
  runs_p90: 'split busy lines; name intermediate values',
  symbol_ratio: 'reduce symbol-heavy expressions; name intermediate values',
  inline_nesting_max: 'unnest call chains like f(g(h(x))): assign intermediate results to named variables',
  len_p95: 'wrap long lines to fit the viewport width',
  len_std: 'even out line lengths: wrap long lines, keep a calm right edge',
  long_share: 'wrap lines to fit the viewport width (break arguments, conditions and chains onto lines)',
  overflow_rows: 'make the function fit one screen: extract steps into named helpers',
  cascade_run_max: 'replace the ternary/boolean ladder with if / else-if, a lookup map, or named booleans',
  chain_run_max: 'break the long chain into named intermediate steps',
  inline_ternary_max: 'replace nested inline ternaries with if / else-if or a lookup map',
  logic_per_line: 'name the conditions: assign parts of && / || / ?? expressions to well-named booleans',
  shape_entropy: 'make the code more regular: group similar statements together and keep a consistent pattern',
  short_word_share: 'use descriptive names instead of 1–2 letter abbreviations',
  vocab_richness: 'reduce the number of things in play: extract a helper that owns part of the state',
  name_len_mean: 'shorten overly long names where context makes them clear',
};

export interface UnitFinding {
  path: string;
  startLine: number;
  endLine: number;
  header: string;
  badness: number;
  percentile: number;
  status: 'new' | 'worse' | 'existing';
  before?: number;
  reasons: string[];
  hints: string[];
}

function describe(f: FileScore, u: FileScore['units'][number], model: ShapeModel, status: UnitFinding['status'], before?: number): UnitFinding {
  const drivers = u.drivers.filter((d) => isWorthMentioning(d.key, u.features)).slice(0, 3);
  return {
    path: f.path,
    startLine: u.start + 1,
    endLine: u.end,
    header: u.header,
    badness: u.badness,
    percentile: percentileOf(model, u.badness),
    status,
    before,
    reasons: drivers.map((d) => `${explain(d.key, u.features, model.viewport)} (${typical(d.key, model.norms)})`),
    hints: [...new Set(drivers.map((d) => HINTS[d.key]).filter(Boolean))],
  };
}

const quantile = (model: ShapeModel, q: number) => model.quantiles.find((x) => x.q === q)?.badness ?? model.thresholds.info;

/** The file as committed in git HEAD, or null (untracked, new, or not a git repo). */
export function previousVersion(abs: string): string | null {
  try {
    // Real paths on both sides: git reports resolved paths (macOS /var → /private/var, symlinked checkouts).
    const real = realpathSync(abs);
    const root = realpathSync(execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd: dirname(real), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim());
    return execFileSync('git', ['show', `HEAD:${relative(root, real)}`], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 32 * 1024 * 1024 });
  } catch {
    return null;
  }
}

/**
 * What an edit did to the file's shape: units that are new and hard to scan (≥ p95), and units that got
 * clearly worse (Δ ≥ half the p95 badness) and are now in the worst 10%. Untouched legacy units are ignored.
 */
export function reviewEdit(abs: string, model: ShapeModel, before: string | null, rel = abs): UnitFinding[] {
  const now = scoreFile(abs, rel, model);
  if (!now) return [];

  const previous = before === null ? null : scoreFile(abs, rel, model, before);
  const badnessBefore = new Map((previous?.units ?? []).map((unit) => [unit.key, unit.badness]));
  const findings: UnitFinding[] = [];
  for (const unit of now.units) {
    if (unit.kind !== 'code') continue;

    const finding = editFinding(now, unit, model, badnessBefore.get(unit.key));
    if (finding) findings.push(finding);
  }
  return findings.sort(worstFirst);
}

/** A unit the edit made new and hard to scan, or clearly worse and now in the worst 10%; else null. */
function editFinding(file: FileScore, unit: FileUnit, model: ShapeModel, was?: number): UnitFinding | null {
  if (was === undefined) {
    const isHard = unit.badness >= model.thresholds.info;
    return isHard ? describe(file, unit, model, 'new') : null;
  }

  // Half of the model's p95 badness: a jump that size is visible, whatever norms the model was built on.
  const gotClearlyWorse = unit.badness - was >= 0.5 * model.thresholds.info;
  const isInWorstTenth = unit.badness >= quantile(model, 0.9);
  return gotClearlyWorse && isInWorstTenth ? describe(file, unit, model, 'worse', was) : null;
}

type FileUnit = FileScore['units'][number];

const worstFirst = (first: UnitFinding, second: UnitFinding) => second.badness - first.badness;

/** The hardest-to-scan units of a file, regardless of history (for `explain` and the review command). */
export function explainFile(abs: string, model: ShapeModel, rel: string, minPercentile = 95): UnitFinding[] {
  const f = scoreFile(abs, rel, model, readFileSync(abs, 'utf8'));
  if (!f) return [];
  return f.units
    .filter((u) => u.kind === 'code' && percentileOf(model, u.badness) >= minPercentile)
    .map((u) => describe(f, u, model, 'existing'))
    .sort((a, b) => b.badness - a.badness);
}

export function formatFinding(x: UnitFinding): string {
  const status = x.status === 'new' ? 'new' : x.status === 'worse' ? `got worse: ${x.before!.toFixed(2)} → ${x.badness.toFixed(2)}` : `badness ${x.badness.toFixed(2)}`;
  const lines = [
    `- ${x.path}:${x.startLine}-${x.endLine} \`${x.header.slice(0, 90)}\` — harder to scan than ${x.percentile.toFixed(1)}% of functions (${status})`,
    ...x.reasons.map((r) => `    · ${r}`),
  ];
  if (x.hints.length) lines.push(`    → ${x.hints.join('; ')}`);
  return lines.join('\n');
}

/** The message the hook hands to the agent. */
export function agentMessage(findings: UnitFinding[], model: ShapeModel): string {
  return [
    `skimlint: this edit left code that is hard for a human to scan (reader's viewport ${model.viewport.cols}×${model.viewport.rows}):`,
    ...findings.map(formatFinding),
    '',
    'Refactor these functions for readability without changing behaviour (see the readable-code skill), then continue with the task.',
    'If a finding is not worth fixing here (generated code, a deliberate data table), say so briefly and continue.',
  ].join('\n');
}
