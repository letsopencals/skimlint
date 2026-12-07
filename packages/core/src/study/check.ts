import type { ShapeModel } from '../model/model.js';
import { percentileOf } from '../model/model.js';
import type { CorpusUnit, Profile, Vote } from './types.js';
import { unitPoint } from './votes.js';

export type Verdict = 'clean' | 'flagged' | 'rejected';

/** Reading-time floor for one vote: a fixed glance plus a little per line of the two units. */
export const FLOOR_BASE_MS = 1000;
export const FLOOR_PER_LINE_MS = 40;
/** Check pairs count only when the current model puts the two units this many percentile points apart. */
export const CHECK_GAP = 40;

export interface RaterStats {
  votes: number;
  /** Decisive answers and how many picked the left unit; p is the two-sided binomial test against 50%. */
  sides: { decisive: number; left: number; p: number };
  /** Mirrored repeats: answered pairs and how many picked the same unit (or "same" both times). */
  repeats: { pairs: number; agree: number; unknown: number; notMirrored: number };
  /** Wide-gap check pairs: answered, and how many went the way the model's gap points; p tests "wrong" above chance. */
  checks: { n: number; expected: number; p: number };
  /** Median answer time, median floor, and the median of time ÷ floor. */
  speed: { medianMs: number; medianFloorMs: number; medianRatio: number };
  /** Fastest pace over any 20 consecutive answers, and the longest run with no gap of 2 minutes or more. */
  pace: { maxPerMinute: number; longestRunMinutes: number; msSpread: number };
  ties: { n: number; share: number };
  /** Answers given before the pair was served, and answers whose `ms` exceeds the served → answered time. */
  timing: { forged: number; overlong: number; future: number };
}

export interface RaterReport {
  rater: string;
  verdict: Verdict;
  reasons: string[];
  /** The validation errors behind an "invalid lines" reason. */
  errors: string[];
  stats: RaterStats;
}

export interface CheckReport {
  verdict: Verdict;
  raters: RaterReport[];
  /** Problems not tied to a valid rater directory (a bad path, a broken corpus). */
  errors: string[];
}

