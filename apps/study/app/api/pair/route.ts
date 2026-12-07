import { isFunctionLike, type PairKind, type VoteChoice } from 'skimlint';
import { mode, secret } from '../../../lib/config';
import { corpus } from '../../../lib/corpus';
import { fail, json, readBody } from '../../../lib/http';
import { localRater, readVotes } from '../../../lib/local-store';
import { allow, clientIp } from '../../../lib/rate-limit';
import { unitHtml, unitSquint } from '../../../lib/render';
import { choosePair, type PoolUnit, type Seen, type VariantRef } from '../../../lib/sampler';
import { issueTicket } from '../../../lib/ticket';

const globalPool = globalThis as typeof globalThis & { __studyPool?: PoolUnit[]; __studyVariants?: VariantRef[] };

/** Variants whose base is in the corpus. Their bases leave the normal pool, so each is seen once, against its rewrite. */
function variants(): VariantRef[] {
  globalPool.__studyVariants ??= corpus().variants.map((variant) => ({
    id: variant.id, base: variant.base, repo: variant.repo, lang: variant.lang, axis: variant.axis,
  }));
  return globalPool.__studyVariants;
}

/** Shorter units read at a glance whatever their shape, so they say little about it. */
const MIN_LINES = 8;

/**
 * The units the sampler may show: functions and methods of 8+ lines. Imports, type declarations and other
 * fragments stay in the corpus (old votes may name them) but are never paired again.
 */
function pool(): PoolUnit[] {
  globalPool.__studyPool ??= [...corpus().units.values()]
    .filter((entry) => !('base' in entry.unit) && !variantBases().has(entry.unit.id))
    .filter((entry) => entry.lines >= MIN_LINES && isFunctionLike(entry.unit.text))
    .map((entry) => ({
    id: entry.unit.id,
    repo: entry.unit.repo,
    lang: entry.unit.lang,
    lines: entry.lines,
    badness: entry.badness,
  }));
  return globalPool.__studyPool;
}

function variantBases(): Set<string> {
  return new Set(variants().map((variant) => variant.base));
}

const HISTORY_LIMIT = 500;

/** The browser's recent answers, kept only when well-formed (they only steer the sampler). */
function cleanHistory(input: unknown): Seen[] {
  if (!Array.isArray(input)) return [];
  return input
    .slice(-HISTORY_LIMIT)
    .filter((seen): seen is Seen => Boolean(seen) && typeof seen.a === 'string' && typeof seen.b === 'string' && Number.isInteger(seen.seq))
    .map((seen) => ({
      a: seen.a,
      b: seen.b,
      choice: seen.choice as VoteChoice,
      kind: seen.kind as PairKind,
      seq: seen.seq,
      ...(Number.isInteger(seen.repeatOf) ? { repeatOf: seen.repeatOf } : {}),
      ...(seen.view === 'squint' || seen.view === 'blur' ? { view: seen.view } : {}),
    }));
}

/** The next pair for this voter, with a signed ticket and both units highlighted. */
export async function POST(request: Request) {
  if (!allow(`pair:${clientIp(request)}`, 240, 60_000)) return fail(429, 'too many requests, slow down a little');
  const body = await readBody<{ rater?: string; history?: unknown }>(request);
  if (!body) return fail(400, 'expected JSON');

  // Locally the disk is the record of what this voter answered; hosted, the browser holds it until submit.
  const rater = mode() === 'local' ? localRater(body.rater?.replace(/^local-/, '')) : null;
  const history = rater ? readVotes(rater).slice(-HISTORY_LIMIT) : cleanHistory(body.history);

  const pair = choosePair(pool(), history, Math.random, variants());
  const units = corpus().units;
  const a = units.get(pair.a)!;
  const b = units.get(pair.b)!;
  const { token } = issueTicket(pair, secret());
  // Squint pairs are drawn as shapes on the server, so the letters never reach the page.
  const draw = pair.view === 'squint' ? unitSquint : unitHtml;
  const [htmlA, htmlB] = await Promise.all([draw(a.unit.id, a.unit.text, a.unit.ext), draw(b.unit.id, b.unit.text, b.unit.ext)]);

  return json({
    ticket: token,
    pair,
    a: { html: htmlA, lines: a.lines },
    b: { html: htmlB, lines: b.lines },
  });
}
