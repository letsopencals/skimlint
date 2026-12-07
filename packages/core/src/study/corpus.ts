import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import type { Viewport } from '../config.js';
import type { FeatureValues } from '../features/context.js';
import type { FeatureSpec } from '../features/index.js';
import { analyzeText, scoreText, unitKind } from '../scan/scan.js';
import { walk } from '../scan/walk.js';
import type { Norms } from '../score/score.js';
import { DEFAULT_SEGMENT } from '../segment/units.js';
import type { CorpusRepo, CorpusUnit } from './types.js';

/** A repository to put in the pool before its licence has been read: where it is pinned and what it is. */
export type RepoSeed = Omit<CorpusRepo, 'license' | 'licenseFile'>;

/**
 * The open-source pool. Each sha is the default branch's head when the pool was built; the licence is read
 * from the clone at that sha, and a repo whose licence is not permissive is dropped.
 */
export const SEEDS: RepoSeed[] = [
  { slug: 'laravel/framework', sha: 'c8f24c54fb5a54260286f0b02513212a1e0b4cd3', lang: 'php', kind: 'web-backend' },
  { slug: 'composer/composer', sha: '479ab66d85de574d177d0f822521272f87781598', lang: 'php', kind: 'cli' },
  { slug: 'nestjs/nest', sha: '910b0c709bd0c599589ae946d1b27cc906ec62b8', lang: 'ts', kind: 'web-backend' },
  { slug: 'colinhacks/zod', sha: '9758cb66f47e82328f80ca59974dad0707f9ed48', lang: 'ts', kind: 'library' },
  { slug: 'google-gemini/gemini-cli', sha: '8ba1fdb293b6647f5f66a0a2fe91cb590d16b6f6', lang: 'ts', kind: 'cli' },
  { slug: 'sst/opencode', sha: '738db245125191b720fd5e98f27118fa879cbe01', lang: 'ts', kind: 'cli' },
  { slug: 'excalidraw/excalidraw', sha: 'b368c3bb37b29b7dcd583c6daf4e186eb3cb6053', lang: 'tsx', kind: 'web-frontend' },
  { slug: 'bluesky-social/social-app', sha: '2d795887199711e0497721a37940d51ea6976952', lang: 'tsx', kind: 'app-frontend' },
  { slug: 'shadcn-ui/ui', sha: 'e4734c7c1a09272e5fad0713cee2b35979eedad4', lang: 'tsx', kind: 'ui-library' },
  { slug: 'expressjs/express', sha: '43fca52d28a422c8be48fd489cbd4f2d6152bab6', lang: 'js', kind: 'web-backend' },
  { slug: 'jquery/jquery', sha: '3a0ae6f4539985d5140a408d2d188b0ea7b2b22d', lang: 'js', kind: 'library' },
  { slug: 'django/django', sha: '5af01c5de62d33bbe407e02ece4c8f8f2b7b5dde', lang: 'py', kind: 'web-backend' },
  { slug: 'psf/requests', sha: '76dfda3dbbe33933fa68700320ad889a3b97aa6a', lang: 'py', kind: 'library' },
  { slug: 'pandas-dev/pandas', sha: 'd5894cd04eaca59acb7cf7b9ac9319821833a6f6', lang: 'py', kind: 'data' },
  { slug: 'gohugoio/hugo', sha: '11898832e075404247e5de9b126f41291d111925', lang: 'go', kind: 'cli' },
  { slug: 'junegunn/fzf', sha: '4ed1e6e8ce1d92845c2639cd7a6c7d8246f46238', lang: 'go', kind: 'cli' },
  { slug: 'BurntSushi/ripgrep', sha: '3e85c6c148fdce38a99ceeb9d2780dc7b03b4a4f', lang: 'rs', kind: 'cli' },
  { slug: 'tokio-rs/tokio', sha: 'd64421a1fcd56d17b6a6347935246fbd22052b74', lang: 'rs', kind: 'runtime' },
  { slug: 'spring-projects/spring-framework', sha: '66cce0bb3b3669c359ad74f926f040a74f406beb', lang: 'java', kind: 'framework' },
  { slug: 'google/guava', sha: 'd99e36da947b20b7d6067f13d1b087dab0758476', lang: 'java', kind: 'library' },
  { slug: 'rails/rails', sha: 'ad396eb06bc4510ab33e49f43f7952c348b795f4', lang: 'rb', kind: 'web-backend' },
  { slug: 'sinatra/sinatra', sha: '2e3f79139154b8bfdaad7ad516f35dcb0e70446a', lang: 'rb', kind: 'web-backend' },
  { slug: 'ktorio/ktor', sha: 'c385467d41d3feae2d431a5220e1fd06e680ca53', lang: 'kt', kind: 'web-backend' },
  { slug: 'JamesNK/Newtonsoft.Json', sha: '52fa3aef1f2cadcd3a3f874251eddc98d3efbbaa', lang: 'cs', kind: 'library' },
  { slug: 'Alamofire/Alamofire', sha: 'e2b7fd322870326a017e5612c99d66862e4256d2', lang: 'swift', kind: 'library' },
  // Added later. New repos go at the end so the manifest keeps the earlier entries in place.
  { slug: 'gastownhall/beads', sha: 'c9d5848a9f844883f269ec59442bb95a0fdc5311', lang: 'go', kind: 'cli' },
  { slug: 'meerkatcrm/meerkat-crm', sha: '485781e5f12f6667d9eadb4d722fbfbc27a8c018', lang: 'go', kind: 'web-backend' },
  { slug: 'colbymchenry/codegraph', sha: '2571b3d11a82e945527ae2138d3f8ffa0cd89267', lang: 'ts', kind: 'cli' },
  { slug: 'wuxiran/cc-pane', sha: 'c72de29357805aff2ee675eb047116f2ab77d849', lang: 'tsx', kind: 'app' },
  { slug: 'tony1223/better-agent-terminal', sha: 'd4d14878adb6212c05e3a17494ab5d05c86d97d4', lang: 'tsx', kind: 'app' },
  { slug: 'tirth8205/code-review-graph', sha: 'bbdda4b9e4b4818a9f04d7ef96ac0e50da13f208', lang: 'py', kind: 'cli' },
  { slug: 'DimitriFourny/vibeOS', sha: '95012b38d239eb24bb902412b7308bf8873d0edc', lang: 'rs', kind: 'app' },
  { slug: 'jchultarsky/mirador', sha: '9d48e21bf097c8bdade41440c564d653d1d47a64', lang: 'rs', kind: 'cli' },
  { slug: 'Louis-CFM/coucou', sha: 'ff88a078217ea2855ea6d9d15fa2460dfb064faf', lang: 'swift', kind: 'app' },
];

