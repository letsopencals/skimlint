// Public library entry: what other packages in this repo (the study app, the editor extension) and
// outside users import.
export * from './study/types.js';
export { analyzeText, scoreText, scanPaths, DEFAULT_SCAN, type ScanOptions, type ScanResult, type UnitResult, type ScoredUnit } from './scan/scan.js';
export { FEATURES, computeFeatures, type FeatureSpec } from './features/index.js';
export { fitNorms, zScores, score, exposure, EXPOSURE_LINES, type Norms } from './score/score.js';
export { specsFor, DEFAULT_WEIGHTS, WEIGHT_SETS } from './features/weights.js';
export { buildModel, loadModel, findModel, specsOf, DEFAULT_MODEL, type ShapeModel } from './model/model.js';
export { DEFAULT_VIEWPORT, type Viewport } from './config.js';
export { readingProfile, personalModel, plainLabel, type ReadingProfile, type ProfileDriver } from './study/profile.js';
export { isFunctionLike } from './study/units.js';
