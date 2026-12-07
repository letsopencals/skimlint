import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import type { FeatureValues } from '../features/context.js';
import { FEATURES } from '../features/index.js';
import { specsFor } from '../features/weights.js';
import { buildModel, DEFAULT_MODEL, loadModel, type ShapeModel, specsOf } from '../model/model.js';
import type { ScanResult } from '../scan/scan.js';
import { fitNorms, type Norms, score, zScores } from '../score/score.js';
import {
  chooseLicense,
  copyrightLines,
  CORPUS_VIEWPORT,
  poolOf,
  type RepoSeed,
  repoFeatures,
  repoUnits,
  SEEDS,
  SKIP_PATHS,
  slugFile,
} from './corpus.js';
import type { CorpusManifest, CorpusRepo } from './types.js';

const USAGE = `skimlint corpus: build the open-source snippet pool and the shipped model

Usage:
  skimlint corpus fetch   [--only owner/name,...]   clone each repo at its pinned sha, read its licence,
                                                     write data/corpus/manifest.json and NOTICE
  skimlint corpus model   [--out FILE]              fit norms on the clones, write the default model
  skimlint corpus extract [--only owner/name,...] [--model FILE] [--max N] [--seed S]
                                                     write data/corpus/units/<owner>__<repo>.jsonl; with --only,
                                                     only those repos' files are written, the rest are kept

Options:
  --cache DIR   where the clones live (default: .cache/corpus)
  --data DIR    where the pool is written (default: data/corpus)
  --out FILE    model file (default: packages/core/models/default.json)
  --model FILE  model used to rank units inside a repo (default: the shipped model)
  --max N       units kept per repo (default: 250)
  --seed S      sampling seed (default: skimlint-corpus-v1)

Run them in this order: fetch, model, extract (extract ranks units with the model).
`;

const FLAGS = {
  cache: { type: 'string', default: '.cache/corpus' },
  data: { type: 'string', default: 'data/corpus' },
  only: { type: 'string' },
  out: { type: 'string', default: DEFAULT_MODEL },
  model: { type: 'string', default: DEFAULT_MODEL },
  max: { type: 'string', default: '250' },
  seed: { type: 'string', default: 'skimlint-corpus-v1' },
} as const;

type Values = Partial<Record<keyof typeof FLAGS, string>>;

const AI_HINTS = ['CLAUDE.md', 'AGENTS.md', 'GEMINI.md', '.cursorrules', '.cursor', '.github/copilot-instructions.md'];

function say(text: string): void {
  process.stdout.write(text);
}

function git(args: string[], cwd?: string): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

function headOf(dir: string): string | null {
  try {
    return git(['rev-parse', 'HEAD'], dir);
  } catch {
    return null;
  }
}

/** Clone `seed` at exactly its pinned sha into `dir`, reusing a clone that is already there. */
function cloneAt(seed: RepoSeed, dir: string): void {
  if (headOf(dir) === seed.sha) return;
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dirname(dir), { recursive: true });
  git(['clone', '--quiet', '--depth', '1', '--no-checkout', `https://github.com/${seed.slug}.git`, dir]);
  git(['fetch', '--quiet', '--depth', '1', 'origin', seed.sha], dir);
  git(['checkout', '--quiet', seed.sha], dir);
  const head = headOf(dir);
  if (head !== seed.sha) throw new Error(`${seed.slug}: checked out ${head}, expected ${seed.sha}`);
}

/** Root files of a clone with their text (directories and unreadable files left out). */
function rootFiles(dir: string): { name: string; text: string }[] {
  return readdirSync(dir)
    .filter((name) => statSync(join(dir, name)).isFile())
    .sort()
    .map((name) => ({ name, text: readFileSync(join(dir, name), 'utf8') }));
}

/** The upstream NOTICE file, which Apache-2.0 requires to travel with the code. */
function upstreamNotice(files: { name: string; text: string }[]): string | null {
  return files.find((file) => /^NOTICE(?:\.(?:txt|md))?$/i.test(file.name))?.text ?? null;
}

