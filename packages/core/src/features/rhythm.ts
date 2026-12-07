import { type FeatureContext, type FeatureValues, quantile } from './context.js';

/** Paragraphs = runs of non-blank lines. Does the code breathe in steps, or is it one wall, or confetti? */
export function rhythm({ lines }: FeatureContext): FeatureValues {
  const paras: number[] = [];
  let run = 0;
  let blanks = 0;
  for (const l of lines) {
    if (l.blank) {
      blanks++;
      if (run > 0) paras.push(run);
      run = 0;
    } else run++;
  }
  if (run > 0) paras.push(run);
  const inked = lines.length - blanks;
  const paraMax = paras.length ? Math.max(...paras) : 0;
  return {
    para_max: paraMax,
    para_p50: quantile(paras, 0.5),
    monolith_share: inked ? paraMax / inked : 0,
    overblank: paras.length >= 4 ? paras.filter((p) => p === 1).length / paras.length : 0,
    blank_ratio: lines.length ? blanks / lines.length : 0,
  };
}