/** The reader's screen the shipped model and the pool are computed for. */
export const CORPUS_VIEWPORT: Viewport = { cols: 120, rows: 50 };

/** Units shown in the study: big enough to have a shape, small enough to read side by side. */
export const UNIT_LINES = { min: 6, max: 80 };

/** Extensions read for each language family. A TSX repo also contributes its plain `.ts` files. */
export const LANG_EXTENSIONS: Record<string, string[]> = {
  php: ['php'],
  ts: ['ts', 'mts', 'cts'],
  tsx: ['tsx', 'ts', 'mts', 'cts'],
  js: ['js', 'mjs', 'cjs', 'jsx'],
  py: ['py'],
  go: ['go'],
  rs: ['rs'],
  java: ['java'],
  rb: ['rb'],
  kt: ['kt', 'kts'],
  cs: ['cs'],
  swift: ['swift'],
};

const EXT_LANG: Record<string, string> = {
  php: 'php', ts: 'ts', mts: 'ts', cts: 'ts', tsx: 'tsx', js: 'js', mjs: 'js', cjs: 'js', jsx: 'jsx',
  py: 'py', go: 'go', rs: 'rs', java: 'java', rb: 'rb', kt: 'kt', kts: 'kt', cs: 'cs', swift: 'swift',
};

/** Language family of a file extension (without the dot), as used in `CorpusUnit.lang`. */
export function langOfExt(ext: string): string {
  return EXT_LANG[ext.toLowerCase()] ?? ext.toLowerCase();
}