const median = (xs: number[]) => {
  if (xs.length === 0) return 0;
  const sorted = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

function logChoose(n: number, k: number): number {
  let sum = 0;
  for (let i = 1; i <= k; i++) sum += Math.log((n - k + i) / i);
  return sum;
}

/** P(X ≥ k) for X ~ Binomial(n, 1/2). */
export function upperTail(n: number, k: number): number {
  if (k <= 0) return 1;
  let p = 0;
  for (let i = k; i <= n; i++) p += Math.exp(logChoose(n, i) - n * Math.LN2);
  return Math.min(1, p);
}

/** Two-sided binomial test of k successes in n against 1/2. */
export function binomialTwoSided(n: number, k: number): number {
  if (n === 0) return 1;
  return Math.min(1, 2 * upperTail(n, Math.max(k, n - k)));
}

const time = (iso: string) => Date.parse(iso);

function sideStats(votes: Vote[]): RaterStats['sides'] {
  const decisive = votes.filter((vote) => vote.choice === 'a' || vote.choice === 'b');
  const left = decisive.filter((vote) => vote.choice === 'a').length;
  return { decisive: decisive.length, left, p: binomialTwoSided(decisive.length, left) };
}

/** The unit picked, or "same"; undefined for a skip. */
function picked(vote: Vote): string | undefined {
  if (vote.choice === 'a') return vote.a;
  if (vote.choice === 'b') return vote.b;
  return vote.choice === 'same' ? 'same' : undefined;
}

function repeatStats(votes: Vote[]): RaterStats['repeats'] {
  const bySeq = new Map(votes.map((vote) => [vote.seq, vote]));
  const stats = { pairs: 0, agree: 0, unknown: 0, notMirrored: 0 };
  for (const repeat of votes.filter((vote) => vote.kind === 'repeat')) {
    const original = bySeq.get(repeat.repeatOf!);
    if (!original || original.seq >= repeat.seq) {
      stats.unknown++;
      continue;
    }
    if (original.a !== repeat.b || original.b !== repeat.a) stats.notMirrored++;
    const first = picked(original);
    const again = picked(repeat);
    if (first === undefined || again === undefined) continue;
    stats.pairs++;
    if (first === again) stats.agree++;
  }
  return stats;
}

/** The unit the model clearly prefers (lower badness, at least CHECK_GAP percentile points apart). */
function clearlyBetter(vote: Vote, units: Map<string, CorpusUnit>, model: ShapeModel): string | undefined {
  const left = percentileOf(model, unitPoint(units.get(vote.a)!, model).badness);
  const right = percentileOf(model, unitPoint(units.get(vote.b)!, model).badness);
  if (Math.abs(left - right) < CHECK_GAP) return undefined;
  return left < right ? vote.a : vote.b;
}

function checkStats(votes: Vote[], units: Map<string, CorpusUnit>, model: ShapeModel): RaterStats['checks'] {
  let n = 0;
  let expected = 0;
  for (const vote of votes.filter((v) => v.kind === 'check' && (v.choice === 'a' || v.choice === 'b'))) {
    const better = clearlyBetter(vote, units, model);
    if (!better) continue;
    n++;
    if (picked(vote) === better) expected++;
  }
  return { n, expected, p: upperTail(n, n - expected) };
}

const unitLines = (unit: CorpusUnit | undefined) => (unit ? unit.endLine - unit.startLine + 1 : 0);

export function readingFloorMs(lines: number): number {
  return FLOOR_BASE_MS + FLOOR_PER_LINE_MS * lines;
}

function speedStats(votes: Vote[], units: Map<string, CorpusUnit>): RaterStats['speed'] {
  const answered = votes.filter((vote) => vote.choice !== 'skip');
  const floors = answered.map((vote) => readingFloorMs(unitLines(units.get(vote.a)) + unitLines(units.get(vote.b))));
  return {
    medianMs: median(answered.map((vote) => vote.ms)),
    medianFloorMs: median(floors),
    medianRatio: median(answered.map((vote, i) => vote.ms / floors[i])),
  };
}

const WINDOW = 20;
const PAUSE_MS = 2 * 60_000;

function paceStats(votes: Vote[]): RaterStats['pace'] {
  const times = votes.map((vote) => time(vote.at)).sort((a, b) => a - b);
  let maxPerMinute = 0;
  for (let i = 0; i + WINDOW - 1 < times.length; i++) {
    const minutes = Math.max((times[i + WINDOW - 1] - times[i]) / 60_000, 1 / 60);
    maxPerMinute = Math.max(maxPerMinute, (WINDOW - 1) / minutes);
  }
  let longest = 0;
  let runStart = times[0] ?? 0;
  for (let i = 1; i < times.length; i++) {
    if (times[i] - times[i - 1] >= PAUSE_MS) runStart = times[i];
    longest = Math.max(longest, times[i] - runStart);
  }
  const ms = votes.map((vote) => vote.ms);
  const mean = ms.reduce((a, b) => a + b, 0) / (ms.length || 1);
  const sd = Math.sqrt(ms.reduce((a, b) => a + (b - mean) ** 2, 0) / (ms.length || 1));
  return { maxPerMinute, longestRunMinutes: longest / 60_000, msSpread: mean > 0 ? sd / mean : 0 };
}

const CLOCK_SLACK_MS = 5000;

function timingStats(votes: Vote[], now: number): RaterStats['timing'] {
  const stats = { forged: 0, overlong: 0, future: 0 };
  for (const vote of votes) {
    if (time(vote.at) > now + 10 * 60_000) stats.future++;
    if (!vote.servedAt) continue;
    const elapsed = time(vote.at) - time(vote.servedAt);
    if (elapsed < 0) stats.forged++;
    else if (vote.ms > elapsed + CLOCK_SLACK_MS) stats.overlong++;
  }
  return stats;
}

export function raterStats(votes: Vote[], units: Map<string, CorpusUnit>, model: ShapeModel, now = Date.now()): RaterStats {
  const answered = votes.filter((vote) => vote.choice !== 'skip');
  const tieCount = answered.filter((vote) => vote.choice === 'same').length;
  return {
    votes: votes.length,
    sides: sideStats(votes),
    repeats: repeatStats(votes),
    checks: checkStats(votes, units, model),
    speed: speedStats(votes, units),
    pace: paceStats(votes),
    ties: { n: tieCount, share: answered.length ? tieCount / answered.length : 0 },
    timing: timingStats(votes, now),
  };
}

const pct = (x: number) => `${Math.round(100 * x)}%`;

/** Patterns no reader produces: these reject the batch. */
function rejectReasons(s: RaterStats): string[] {
  const reasons: string[] = [];
  const leftShare = s.sides.decisive ? s.sides.left / s.sides.decisive : 0.5;
  if (s.timing.forged > 0) reasons.push(`${s.timing.forged} answers are timed before their pair was served`);
  if (s.sides.decisive >= 20 && Math.abs(leftShare - 0.5) >= 0.45) reasons.push(`picked the left side ${pct(leftShare)} of ${s.sides.decisive} times`);
  if (s.votes >= 10 && s.speed.medianRatio < 0.25) reasons.push(`median answer ${Math.round(s.speed.medianMs)} ms, under a quarter of the reading floor`);
  return reasons;
}

/** Self-inconsistency or unusual pace: a maintainer looks before the batch counts. */
function flagReasons(s: RaterStats): string[] {
  const reasons: string[] = [];
  const leftShare = s.sides.decisive ? s.sides.left / s.sides.decisive : 0.5;
  if (s.sides.p < 0.01 && Math.abs(leftShare - 0.5) >= 0.1) reasons.push(`side bias: left ${pct(leftShare)} of ${s.sides.decisive} (p = ${s.sides.p.toPrecision(2)})`);
  if (s.repeats.pairs >= 5 && s.repeats.agree / s.repeats.pairs < 0.6) reasons.push(`mirrored repeats agree ${s.repeats.agree}/${s.repeats.pairs}`);
  if (s.repeats.unknown > 0) reasons.push(`${s.repeats.unknown} repeats point at no earlier answer`);
  if (s.repeats.notMirrored > 0) reasons.push(`${s.repeats.notMirrored} repeats are not the mirrored pair`);
  if (s.checks.n >= 5 && s.checks.p < 0.05) reasons.push(`check pairs answered against the clear side ${s.checks.n - s.checks.expected}/${s.checks.n}`);
  if (s.votes >= 10 && s.speed.medianRatio < 1) reasons.push(`median answer ${Math.round(s.speed.medianMs)} ms, below the reading floor (${Math.round(s.speed.medianFloorMs)} ms)`);
  if (s.pace.maxPerMinute > 30) reasons.push(`${Math.round(s.pace.maxPerMinute)} votes per minute over ${WINDOW} answers`);
  if (s.pace.longestRunMinutes > 90) reasons.push(`${Math.round(s.pace.longestRunMinutes)} minutes without a 2-minute pause`);
  if (s.votes >= 30 && s.pace.msSpread < 0.1) reasons.push('answer times are almost identical');
  if (s.votes >= 20 && s.ties.share > 0.6) reasons.push(`"same" for ${pct(s.ties.share)} of answers`);
  if (s.timing.overlong > 0) reasons.push(`${s.timing.overlong} answers report more time than passed since the pair was served`);
  if (s.timing.future > 0) reasons.push(`${s.timing.future} answers are dated in the future`);
  return reasons;
}

export interface RaterInput {
  rater: string;
  votes: Vote[];
  profile?: Profile;
  /** Validation errors in this rater's files. */
  errors: string[];
}

/**
 * Quality verdict for one rater's history. Self-inconsistency and non-human patterns count; how a rater's
 * taste compares with other raters never does. The one rule that looks at taste is check pairs: answering
 * the clearest pairs against the model well above chance only flags, so a maintainer looks, and never rejects.
 */
export function checkRater(input: RaterInput, units: Map<string, CorpusUnit>, model: ShapeModel, now = Date.now()): RaterReport {
  const stats = raterStats(input.votes, units, model, now);
  const rejected = rejectReasons(stats);
  if (input.errors.length > 0) rejected.unshift(`${input.errors.length} invalid lines or files`);
  if (input.rater.startsWith('gh-') && input.profile?.consent !== true) rejected.unshift('no consent recorded in profile.json');
  const flagged = flagReasons(stats);
  const verdict: Verdict = rejected.length > 0 ? 'rejected' : flagged.length > 0 ? 'flagged' : 'clean';
  return { rater: input.rater, verdict, reasons: [...rejected, ...flagged], errors: input.errors, stats };
}

const RANK: Record<Verdict, number> = { clean: 0, flagged: 1, rejected: 2 };

export function worst(verdicts: Verdict[]): Verdict {
  return verdicts.reduce<Verdict>((a, b) => (RANK[b] > RANK[a] ? b : a), 'clean');
}

/** Groups validated votes and errors by rater and checks each one. */
export function checkBatch(
  data: { votes: Vote[]; profiles: Map<string, Profile>; errors: { rater?: string; message: string }[] },
  units: Map<string, CorpusUnit>,
  model: ShapeModel,
  now = Date.now(),
): CheckReport {
  const raters = new Set<string>([...data.votes.map((vote) => vote.rater), ...data.errors.flatMap((e) => (e.rater ? [e.rater] : []))]);
  const reports = [...raters].sort().map((rater) =>
    checkRater(
      {
        rater,
        votes: data.votes.filter((vote) => vote.rater === rater).sort((a, b) => a.seq - b.seq),
        profile: data.profiles.get(rater),
        errors: data.errors.filter((e) => e.rater === rater).map((e) => e.message),
      },
      units,
      model,
      now,
    ),
  );
  const errors = data.errors.filter((e) => !e.rater).map((e) => e.message);
  const verdict = errors.length > 0 ? 'rejected' : worst(reports.map((r) => r.verdict));
  return { verdict, raters: reports, errors };
}

function statsLines(s: RaterStats): string[] {
  return [
    `| votes | ${s.votes} |`,
    `| left side | ${s.sides.left}/${s.sides.decisive} (p = ${s.sides.p.toPrecision(2)}) |`,
    `| mirrored repeats agree | ${s.repeats.agree}/${s.repeats.pairs} |`,
    `| clear check pairs on the clear side | ${s.checks.expected}/${s.checks.n} |`,
    `| median answer / reading floor | ${Math.round(s.speed.medianMs)} ms / ${Math.round(s.speed.medianFloorMs)} ms |`,
    `| fastest pace | ${s.pace.maxPerMinute.toFixed(1)} per minute |`,
    `| longest run without a pause | ${Math.round(s.pace.longestRunMinutes)} min |`,
    `| "same" answers | ${s.ties.n} (${pct(s.ties.share)}) |`,
  ];
}

/** Error text can echo strings from a vote file; keep them from mentioning people or adding markup in a PR comment. */
function inert(message: string): string {
  return message.replace(/[`<>@[\]()*_|\\]/g, ' ').slice(0, 300);
}

export function formatCheckMarkdown(report: CheckReport, maxErrors = 20): string {
  const out = [`## Vote check: ${report.verdict}`, ''];
  for (const message of report.errors.slice(0, maxErrors)) out.push(`- ${inert(message)}`);
  for (const rater of report.raters) {
    out.push(`### ${inert(rater.rater)}: ${rater.verdict}`, '');
    for (const reason of rater.reasons) out.push(`- ${reason}`);
    for (const message of rater.errors.slice(0, maxErrors)) out.push(`  - ${inert(message)}`);
    out.push('', '| | |', '|---|---|', ...statsLines(rater.stats), '');
  }
  out.push('Votes are never judged by whether they agree with other raters; only self-consistency and pace count.');
  return out.join('\n');
}
