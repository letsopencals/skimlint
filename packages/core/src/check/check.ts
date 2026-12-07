import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, relative, resolve } from 'node:path';
import { type ShapeModel, specsOf, percentileOf } from '../model/model.js';
import { DEFAULT_SEGMENT } from '../segment/units.js';
import { type ScoredUnit, scoreText } from '../scan/scan.js';
import { DEFAULT_EXTENSIONS, TEMPLATE, walk, type WalkOptions } from '../scan/walk.js';

export interface FileScore {
  path: string;
  /** Reading burden: sum of positive badness of code units. */
  burden: number;
  units: (ScoredUnit & { key: string; header: string; percentile: number })[];
}

/** A unit's identity across edits: its header text and its occurrence among equal headers in the file. */
function unitKeys(lines: string[], units: ScoredUnit[]) {
  const seen = new Map<string, number>();
  return units.map((u) => {
    const header = (lines[u.start] ?? '').trim();
    const n = seen.get(header) ?? 0;
    seen.set(header, n + 1);
    return { header, key: `${header}#${n}` };
  });
}

export function scoreFile(abs: string, rel: string, model: ShapeModel, text = readFileSync(abs, 'utf8')): FileScore | null {
  const res = scoreText(text, { segment: DEFAULT_SEGMENT, viewport: model.viewport, specs: specsOf(model), norms: model.norms });
  if (res.skipped) return null;
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const keys = unitKeys(lines, res.units);
  const units = res.units.map((u, i) => ({ ...u, ...keys[i], percentile: percentileOf(model, u.badness) }));
  return { path: rel, burden: units.filter((u) => u.kind === 'code').reduce((s, u) => s + Math.max(0, u.badness), 0), units };
}

export interface Baseline {
  version: 1;
  createdAt: string;
  weightsName: string;
  files: Record<string, { burden: number; units: Record<string, number> }>;
}

export function toBaselineEntry(f: FileScore) {
  return {
    burden: Math.round(f.burden * 1e4) / 1e4,
    units: Object.fromEntries(f.units.filter((u) => u.kind === 'code' && u.badness > 0).map((u) => [u.key, Math.round(u.badness * 1e4) / 1e4])),
  };
}

const SOURCE_WALK: WalkOptions = { extensions: DEFAULT_EXTENSIONS, ignore: [], templates: false };

/** A source file `check` can score: a known extension, not a template, and still on disk. */
function isCheckable(path: string): boolean {
  const known = DEFAULT_EXTENSIONS.includes(extname(path).slice(1).toLowerCase());
  return known && !TEMPLATE.test(path) && existsSync(path);
}

function gitLines(root: string, args: string[]): string[] {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean);
}

/** Files added, copied, modified or renamed against `base`, plus untracked ones. */
function changedFiles(root: string, base: string): string[] {
  const changed = new Set([
    ...gitLines(root, ['diff', '--name-only', '--diff-filter=ACMR', base]),
    ...gitLines(root, ['ls-files', '--others', '--exclude-standard']),
  ]);
  return [...changed].map((path) => join(root, path)).filter(isCheckable);
}

/** Files to look at: explicit paths (files or folders), or the files changed against a git base. */
export function filesInScope(root: string, paths: string[], changedBase: string | null): string[] {
  if (changedBase !== null) return changedFiles(root, changedBase);

  const files: string[] = [];
  for (const path of paths.length ? paths : ['.']) {
    const abs = resolve(root, path);
    if (statSync(abs).isDirectory()) files.push(...walk(abs, SOURCE_WALK));
    else if (isCheckable(abs)) files.push(abs);
  }
  return files;
}

export interface CheckFinding {
  path: string;
  kind: 'regression' | 'new-file' | 'hotspot';
  message: string;
  startLine?: number;
  endLine?: number;
  level: 'error' | 'warning' | 'note';
}

export interface CheckResult {
  files: number;
  findings: CheckFinding[];
  /** Files whose burden went down: the ratchet may lower their baseline. */
  improved: FileScore[];
  failed: boolean;
}

/**
 * The ratchet: a file in the baseline may not get worse than its recorded burden (beyond a tolerance);
 * a new file may not contain a unit above the warning threshold. Units above the thresholds are reported
 * as hotspots either way.
 */
type BaselineEntry = Baseline['files'][string];
type FileUnit = FileScore['units'][number];

