import { type FeatureContext, type FeatureValues, mean } from './context.js';

/** The left edge: how deep, how heavy and how jagged the indentation staircase is. */
export function staircase({ lines, baseIndent, indentUnit }: FeatureContext): FeatureValues {
  const depths = lines.filter((l) => !l.blank).map((l) => Math.max(0, (l.indent - baseIndent) / indentUnit));
  let steps = 0;
  for (let k = 1; k < depths.length; k++) steps += Math.abs(depths[k] - depths[k - 1]);
  return {
    depth_max: depths.length ? Math.max(...depths) : 0,
    depth_mean: mean(depths),
    jaggedness: depths.length ? steps / depths.length : 0,
    deep_share: depths.length ? depths.filter((d) => d >= 4).length / depths.length : 0,
  };
}
