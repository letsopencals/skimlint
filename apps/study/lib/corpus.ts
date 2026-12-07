import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { extname, join, relative } from 'node:path';
import {
  DEFAULT_MODEL, DEFAULT_SCAN, loadModel, scoreText, specsOf, zScores,
  type CorpusManifest, type CorpusRepo, type CorpusUnit, type ShapeModel, type VariantUnit,
} from 'skimlint';
import { appDir, corpusDir, mode } from './config';

/** A corpus unit with what the sampler and the profile need: its repo, size and score under the default model. */
export interface StudyUnit {
  unit: CorpusUnit;
  repo: CorpusRepo;
  lines: number;
  badness: number;
  /** Feature z-scores against the model's norms. */
  z: Record<string, number>;
}

export interface Corpus {
  source: 'corpus' | 'fixtures';
  model: ShapeModel;
  units: Map<string, StudyUnit>;
  /** Rewritten copies of corpus units (data/corpus/variants.jsonl), also present in `units`. */
  variants: VariantUnit[];
  repos: CorpusRepo[];
  languages: string[];
}

/**
 * Score one unit's text as a whole. The segmenter may split a long unit into pieces; the largest piece stands
 * for the unit, which matches how the corpus was cut (one segmenter unit per corpus unit).
 */
export function scoreUnit(text: string, model: ShapeModel): { badness: number; z: Record<string, number> } {
  const scored = scoreText(text, {
    segment: DEFAULT_SCAN.segment,
    viewport: model.viewport,
    specs: specsOf(model),
    norms: model.norms,
  });
  const largest = scored.units.reduce<(typeof scored.units)[number] | null>(
    (best, unit) => (!best || unit.end - unit.start > best.end - best.start ? unit : best),
    null,
  );
  if (!largest) return { badness: 0, z: {} };
  return { badness: largest.badness, z: zScores(largest.features, model.norms) };
}

function readJsonl<T>(file: string): T[] {
  return readFileSync(file, 'utf8')
    .split('\n')
    .filter((line) => line.trim())
    .map((line) => JSON.parse(line) as T);
}

function readCorpusDir(dir: string): { repos: CorpusRepo[]; units: CorpusUnit[] } | null {
  const unitsDir = join(dir, 'units');
  if (!existsSync(unitsDir)) return null;
  const files = readdirSync(unitsDir).filter((name) => name.endsWith('.jsonl'));
  if (!files.length) return null;
  const manifestFile = join(dir, 'manifest.json');
  const manifest = existsSync(manifestFile)
    ? (JSON.parse(readFileSync(manifestFile, 'utf8')) as CorpusManifest)
    : { version: 1 as const, createdAt: '', repos: [] };
  const units = files.flatMap((name) => readJsonl<CorpusUnit>(join(unitsDir, name)));
  const variantsFile = join(dir, 'variants.jsonl');
  if (existsSync(variantsFile)) units.push(...readJsonl<VariantUnit>(variantsFile));
  return { repos: manifest.repos, units };
}

const FIXTURE_SHA7 = (sha: string) => sha.slice(0, 7);

/** The hand-written dev snippets: one file per unit, one folder per made-up repo. */
export function readFixtures(dir = join(appDir(), 'fixtures')): { repos: CorpusRepo[]; units: CorpusUnit[] } {
  const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')) as CorpusManifest;
  const units: CorpusUnit[] = [];
  for (const repo of manifest.repos) {
    const folder = join(dir, repo.slug.split('/')[1]);
    for (const name of readdirSync(folder).sort()) {
      const text = readFileSync(join(folder, name), 'utf8').replace(/\n+$/, '');
      const path = relative(folder, join(folder, name));
      const endLine = text.split('\n').length;
      units.push({
        id: `${repo.slug}@${FIXTURE_SHA7(repo.sha)}:${path}#L1-${endLine}`,
        repo: repo.slug,
        sha: repo.sha,
        path,
        ext: extname(name).slice(1),
        lang: repo.lang,
        startLine: 1,
        endLine,
        text,
        hash: createHash('sha256').update(text).digest('hex').slice(0, 16),
      });
    }
  }
  return { repos: manifest.repos, units };
}

/** A repo entry for units whose repo is missing from the manifest, so they still show a source. */
function unknownRepo(unit: CorpusUnit): CorpusRepo {
  return { slug: unit.repo, sha: unit.sha, license: 'unknown', licenseFile: '', lang: unit.lang, kind: 'unknown' };
}

export function buildCorpus(
  raw: { repos: CorpusRepo[]; units: CorpusUnit[] },
  model: ShapeModel,
  source: Corpus['source'],
): Corpus {
  const repoBySlug = new Map(raw.repos.map((repo) => [repo.slug, repo]));
  const units = new Map<string, StudyUnit>();
  for (const unit of raw.units) {
    const { badness, z } = scoreUnit(unit.text, model);
    const repo = repoBySlug.get(unit.repo) ?? unknownRepo(unit);
    units.set(unit.id, { unit, repo, lines: unit.text.split('\n').length, badness, z });
  }
  const languages = [...new Set(raw.units.map((unit) => unit.lang))].sort();
  const variants = raw.units.filter((unit): unit is VariantUnit => 'base' in unit && units.has((unit as VariantUnit).base));
  return { source, model, units, variants, repos: raw.repos, languages };
}

/** Reads the corpus, or the dev fixtures in local mode when there is none. Hosted mode never uses fixtures. */
function loadCorpus(): Corpus {
  const model = loadModel(DEFAULT_MODEL);
  const fromDisk = readCorpusDir(corpusDir());
  if (fromDisk) return buildCorpus(fromDisk, model, 'corpus');
  if (mode() === 'hosted') throw new Error(`no corpus units in ${join(corpusDir(), 'units')}`);
  return buildCorpus(readFixtures(), model, 'fixtures');
}

const cache = globalThis as typeof globalThis & { __studyCorpus?: Corpus };

/** The corpus with every unit scored, computed once per server process. */
export function corpus(): Corpus {
  cache.__studyCorpus ??= loadCorpus();
  return cache.__studyCorpus;
}
