import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Profile, Vote } from 'skimlint';
import { votesDir } from './config';

const NAME = /^[a-z0-9][a-z0-9-]{0,38}$/;
const BATCH = /^[0-9]{8}T[0-9]{6}Z$/;

/** `local-<name>` for a typed name, or null when the name isn't usable as a folder name. */
export function localRater(name: unknown): string | null {
  if (typeof name !== 'string') return null;
  const clean = name.trim().toLowerCase().replace(/[\s_.]+/g, '-');
  return NAME.test(clean) ? `local-${clean}` : null;
}

export const isBatchId = (batch: unknown): batch is string => typeof batch === 'string' && BATCH.test(batch);

/** A batch id from a time: `20261207T141503Z`. */
export const batchId = (now = new Date()) => now.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');

const raterDir = (rater: string) => join(votesDir(), rater);

function readLines(file: string): Vote[] {
  return readFileSync(file, 'utf8')
    .split('\n')
    .filter((line) => line.trim())
    .map((line) => JSON.parse(line) as Vote);
}

/** Every vote of a rater, across their batch files, in seq order. */
export function readVotes(rater: string): Vote[] {
  const dir = raterDir(rater);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => name.endsWith('.jsonl'))
    .flatMap((name) => readLines(join(dir, name)))
    .sort((left, right) => left.seq - right.seq);
}

/** The next seq for a rater: one past the highest on disk. */
export function nextSeq(rater: string): number {
  const votes = readVotes(rater);
  return votes.length ? votes[votes.length - 1].seq + 1 : 0;
}

export function appendVote(rater: string, batch: string, vote: Vote): void {
  mkdirSync(raterDir(rater), { recursive: true });
  appendFileSync(join(raterDir(rater), `${batch}.jsonl`), JSON.stringify(vote) + '\n');
}

/** Removes the vote with `seq` from the batch file (undo). Returns whether it was there. */
export function removeVote(rater: string, batch: string, seq: number): boolean {
  const file = join(raterDir(rater), `${batch}.jsonl`);
  if (!existsSync(file)) return false;
  const votes = readLines(file);
  const kept = votes.filter((vote) => vote.seq !== seq);
  if (kept.length === votes.length) return false;
  writeFileSync(file, kept.map((vote) => JSON.stringify(vote) + '\n').join(''));
  return true;
}

export function writeProfile(rater: string, profile: Profile): void {
  mkdirSync(raterDir(rater), { recursive: true });
  writeFileSync(join(raterDir(rater), 'profile.json'), JSON.stringify(profile, null, 2) + '\n');
}

export function readProfile(rater: string): Profile | null {
  const file = join(raterDir(rater), 'profile.json');
  return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as Profile) : null;
}
