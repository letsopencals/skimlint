import { variantMarkdown, variantReport } from './variants.js';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { DEFAULT_MODEL, loadModel, type ShapeModel } from '../model/model.js';
import { checkBatch, formatCheckMarkdown, type Verdict } from './check.js';
import { personalModel, readingProfile } from './profile.js';
import { candidateModel, DEFAULT_TRAIN, formatTrainReport, train } from './train.js';
import { RATER_ID, readCorpus, readVotes } from './votes.js';

const USAGE = `skimlint study: vote checks, training and reading profiles

Usage:
  skimlint study check <rater-dir|file...> [--corpus data/corpus] [--model FILE] [--format md|json]
  skimlint study train [--votes data/votes] [--corpus data/corpus] [--current FILE] [--out .cache/candidate]
                        [--min-raters 20] [--cap 150] [--margin 0.02] [--lambdas 1,3,10,30] [--folds 10]
  skimlint study variants [votes dir] [--corpus data/corpus]   per kind of rewrite: what voters chose
  skimlint study profile <rater> [--votes data/votes] [--corpus data/corpus] [--model FILE] [--out FILE]

Exit codes:
  check    0 clean, 10 flagged, 11 rejected
  train    0 propose the candidate, 10 keep the current model
  any      1 usage or input error`;

export const EXIT = { ok: 0, error: 1, flagged: 10, rejected: 11, keep: 10 } as const;

const VERDICT_EXIT: Record<Verdict, number> = { clean: EXIT.ok, flagged: EXIT.flagged, rejected: EXIT.rejected };

function loadCorpus(dir: string) {
  const corpus = readCorpus(resolve(dir));
  if (corpus.units.size === 0) throw new Error(`no corpus units under ${dir}: ${corpus.errors.join('; ')}`);
  for (const error of corpus.errors.slice(0, 10)) console.error(`corpus: ${error}`);
  return corpus;
}

const modelFrom = (file: string | undefined): ShapeModel => loadModel(resolve(file ?? DEFAULT_MODEL));

function check(args: string[]): number {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: { corpus: { type: 'string', default: 'data/corpus' }, model: { type: 'string' }, format: { type: 'string', default: 'md' } },
  });
  if (positionals.length === 0) throw new Error('study check needs a rater directory or vote files');
  const missing = positionals.filter((path) => !existsSync(path));
  if (missing.length > 0) throw new Error(`not found: ${missing.join(', ')}`);

  const corpus = loadCorpus(values.corpus!);
  const data = readVotes(positionals.map((p) => resolve(p)), corpus.units);
  const report = checkBatch(data, corpus.units, modelFrom(values.model));
  console.log(values.format === 'json' ? JSON.stringify(report, null, 1) : formatCheckMarkdown(report));
  return VERDICT_EXIT[report.verdict];
}

const numberList = (text: string) => text.split(',').map(Number).filter((n) => Number.isFinite(n) && n > 0);

function trainCommand(args: string[]): number {
  const { values } = parseArgs({
    args,
    options: {
      votes: { type: 'string', default: 'data/votes' },
      corpus: { type: 'string', default: 'data/corpus' },
      current: { type: 'string' },
      out: { type: 'string', default: '.cache/candidate' },
      'min-raters': { type: 'string', default: String(DEFAULT_TRAIN.minRaters) },
      cap: { type: 'string', default: String(DEFAULT_TRAIN.cap) },
      margin: { type: 'string', default: String(DEFAULT_TRAIN.margin) },
      lambdas: { type: 'string', default: DEFAULT_TRAIN.lambdas.join(',') },
      folds: { type: 'string', default: String(DEFAULT_TRAIN.folds) },
    },
  });
  const corpus = loadCorpus(values.corpus!);
  const current = modelFrom(values.current);
  const data = existsSync(values.votes!) ? readVotes([resolve(values.votes!)], corpus.units) : { votes: [], profiles: new Map(), errors: [] };
  for (const error of data.errors.slice(0, 20)) console.error(`votes: ${error.message}`);

  const result = train(data.votes, data.profiles, corpus.units, current, {
    minRaters: Number(values['min-raters']),
    cap: Number(values.cap),
    margin: Number(values.margin),
    lambdas: numberList(values.lambdas!),
    folds: Number(values.folds),
  });
  const units = [...corpus.units.values()];
  const candidate = candidateModel(result, current, units, `community-${new Date().toISOString().slice(0, 10)}`);
  const report = formatTrainReport(result, current, candidate, units);

  const out = resolve(values.out!);
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'model.json'), JSON.stringify(candidate, null, 1) + '\n');
  writeFileSync(join(out, 'report.md'), report + '\n');
  writeFileSync(join(out, 'summary.json'), JSON.stringify({ propose: result.gate.propose, raters: result.raters, lambda: result.lambda, conditions: result.gate.conditions }, null, 1) + '\n');
  console.log(report);
  return result.gate.propose ? EXIT.ok : EXIT.keep;
}

function profile(args: string[]): number {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      votes: { type: 'string', default: 'data/votes' },
      corpus: { type: 'string', default: 'data/corpus' },
      model: { type: 'string' },
      out: { type: 'string' },
    },
  });
  const rater = positionals[0];
  if (!rater || !RATER_ID.test(rater)) throw new Error('study profile needs a rater id like gh-octocat');
  const dir = join(resolve(values.votes!), rater);
  if (!existsSync(dir)) throw new Error(`no votes for ${rater} in ${dir}`);

  const corpus = loadCorpus(values.corpus!);
  const model = modelFrom(values.model);
  const { votes } = readVotes([dir], corpus.units);
  console.log(JSON.stringify(readingProfile(votes, corpus.units, model), null, 1));
  if (values.out) writeFileSync(resolve(values.out), JSON.stringify(personalModel(votes, corpus.units, model), null, 1) + '\n');
  return EXIT.ok;
}

/** `study variants [votes dir]`: what voters chose on each kind of one-change rewrite, and whether the model agrees. */
function variants(args: string[]): number {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: { corpus: { type: 'string', default: 'data/corpus' }, model: { type: 'string' } },
  });
  const corpus = loadCorpus(values.corpus!);
  const { votes } = readVotes([resolve(positionals[0] ?? 'data/votes')], corpus.units);
  console.log(variantMarkdown(variantReport(votes, corpus.units, modelFrom(values.model))));
  return EXIT.ok;
}

const COMMANDS: Record<string, (args: string[]) => number> = { check, train: trainCommand, profile, variants };

/** `skimlint study <command> …`; returns the process exit code. */
export function cmdStudy(args: string[]): number {
  const [command, ...rest] = args;
  const run = COMMANDS[command ?? ''];
  if (!run) {
    console.log(USAGE);
    return command === undefined || command === 'help' ? EXIT.ok : EXIT.error;
  }
  try {
    return run(rest);
  } catch (error) {
    console.error(`skimlint study ${command}: ${(error as Error).message}`);
    return EXIT.error;
  }
}