/** `owner/name` → `owner__name`, the file and folder name used for a repo. */
export function slugFile(slug: string): string {
  return slug.replace('/', '__');
}

/** `<slug>@<sha7>:<path>#L<start>-<end>`, with a 1-based inclusive line range. */
export function unitId(slug: string, sha: string, path: string, startLine: number, endLine: number): string {
  return `${slug}@${sha.slice(0, 7)}:${path}#L${startLine}-${endLine}`;
}

/** First 16 hex characters of sha256 of the text. */
export function textHash(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex').slice(0, 16);
}

/**
 * Words that mark a folder of tests, fixtures, mocks, stories, examples, docs, benchmarks, generated or
 * bundled third-party code. A folder name is cut into words at `-`, `_`, `.` and spaces, so
 * `ktor-client-tests`, `Newtonsoft.Json.Tests` and `watchOS Example` match while `latest` or `inspector` do not.
 */
const EXCLUDED_DIR_WORDS = new Set([
  'test', 'tests', 'testing', 'testdata', 'testutil', 'testutils', 'testlib', 'testconsole', 'testconfig',
  'testfixtures', 'integration', 'spec', 'specs', 'e2e', 'fixture', 'fixtures', 'mock', 'mocks', 'fake',
  'fakes', 'stub', 'stubs', 'stories', 'storybook', 'example', 'examples', 'demo', 'demos', 'sample',
  'samples', 'doc', 'docs', 'bench', 'benches', 'benchmark', 'benchmarks', 'generated', 'vendor', 'vendored',
]);

/** Whole folder names: `__tests__`-style folders, third-party code, Gradle and Kotlin test source sets (`jvmTest`). */
const EXCLUDED_DIR = [/^__\w+__$/, /^third[-_]?party$/i, /^[a-z]+Tests?$/, /testing$/i];

/** File names of tests, specs, stories, mocks and generated code across the languages in the pool. */
const EXCLUDED_FILE = [
  /\.(?:test|spec|stories|story|e2e|bench|mock|fixture)\.[a-z]+$/i,
  /(?:^|[_.-])tests?\.[a-z]+$/i,
  /[_.-](?:spec|mock)\.[a-z]+$/i,
  /^test[-_]?(?:utils?|helpers?|setup)\.[a-z]+$/i,
  /[-_]test[-_]?(?:utils?|helpers?)\.[a-z]+$/i,
  /^testutil\.[a-z]+$/i,
  /(?:^|[_-])test[-_]?support\.[a-z]+$/i,
  /^mock(?:s|ed)?(?:[_-].*)?\.[a-z]+$/i,
  /^test[-_]/i,
  /^setup[-_]?tests?\.[a-z]+$/i,
  /^(?:vitest|jest|karma|playwright|cypress)\.[\w.]*config\.[a-z]+$/i,
  /^examples?[-_.]/i,
  /^conftest\.py$/,
  /(?:Tests?|TestCase|Spec|IT)\.(?:java|kt|cs|swift)$/,
  /^(?:Mock|Fake|Stub)[A-Z].*$/,
  /(?:^|[._-])generated[._-]/i,
  /\.(?:designer|g)\.cs$/i,
];

function isExcludedDir(name: string): boolean {
  if (EXCLUDED_DIR.some((pattern) => pattern.test(name))) return true;
  return name.split(/[-_. ]+/).some((word) => EXCLUDED_DIR_WORDS.has(word.toLowerCase()));
}

/** True when a repo-relative path is a test, mock, fixture, story, example, generated or vendored file. */
export function isExcludedPath(path: string): boolean {
  const parts = path.split(/[\\/]/);
  const file = parts.pop() ?? '';
  if (parts.some(isExcludedDir)) return true;
  return EXCLUDED_FILE.some((pattern) => pattern.test(file));
}

/**
 * Paths left out of one repo, on top of the shared rules: mirrored copies of the same code (component
 * styles, a second platform build) that would count one design several times in the norms, a fork of
 * another project's library kept in-tree, and test code in files the shared rules cannot tell from source.
 */
