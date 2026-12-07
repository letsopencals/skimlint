/**
 * Shared formats for the public study: the open-source snippet pool, votes and voter profiles.
 * Files: data/corpus/manifest.json, data/corpus/units/<owner>__<repo>.jsonl,
 * data/votes/<rater>/<batch>.jsonl, data/votes/<rater>/profile.json (rater ids are path-safe).
 */

/** One open-source repository in the pool, pinned to a commit. */
export interface CorpusRepo {
  /** GitHub `owner/name`. */
  slug: string;
  /** Full 40-character commit SHA the units were taken from. */
  sha: string;
  /** SPDX id read from the repo's licence file at `sha`, e.g. `MIT`, `Apache-2.0`, `BSD-3-Clause`. */
  license: string;
  /** Path of that licence file in the repo. */
  licenseFile: string;
  /** Main language family of the units taken from it: php, ts, tsx, js, py, go, rs, java, rb, kt, … */
  lang: string;
  /** What kind of project it is, for stratifying: web-backend, web-frontend, library, cli, infra, data, … */
  kind: string;
}

export interface CorpusManifest {
  version: 1;
  createdAt: string;
  repos: CorpusRepo[];
}

/** One code unit in the pool. Text is frozen, so a vote that names this id stays valid forever. */
export interface CorpusUnit {
  /** `<slug>@<sha7>:<path>#L<start>-<end>`. */
  id: string;
  repo: string;
  sha: string;
  path: string;
  /** File extension without the dot (`py`, `tsx`), used for highlighting. */
  ext: string;
  lang: string;
  startLine: number;
  endLine: number;
  text: string;
  /** First 16 hex chars of sha256(text). */
  hash: string;
}

/**
 * A rewritten copy of a corpus unit that changes one thing (data/corpus/variants.jsonl). Shown against its base as
 * a `variant` pair, it asks one precise question: which of the two forms reads better. Keeps the base's repo, sha,
 * path and lines, so the source and licence shown after an answer are the base's; the text is the rewrite.
 */
export interface VariantUnit extends CorpusUnit {
  /** `<base id>~<axis>`. */
  id: string;
  /** Id of the unit it was rewritten from. */
  base: string;
  /** What changed, as an axis: nesting, branching, extraction, paragraphs, naming, … */
  axis: string;
  /** The base's form and the variant's form on that axis, e.g. `nested` → `early-return`. */
  from: string;
  to: string;
  /** One plain sentence describing the change, shown after the answer. */
  change: string;
}

export type VoteChoice = 'a' | 'b' | 'same' | 'skip';

/**
 * How the pair was drawn: as code, as shapes only (every word a bar in its syntax colour, letters gone), or
 * blurred. The squint and blur views ask whether the outline alone decides a vote.
 */
export type VoteView = 'normal' | 'squint' | 'blur';

/** Why the pair was shown: a normal pair, a mirrored repeat of an earlier one, or a clear check pair. */
export type PairKind = 'pair' | 'repeat' | 'check' | 'variant';

/** One answer. `a` is the unit shown on the left. */
export interface Vote {
  v: 1;
  /** `gh-<login>` (hosted) or `local-<name>` (local mode). Lowercase, path-safe. */
  rater: string;
  a: string;
  b: string;
  choice: VoteChoice;
  kind: PairKind;
  /** For a repeat: `seq` of the vote it repeats (shown mirrored). */
  repeatOf?: number;
  /** Time from the pair being shown to the answer, as measured by the page. */
  ms: number;
  /** When the server issued the pair (hosted mode stamps it; voters can't forge it). */
  servedAt?: string;
  /** When the answer was given (ISO). */
  at: string;
  /** 0-based position in this rater's whole history. */
  seq: number;
  /** How the pair was drawn; absent means `normal`. */
  view?: VoteView;
  /** Which highlighting theme the code was shown in. */
  theme?: string;
  /** `study@<version>`. */
  client: string;
}

export type Years = '0-2' | '3-5' | '6-10' | '10+';
export type AiShare = 'none' | 'some' | 'most';

export interface Profile {
  v: 1;
  rater: string;
  /** Language family codes, as in CorpusRepo.lang. */
  languages: { daily: string[]; used: string[]; never: string[] };
  years?: Years;
  editor?: string;
  theme?: string;
  aiShare?: AiShare;
  /** The voter agreed that their handle, choices and timings are published. */
  consent: boolean;
  at: string;
}
