import { Cls } from '../grid/classes.js';
import { codeText, type GridLine, isStructural } from '../grid/grid.js';
import { type FeatureContext, type FeatureValues, quantile } from './context.js';

/** Ink cells of a unit, counted by kind, and the deepest bracket nesting seen within one line. */
interface InkTally {
  ink: number;
  symbols: number;
  literals: number;
  comments: number;
  nestMax: number;
}

function countCell(tally: InkTally, cls: number): void {
  tally.ink++;
  if (cls === Cls.Symbol || cls === Cls.Bracket) tally.symbols++;
  else if (cls === Cls.String || cls === Cls.Digit) tally.literals++;
  else if (cls === Cls.Comment) tally.comments++;
}

/** Add one line's ink cells to `tally`; returns the line's number of runs (same-class stretches of ink). */
function tallyLine(line: GridLine, tally: InkTally): number {
  let runs = 0;
  let prev = -1;
  let depth = 0;

  for (let i = 0; i < line.text.length; i++) {
    const cls = line.cls[i];
    if (cls === Cls.Space) {
      prev = -1;
      continue;
    }

    if (cls !== prev) runs++;
    prev = cls;
    countCell(tally, cls);
    if (cls !== Cls.Bracket) continue;

    if ('([{'.includes(line.text[i])) tally.nestMax = Math.max(tally.nestMax, ++depth);
    else depth = Math.max(0, depth - 1);
  }

  return runs;
}

/** How much ink each line carries, how fragmented it is, and how much of it is symbols. */
export function density({ lines }: FeatureContext): FeatureValues {
  const tally: InkTally = { ink: 0, symbols: 0, literals: 0, comments: 0, nestMax: 0 };
  const inks: number[] = [];
  const runs: number[] = [];
  for (const line of lines) {
    if (line.blank) continue;
    inks.push(line.ink);
    runs.push(tallyLine(line, tally));
  }

  const { ink, symbols, literals, comments } = tally;
  const structural = lines.filter(isStructural);
  const commaEnded = structural.filter((line) => codeText(line).endsWith(',')).length;

  return {
    ink_total: ink,
    ink_p90: quantile(inks, 0.9),
    runs_p90: quantile(runs, 0.9),
    symbol_ratio: ink ? symbols / ink : 0,
    inline_nesting_max: tally.nestMax,
    literal_share: ink - comments > 0 ? literals / (ink - comments) : 0,
    comma_end_share: structural.length ? commaEnded / structural.length : 0,
  };
}
