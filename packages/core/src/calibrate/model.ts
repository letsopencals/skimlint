import { readFileSync } from 'node:fs';
import { FEATURES, type FeatureSpec } from '../features/index.js';
import type { Model } from './fit.js';

export function loadModel(file: string): Model {
  const m = JSON.parse(readFileSync(file, 'utf8')) as Model;
  if (m.version !== 1) throw new Error(`unsupported model version ${m.version}`);
  return m;
}

/** The feature registry with the model's weights; features the model does not name weigh 0. */
export function specsFromModel(m: Model): FeatureSpec[] {
  return FEATURES.map((f) => ({ ...f, weight: m.weights[f.key] ?? 0 }));
}