function noticeEntry(repo: CorpusRepo, files: { name: string; text: string }[]): string {
  const licenseText = files.find((file) => file.name === repo.licenseFile)!.text;
  const notice = upstreamNotice(files);
  const lines = [
    `== ${repo.slug} ==`,
    `Source:  https://github.com/${repo.slug}/tree/${repo.sha}`,
    `Commit:  ${repo.sha}`,
    `Licence: ${repo.license} (${repo.licenseFile} at that commit)`,
    ...copyrightLines(licenseText).map((line) => `         ${line}`),
    '',
    licenseText.trim(),
  ];
  if (notice) lines.push('', `--- ${repo.slug}: NOTICE ---`, notice.trim());
  return lines.join('\n');
}

const NOTICE_HEADER = `The snippets in data/corpus/units/ are excerpts of the open-source projects below, each taken at the
commit given and used under that project's licence, reproduced here. They are not covered by
skimlint's own licence.
`;

function selectedSeeds(only: string | undefined): RepoSeed[] {
  if (!only) return SEEDS;
  const wanted = new Set(only.split(','));
  return SEEDS.filter((seed) => wanted.has(seed.slug));
}

function aiHints(dir: string): string[] {
  return AI_HINTS.filter((name) => existsSync(join(dir, name)));
}

function readManifest(dataDir: string): CorpusManifest {
  return JSON.parse(readFileSync(join(dataDir, 'manifest.json'), 'utf8')) as CorpusManifest;
}

/**
 * With `--only`, the repos already in the manifest that this fetch did not touch, so a partial fetch adds to
 * the pool. A repo no longer in the seed list is dropped.
 */
function keptRepos(dataDir: string, fetched: RepoSeed[], partial: boolean): CorpusRepo[] {
  if (!partial || !existsSync(join(dataDir, 'manifest.json'))) return [];
  const touched = new Set(fetched.map((seed) => seed.slug));
  const seeded = new Set(SEEDS.map((seed) => seed.slug));
  return readManifest(dataDir).repos.filter((repo) => seeded.has(repo.slug) && !touched.has(repo.slug));
}

function fetchOne(seed: RepoSeed, cacheDir: string): { repo: CorpusRepo; notice: string } | null {
  const dir = join(cacheDir, slugFile(seed.slug));
  cloneAt(seed, dir);
  const files = rootFiles(dir);
  const chosen = chooseLicense(files);
  const hints = aiHints(dir);
  if (!chosen) {
    say(`  ${seed.slug}: no permissive licence found at ${seed.sha.slice(0, 7)}, dropped\n`);
    return null;
  }
  say(`  ${seed.slug} @${seed.sha.slice(0, 7)}: ${chosen.license} (${chosen.file})${hints.length ? `; agent files: ${hints.join(', ')}` : ''}\n`);
  const repo: CorpusRepo = { ...seed, license: chosen.license, licenseFile: chosen.file };
  return { repo, notice: noticeEntry(repo, files) };
}

/** Notice entries for repos kept from an earlier fetch, read again from their clones. */
function keptNotices(repos: CorpusRepo[], cacheDir: string): string[] {
  return repos.map((repo) => noticeEntry(repo, rootFiles(join(cacheDir, slugFile(repo.slug)))));
}

function cmdFetch(values: Values): number {
  const cacheDir = resolve(values.cache!);
  const dataDir = resolve(values.data!);
  const seeds = selectedSeeds(values.only);
  const fetched = seeds.map((seed) => fetchOne(seed, cacheDir)).filter((entry) => entry !== null);
  const kept = keptRepos(dataDir, seeds, Boolean(values.only));
  const order = new Map(SEEDS.map((seed, index) => [seed.slug, index]));
  const repos = [...kept, ...fetched.map((entry) => entry.repo)].sort((a, b) => (order.get(a.slug) ?? 0) - (order.get(b.slug) ?? 0));
  const notices = new Map<string, string>();
  keptNotices(kept, cacheDir).forEach((notice, i) => notices.set(kept[i].slug, notice));
  for (const entry of fetched) notices.set(entry.repo.slug, entry.notice);

  const manifest: CorpusManifest = { version: 1, createdAt: new Date().toISOString(), repos };
  mkdirSync(dataDir, { recursive: true });
  writeFileSync(join(dataDir, 'manifest.json'), JSON.stringify(manifest, null, 1) + '\n');
  writeFileSync(join(dataDir, 'NOTICE'), [NOTICE_HEADER, ...repos.map((repo) => notices.get(repo.slug)!)].join('\n\n') + '\n');
  say(`manifest: ${repos.length} repos → ${join(dataDir, 'manifest.json')}\n`);
  return 0;
}