/** A file over its baseline burden, naming the (up to three) units that got the most worse. */
function regressionFinding(rel: string, file: FileScore, base: BaselineEntry, slack: number): CheckFinding {
  const before = (unit: FileUnit) => base.units[unit.key] ?? 0;
  const worse = file.units
    .filter((unit) => unit.kind === 'code' && unit.badness > before(unit) + slack)
    .sort((left, right) => right.badness - before(right) - (left.badness - before(left)));

  const changes = worse.slice(0, 3).map((unit) => {
    return `${unit.header.slice(0, 60)} (${before(unit).toFixed(2)} → ${unit.badness.toFixed(2)})`;
  });
  const detail = worse.length ? `; worse: ${changes.join('; ')}` : '';

  return {
    path: rel,
    kind: 'regression',
    level: 'error',
    message: `shape burden ${base.burden.toFixed(2)} → ${file.burden.toFixed(2)}${detail}`,
    startLine: worse[0] ? worse[0].start + 1 : undefined,
    endLine: worse[0]?.end,
  };
}

function hotspotLevel(badness: number, model: ShapeModel, isNew: boolean): CheckFinding['level'] {
  if (badness >= model.thresholds.warning) return isNew ? 'error' : 'warning';
  return 'note';
}

function hotspotMessage(unit: FileUnit): string {
  const shape = `shape ${unit.shape.toFixed(2)} × ${unit.exposure.toFixed(2)}`;
  const score = `badness ${unit.badness.toFixed(2)} (p${unit.percentile.toFixed(1)}; ${shape})`;
  const drivers = unit.drivers.map((driver) => driver.key).join(', ');
  return `${unit.header.slice(0, 80)}: ${score} [${drivers}]`;
}

/** Code units above the info threshold; in a file new to the baseline, one above warning is an error. */
function hotspotFindings(rel: string, file: FileScore, model: ShapeModel, isNew: boolean): CheckFinding[] {
  const findings: CheckFinding[] = [];
  for (const unit of file.units) {
    if (unit.kind !== 'code' || unit.badness < model.thresholds.info) continue;
    const level = hotspotLevel(unit.badness, model, isNew);
    findings.push({
      path: rel,
      kind: isNew && level === 'error' ? 'new-file' : 'hotspot',
      level,
      message: hotspotMessage(unit),
      startLine: unit.start + 1,
      endLine: unit.end,
    });
  }
  return findings;
}

/**
 * The smallest change in burden the ratchet reacts to: a quarter of the model's p95 badness, so it scales with
 * whatever norms the model was built on.
 */
export function ratchetSlack(model: ShapeModel): number {
  return 0.25 * model.thresholds.info;
}

export function check(root: string, files: string[], model: ShapeModel, baseline: Baseline | null, tolerance: number): CheckResult {
  const findings: CheckFinding[] = [];
  const improved: FileScore[] = [];
  let scored = 0;

  for (const abs of files) {
    const rel = relative(root, abs);
    const file = scoreFile(abs, rel, model);
    if (!file) continue;
    scored++;

    const base = baseline?.files[rel];
    if (base) {
      const slack = ratchetSlack(model);
      const limit = base.burden * (1 + tolerance) + slack;
      if (file.burden > limit) findings.push(regressionFinding(rel, file, base, slack));
      else if (file.burden < base.burden - slack) improved.push(file);
    }
    findings.push(...hotspotFindings(rel, file, model, !base));
  }

  return { files: scored, findings, improved, failed: findings.some((finding) => finding.level === 'error') };
}

/** Minimal SARIF 2.1.0 for GitHub code scanning and other annotators. */
export function toSarif(r: CheckResult): object {
  return {
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
    version: '2.1.0',
    runs: [
      {
        tool: { driver: { name: 'skimlint', informationUri: 'https://github.com/', rules: [
          { id: 'regression', shortDescription: { text: 'A file got harder to scan than its baseline' } },
          { id: 'new-file', shortDescription: { text: 'A new file has a unit above the warning threshold' } },
          { id: 'hotspot', shortDescription: { text: 'A unit is among the hardest to scan in the corpus' } },
        ] } },
        results: r.findings.map((f) => ({
          ruleId: f.kind,
          level: f.level,
          message: { text: f.message },
          locations: [{ physicalLocation: { artifactLocation: { uri: f.path }, region: f.startLine ? { startLine: f.startLine, endLine: f.endLine ?? f.startLine } : undefined } }],
        })),
      },
    ],
  };
}
