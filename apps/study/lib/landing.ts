import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { CorpusManifest, CorpusUnit } from 'skimlint';
import { corpusDir, votesDir } from './config';

/**
 * What the landing page shows, read straight from the corpus files. It doesn't score anything, so the first
 * visit to the landing page doesn't wait for the corpus to be scored (the vote page does that).
 */
export interface LandingStats {
  functions: number;
  projects: number;
  languages: number;
  voters: number;
}

interface LandingData {
  stats: LandingStats;
  /** Units that fit the hero frame, grouped by repo. */
  heroUnits: Map<string, CorpusUnit[]>;
  licenses: Map<string, string>;
}

const cache = globalThis as typeof globalThis & { __studyLanding?: LandingData };

const HERO_LINES = { min: 9, max: 22 };
const lineCount = (unit: CorpusUnit) => unit.endLine - unit.startLine + 1;

function countVoters(): number {
  const dir = votesDir();
  if (!existsSync(dir)) return 0;
  return readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isDirectory()).length;
}

function load(): LandingData {
  const dir = corpusDir();
  const unitsDir = join(dir, 'units');
  if (!existsSync(join(dir, 'manifest.json')) || !existsSync(unitsDir)) {
    return { stats: { functions: 0, projects: 0, languages: 0, voters: 0 }, heroUnits: new Map(), licenses: new Map() };
  }
  const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')) as CorpusManifest;
  const heroUnits = new Map<string, CorpusUnit[]>();
  const languages = new Set<string>();
  let functions = 0;

  for (const file of readdirSync(unitsDir).filter((name) => name.endsWith('.jsonl'))) {
    for (const line of readFileSync(join(unitsDir, file), 'utf8').split('\n')) {
      if (!line.trim()) continue;
      const unit = JSON.parse(line) as CorpusUnit;
      functions++;
      languages.add(unit.lang);
      const lines = lineCount(unit);
      const fitsHero = lines >= HERO_LINES.min && lines <= HERO_LINES.max && !unit.text.split('\n').some((row) => row.length > 72);
      if (fitsHero) heroUnits.set(unit.repo, [...(heroUnits.get(unit.repo) ?? []), unit]);
    }
  }

  return {
    stats: { functions, projects: manifest.repos.length, languages: languages.size, voters: countVoters() },
    heroUnits,
    licenses: new Map(manifest.repos.map((repo) => [repo.slug, repo.license])),
  };
}

function data(): LandingData {
  cache.__studyLanding ??= load();
  return cache.__studyLanding;
}

export function landingStats(): LandingStats {
  return { ...data().stats, voters: countVoters() };
}