export const SKIP_PATHS: Record<string, string[]> = {
  'shadcn-ui/ui': ['apps/v4/registry/bases/base/', 'apps/v4/registry/bases/aria/', 'apps/v4/registry/bases/ui-sdk/'],
  'google/guava': ['android/guava/'],
  'gohugoio/hugo': ['tpl/internal/go_templates/'],
  // A shared test suite (contract cases on `testing.T`) kept in non-test files.
  'gastownhall/beads': ['backend/conformance/', 'internal/tracker/conformance/'],
};

/**
 * A file's text up to its in-file test module (Rust's convention: a `#[cfg(test)]` line, maybe more
 * attributes, then `mod name {`), so the tests at the bottom of a source file are left out. The attribute
 * on a single `use` or on a `mod name;` declaration does not cut. Line numbers of what is kept do not change.
 */
export function withoutTestModule(text: string): string {
  const match = /^#\[cfg\(test\)\]\r?\n(?:#\[.*\]\r?\n)*(?:pub(?:\([\w:]+\))? )?mod \w+\s*\{/m.exec(text);
  return match ? text.slice(0, match.index) : text;
}

/** Header markers that tools write into the files they generate. Only the first lines are looked at. */
const GENERATED_HEADER = /(?:code generated .* do not edit|@generated|auto-?generated|do not edit (?:this|manually))/i;

export function looksGenerated(text: string): boolean {
  return GENERATED_HEADER.test(text.split('\n', 8).join('\n'));
}

