import {
  personalModel as corePersonalModel, readingProfile as coreReadingProfile,
  type CorpusUnit, type ReadingProfile, type ShapeModel, type Vote,
} from 'skimlint';
import type { StudyUnit } from './corpus';

export type { ReadingProfile };

const corpusUnits = (units: Map<string, StudyUnit>): Map<string, CorpusUnit> =>
  new Map([...units].map(([id, entry]) => [id, entry.unit]));

/** The voter's reading profile and downloadable personal model, both from the core library. */
export function profileAndModel(votes: Vote[], units: Map<string, StudyUnit>, model: ShapeModel): { profile: ReadingProfile; model: ShapeModel } {
  const plain = corpusUnits(units);
  return { profile: coreReadingProfile(votes, plain, model), model: corePersonalModel(votes, plain, model) };
}
