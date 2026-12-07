import { Cls } from '../grid/classes.js';
import type { GridLine } from '../grid/grid.js';
import type { FeatureContext, FeatureValues } from './context.js';

/** Short words that are idiomatic in most languages, not abbreviations. */
const STOP = new Set([
  'if', 'in', 'is', 'of', 'to', 'on', 'at', 'as', 'by', 'do', 'or', 'no', 'ok', 'up',
  'id', 'fn', 'go', 'db', 'io', 'ui', 'i', 'js', 'ts', 'gt', 'lt', 'eq', 'ne', 'px', 'em',
]);

export const LONG_WORD = 30;

/** Names counted over a unit, plus its ink and comment cells. */
interface NameTally {
  total: number;
  short: number;
  long: number;
  nameLen: number;
  vocab: Set<string>;
  ink: number;
  comment: number;
}

function countName(name: string, tally: NameTally): void {
  if (!/[\p{L}\d]/u.test(name)) return;
  tally.total++;
  tally.nameLen += name.length;
  tally.vocab.add(name);
  if (name.length <= 2 && !STOP.has(name.toLowerCase())) tally.short++;
  if (name.length > LONG_WORD) tally.long++;
}

/** Count one line's ink and comment cells, and each run of word cells as a name. */
function tallyLine(line: GridLine, tally: NameTally): void {
  const { text, cls } = line;
  let i = 0;

  while (i < text.length) {
    if (cls[i] !== Cls.Space) tally.ink++;
    if (cls[i] === Cls.Comment) tally.comment++;
    if (cls[i] !== Cls.Word) {
      i++;
      continue;
    }

    let end = i;
    while (end < text.length && cls[end] === Cls.Word) end++;
    tally.ink += end - i - 1;
    countName(text.slice(i, end).replace(/^\$/, ''), tally);
    i = end;
  }
}

/** The shape of the names in code cells (comments and strings excluded), without reading them. */
export function words({ lines }: FeatureContext): FeatureValues {
  const tally: NameTally = { total: 0, short: 0, long: 0, nameLen: 0, vocab: new Set(), ink: 0, comment: 0 };
  for (const line of lines) tallyLine(line, tally);

  const { total, vocab, ink } = tally;
  return {
    short_word_share: total ? tally.short / total : 0,
    long_word_share: total ? tally.long / total : 0,
    comment_share: ink ? tally.comment / ink : 0,
    vocabulary: vocab.size,
    // Herdan's C = log V / log N: how many distinct names per name used, roughly independent of size.
    vocab_richness: total > 1 && vocab.size > 1 ? Math.log(vocab.size) / Math.log(total) : 0,
    name_len_mean: total ? tally.nameLen / total : 0,
  };
}