/** Licences whose snippets we may republish with attribution. */
export const PERMISSIVE = new Set(['MIT', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', 'ISC']);

/** SPDX id recognised from a licence file's text, or `null` when it is none of the common ones. */
export function classifyLicense(text: string): string | null {
  const flat = text.replace(/\s+/g, ' ');
  if (/GNU (?:AFFERO |LESSER )?GENERAL PUBLIC LICENSE/i.test(flat)) return 'GPL-family';
  if (/Apache License,? Version 2\.0/i.test(flat)) return 'Apache-2.0';
  if (/Permission is hereby granted, free of charge/i.test(flat)) return 'MIT';
  if (/Permission to use, copy, modify, and\/?or distribute this software/i.test(flat)) return 'ISC';
  if (/Redistribution and use in source and binary forms/i.test(flat)) {
    return /Neither the name|names of (?:its|the) contributors/i.test(flat) ? 'BSD-3-Clause' : 'BSD-2-Clause';
  }
  if (/This is free and unencumbered software released into the public domain/i.test(flat)) return 'Unlicense';
  return null;
}

/** Root files that may hold a licence, most specific names first. */
export const LICENSE_FILE = /^(?:LICEN[CS]E|COPYING|MIT-LICENSE|LICEN[CS]E-MIT|LICEN[CS]E-APACHE)(?:[.-][\w.-]+)?$/i;

/** Pick the licence a repo is used under: the first permissive one among its root licence files. */
export function chooseLicense(files: { name: string; text: string }[]): { license: string; file: string } | null {
  for (const file of files.filter((candidate) => LICENSE_FILE.test(candidate.name))) {
    const license = classifyLicense(file.text);
    if (license && PERMISSIVE.has(license)) return { license, file: file.name };
  }
  return null;
}

/** Lines that state a copyright holder, for attribution. */
export function copyrightLines(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => /^(?:Copyright|©)\s+(?:\(c\)|©|\d|[A-Z])/.test(line))
    .slice(0, 5);
}

const COPYRIGHT_PREFIX = /^(?:copyright|©)\b:?\s*/i;

/**
 * Who a copyright line names, normalised so the same holder matches across files: comment marks, the ©
 * sign, years, e-mail addresses and trailing sentences removed, lowercased. `null` for any other line,
 * including licence prose such as "copyright notice" or "COPYRIGHT HOLDERS".
 */
export function copyrightHolder(line: string): string | null {
  const text = line.replace(/^[\s/*#;:!-]+/, '');
  const prefix = COPYRIGHT_PREFIX.exec(text);
  if (!prefix) return null;
  const rest = text.slice(prefix[0].length);
  if (!/^(?:\([cC]\)|©|\d|[A-Z])/.test(rest) || /^(?:HOLDERS?|OWNERS?)\b/.test(rest)) return null;
  const holder = rest
    .replace(/^(?:\([cC]\)|©|[\d\s,\-–]|by\s)+/, '')
    .split(/\.\s|,?\s*all rights reserved|\s<|\s\(|\buse of\b/i)[0]
    .replace(/[\s.,;:]+$/, '')
    .toLowerCase()
    .replace(/\s+/g, ' ');
  return holder.length > 1 ? holder : null;
}

/** Copyright holders named in a file's header (its first 40 lines). */
export function headerHolders(text: string): string[] {
  const holders = text.split('\n', 40).map(copyrightHolder).filter((holder): holder is string => holder !== null);
  return [...new Set(holders)];
}

/** True when `holder` is one of `own`, allowing for one naming the other with more words. */
export function isOwnHolder(holder: string, own: Set<string>): boolean {
  for (const name of own) if (holder.includes(name) || name.includes(holder)) return true;
  return false;
}

/**
 * The holders a repo's own code carries: those in its root licence, plus any named in the headers of at
 * least 5% of its files (and at least 3), which marks the project's own boilerplate rather than a copied-in
 * third-party file.
 */
export function ownHolders(licenseText: string, headers: string[][]): Set<string> {
  const own = new Set<string>();
  for (const line of licenseText.split('\n')) {
    const holder = copyrightHolder(line);
    if (holder) own.add(holder);
  }
  const counts = new Map<string, number>();
  for (const file of headers) for (const holder of file) counts.set(holder, (counts.get(holder) ?? 0) + 1);
  const threshold = Math.max(3, 0.05 * headers.length);
  for (const [holder, count] of counts) if (count >= threshold) own.add(holder);
  return own;
}

/** A small deterministic generator (mulberry32) seeded from a string, so a sample can be regenerated. */
export function seededRandom(seed: string): () => number {
  let state = createHash('sha256').update(seed).digest().readUInt32LE(0);
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(items: T[], random: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** A unit that may enter the pool: where it is, its badness under the model, and its text hash. */
export interface Candidate {
  path: string;
  badness: number;
  hash: string;
}

export interface SampleOptions {
  /** Units to keep at most. */
  max: number;
  /** Equal-width percentile bands the badness range is cut into. */
  bins: number;
  /** Most units taken from one file, so one long file cannot fill the pool. */
  perFile: number;
  seed: string;
}

/** Each candidate's band: its badness percentile within the list, cut into `bins` equal bands. */
function bandsOf(candidates: Candidate[], bins: number): Candidate[][] {
  const bands: Candidate[][] = Array.from({ length: bins }, () => []);
  const order = candidates.map((candidate, index) => ({ candidate, index })).sort((a, b) => a.candidate.badness - b.candidate.badness || a.index - b.index);
  order.forEach(({ candidate }, rank) => {
    const band = Math.min(bins - 1, Math.floor((rank * bins) / order.length));
    bands[band].push(candidate);
  });
  return bands;
}

/** What has been picked so far, shared by the passes of one sample. */
interface Picking {
  picked: Candidate[];
  perFile: Map<string, number>;
  seen: Set<string>;
  max: number;
}

/**
 * One pass: bands take turns giving their next candidate, so the picks stay spread over the percentiles; a
 * band that runs out leaves its turns to the others. Repeated texts are dropped. Candidates from a file
 * that already gave `cap` units are kept back for a later pass, returned per band.
 */
function takeTurns(queues: Candidate[][], cap: number, state: Picking): Candidate[][] {
  const deferred: Candidate[][] = queues.map(() => []);
  const nextOf = (band: number): Candidate | undefined => {
    for (let next = queues[band].shift(); next; next = queues[band].shift()) {
      if (state.seen.has(next.hash)) continue;
      if ((state.perFile.get(next.path) ?? 0) < cap) return next;
      deferred[band].push(next);
    }
    return undefined;
  };

  while (state.picked.length < state.max && queues.some((queue) => queue.length > 0)) {
    for (let band = 0; band < queues.length && state.picked.length < state.max; band++) {
      const next = nextOf(band);
      if (!next) continue;
      state.picked.push(next);
      state.seen.add(next.hash);
      state.perFile.set(next.path, (state.perFile.get(next.path) ?? 0) + 1);
    }
  }
  return deferred;
}

/**
 * Pick up to `max` candidates spread evenly over the badness percentiles, so the pool runs from the
 * cleanest units of the repo to its roughest. Identical texts are taken once. The first pass takes at most
 * `perFile` units from one file so the pool spreads over many files; when that leaves the pool short (a
 * small repo), later passes double the limit until the pool is full or the candidates run out.
 */
export function stratifiedSample(candidates: Candidate[], opt: SampleOptions): Candidate[] {
  const random = seededRandom(opt.seed);
  let queues = bandsOf(candidates, opt.bins).map((band) => shuffle(band, random));
  const state: Picking = { picked: [], perFile: new Map(), seen: new Set(), max: opt.max };
  for (let cap = opt.perFile; state.picked.length < opt.max && queues.some((queue) => queue.length > 0); cap *= 2) {
    queues = takeTurns(queues, cap, state);
  }
  return state.picked;
}

/** A source file of a cloned repo that belongs in the pool: its main-language extensions, minus exclusions. */
export interface RepoFile {
  abs: string;
  path: string;
  ext: string;
}

export function repoFiles(dir: string, lang: string, skip: string[] = []): RepoFile[] {
  const extensions = LANG_EXTENSIONS[lang] ?? [lang];
  return walk(dir, { extensions, ignore: [], templates: false })
    .map((abs) => ({ abs, path: relative(dir, abs).split('\\').join('/'), ext: abs.slice(abs.lastIndexOf('.') + 1).toLowerCase() }))
    .filter((file) => !isExcludedPath(file.path) && !skip.some((prefix) => file.path.startsWith(prefix)));
}

/** File text, or `null` when it cannot be read or was written by a generator. */
export function readSource(abs: string): string | null {
  try {
    const text = readFileSync(abs, 'utf8');
    return looksGenerated(text) ? null : withoutTestModule(text);
  } catch {
    return null;
  }
}

/** Every code unit's features in one repo (data units left out), for fitting norms. */
export function repoFeatures(dir: string, lang: string, viewport: Viewport, skip: string[] = []): { files: number; features: FeatureValues[] } {
  const features: FeatureValues[] = [];
  let files = 0;
  for (const file of repoFiles(dir, lang, skip)) {
    const text = readSource(file.abs);
    if (text === null) continue;
    const analyzed = analyzeText(text, { segment: DEFAULT_SEGMENT, viewport });
    if (analyzed.skipped) continue;
    files++;
    for (const unit of analyzed.units) if (unitKind(unit.features) === 'code') features.push(unit.features);
  }
  return { files, features };
}

/** A unit of a repo scored against the model, with its frozen text. */
export interface ScoredSource {
  unit: CorpusUnit;
  badness: number;
}

/** The file's original lines, indentation kept, split the way the grid splits them. */
function linesOf(text: string): string[] {
  return text.replace(/\r\n?/g, '\n').split('\n');
}

function fileUnits(repo: CorpusRepo, file: RepoFile, text: string, scoring: Scoring): ScoredSource[] {
  const scored = scoreText(text, { segment: DEFAULT_SEGMENT, viewport: scoring.viewport, specs: scoring.specs, norms: scoring.norms });
  if (scored.skipped) return [];
  const lines = linesOf(text);
  return scored.units
    .filter((unit) => unit.kind === 'code')
    .filter((unit) => unit.end - unit.start >= UNIT_LINES.min && unit.end - unit.start <= UNIT_LINES.max)
    .map((unit) => {
      const body = lines.slice(unit.start, unit.end).join('\n');
      const startLine = unit.start + 1;
      return {
        badness: unit.badness,
        unit: {
          id: unitId(repo.slug, repo.sha, file.path, startLine, unit.end),
          repo: repo.slug,
          sha: repo.sha,
          path: file.path,
          ext: file.ext,
          lang: langOfExt(file.ext),
          startLine,
          endLine: unit.end,
          text: body,
          hash: textHash(body),
        },
      };
    });
}

/** The model parts needed to score units the way the editor will. */
export interface Scoring {
  norms: Norms;
  specs: FeatureSpec[];
  viewport: Viewport;
}

/** The licence files directly in `dir`, with their text. */
function licenseFilesIn(dir: string): { name: string; text: string }[] {
  try {
    return readdirSync(dir)
      .filter((name) => LICENSE_FILE.test(name))
      .map((name) => ({ name, text: readFileSync(join(dir, name), 'utf8') }));
  } catch {
    return [];
  }
}

/**
 * Whether a folder's own licence file puts it under someone else's terms: a different licence, or holders
 * that are not the repo's. Answers are cached per folder; the repo root is never foreign.
 */
function foreignFolder(root: string, repo: CorpusRepo, own: Set<string>, cache: Map<string, boolean>, folder: string): boolean {
  if (folder === '.' || folder === '') return false;
  const known = cache.get(folder);
  if (known !== undefined) return known;
  const isForeign = (file: { text: string }) => {
    const license = classifyLicense(file.text);
    if (license && license !== repo.license) return true;
    const holders = file.text.split('\n').map(copyrightHolder).filter((holder): holder is string => holder !== null);
    return holders.length > 0 && !holders.some((holder) => isOwnHolder(holder, own));
  };
  const answer = licenseFilesIn(join(root, folder)).some(isForeign) || foreignFolder(root, repo, own, cache, dirname(folder));
  cache.set(folder, answer);
  return answer;
}

/**
 * A test for files whose snippets cannot be published under the repo's licence alone: a header naming a
 * holder that is not the repo's own, or a folder with its own third-party licence.
 */
export function thirdPartyTest(root: string, repo: CorpusRepo, headers: Map<string, string[]>): (path: string) => boolean {
  const own = ownHolders(readFileSync(join(root, repo.licenseFile), 'utf8'), [...headers.values()]);
  const cache = new Map<string, boolean>();
  return (path) => {
    if ((headers.get(path) ?? []).some((holder) => !isOwnHolder(holder, own))) return true;
    return foreignFolder(root, repo, own, cache, dirname(path));
  };
}

/** Every eligible unit of a cloned repo (6–80 lines, code, not excluded, the repo's own), scored against the model. */
export function repoUnits(repo: CorpusRepo, dir: string, scoring: Scoring): { units: ScoredSource[]; thirdParty: string[] } {
  const sources = repoFiles(dir, repo.lang, SKIP_PATHS[repo.slug])
    .map((file) => ({ file, text: readSource(file.abs) }))
    .filter((source): source is { file: RepoFile; text: string } => source.text !== null);
  const headers = new Map(sources.map(({ file, text }) => [file.path, headerHolders(text)]));
  const isThirdParty = thirdPartyTest(dir, repo, headers);

  const units: ScoredSource[] = [];
  const thirdParty: string[] = [];
  for (const { file, text } of sources) {
    if (isThirdParty(file.path)) thirdParty.push(file.path);
    else units.push(...fileUnits(repo, file, text, scoring));
  }
  return { units, thirdParty };
}

/** The repo's pool: a stratified, seeded sample of its eligible units, ordered by path and line. */
export function poolOf(repo: CorpusRepo, scored: ScoredSource[], opt: SampleOptions): CorpusUnit[] {
  const byHash = new Map(scored.map((entry) => [entry.unit.hash, entry.unit]));
  const candidates = scored.map((entry) => ({ path: entry.unit.path, badness: entry.badness, hash: entry.unit.hash }));
  const picked = stratifiedSample(candidates, { ...opt, seed: `${opt.seed}:${repo.slug}` });
  return picked
    .map((candidate) => byHash.get(candidate.hash)!)
    .sort((a, b) => a.path.localeCompare(b.path) || a.startLine - b.startLine);
}
