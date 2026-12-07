import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Rating } from './types.js';

export function sessionPaths(dir: string) {
  return { session: join(dir, 'session.json'), ratings: join(dir, 'ratings.jsonl') };
}

export function readRatings(file: string): Rating[] {
  if (!existsSync(file)) return [];
  return readFileSync(file, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l) as Rating);
}