/** Each unit's badness against the norms, with the given weights. */
function badnessOf(features: FeatureValues[], norms: Norms, weightsName: string): number[] {
  const specs = specsFor(weightsName);
  return features.map((values) => score(zScores(values, norms), specs, values.lines).badness);
}

/** The scan fields `buildModel` reads, from pooled features instead of one `scanPaths` call. */
function pooledScan(features: FeatureValues[], files: number, weightsName: string, roots: string[]): ScanResult {
  const norms = fitNorms(features, FEATURES);
  const units = badnessOf(features, norms, weightsName).map((badness) => ({ badness }));
  const meta = { roots, files, skipped: [], units: units.length, dataUnits: 0, millis: 0, createdAt: new Date().toISOString() };
  return { meta, norms, units, data: [], files: [] } as unknown as ScanResult;
}

function cmdModel(values: Values): number {
  const cacheDir = resolve(values.cache!);
  const { repos } = readManifest(resolve(values.data!));
  const features: FeatureValues[] = [];
  let files = 0;
  for (const repo of repos) {
    const found = repoFeatures(join(cacheDir, slugFile(repo.slug)), repo.lang, CORPUS_VIEWPORT, SKIP_PATHS[repo.slug]);
    say(`  ${repo.slug}: ${found.files} files, ${found.features.length} code units\n`);
    files += found.files;
    for (const unit of found.features) features.push(unit);
  }

  const slugs = repos.map((repo) => repo.slug);
  const model: ShapeModel = buildModel(pooledScan(features, files, 'v2', slugs), 'v2', CORPUS_VIEWPORT);
  model.source.roots = slugs;
  const out = resolve(values.out!);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(model, null, 1) + '\n');
  say(`model: ${out}\n  ${files} files / ${features.length} units; thresholds info ${model.thresholds.info.toFixed(2)}, warning ${model.thresholds.warning.toFixed(2)}\n`);
  return 0;
}

/** Delete pool files of repos that are no longer in the manifest. */
function removeStalePools(unitsDir: string, repos: CorpusRepo[]): void {
  const current = new Set(repos.map((repo) => `${slugFile(repo.slug)}.jsonl`));
  for (const name of readdirSync(unitsDir)) if (name.endsWith('.jsonl') && !current.has(name)) rmSync(join(unitsDir, name));
}

function cmdExtract(values: Values): number {
  const cacheDir = resolve(values.cache!);
  const dataDir = resolve(values.data!);
  const model = loadModel(resolve(values.model!));
  const scoring = { norms: model.norms, specs: specsOf(model), viewport: model.viewport };
  const sample = { max: Number(values.max), bins: 10, perFile: 3, seed: values.seed! };
  const unitsDir = join(dataDir, 'units');
  mkdirSync(unitsDir, { recursive: true });

  const { repos } = readManifest(dataDir);
  removeStalePools(unitsDir, repos);
  const wanted = values.only ? new Set(values.only.split(',')) : null;
  let bytes = 0;
  for (const repo of repos.filter((entry) => !wanted || wanted.has(entry.slug))) {
    const { units: scored, thirdParty } = repoUnits(repo, join(cacheDir, slugFile(repo.slug)), scoring);
    const pool = poolOf(repo, scored, sample);
    const body = pool.map((unit) => JSON.stringify(unit)).join('\n') + '\n';
    writeFileSync(join(unitsDir, `${slugFile(repo.slug)}.jsonl`), body);
    bytes += Buffer.byteLength(body);
    say(`  ${repo.slug}: ${scored.length} eligible, ${pool.length} kept; ${thirdParty.length} files under other holders left out\n`);
    for (const path of thirdParty.slice(0, 5)) say(`      ${path}\n`);
  }
  say(`units: ${unitsDir} (${(bytes / 1e6).toFixed(1)} MB)\n`);
  return 0;
}

const COMMANDS: Record<string, (values: Values) => number> = { fetch: cmdFetch, model: cmdModel, extract: cmdExtract };

/** `skimlint corpus <fetch|model|extract> [options]`. */
export function cmdCorpus(args: string[]): number {
  const [sub, ...rest] = args;
  const command = sub ? COMMANDS[sub] : undefined;
  if (!command) {
    process.stderr.write(USAGE);
    return 1;
  }
  const { values } = parseArgs({ args: rest, allowPositionals: true, options: FLAGS });
  return command(values as Values);
}
