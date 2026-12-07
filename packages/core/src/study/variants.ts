import type { ShapeModel } from '../model/model.js';
import type { CorpusUnit, VariantUnit, Vote } from './types.js';
import { unitPoint } from './votes.js';

/** What voters chose on one kind of change, in one direction (`from` → `to`). */
export interface VariantRow {
  axis: string;
  /** The two forms, alphabetically, so both directions of an axis land on one row. */
  forms: [string, string];
  /** Decisive answers that picked each form, and "about the same". */
  picked: [number, number];
  same: number;
  /** How often the model's lower badness pointed at the form the voter picked (decisive answers only). */
  modelAgrees: number;
  /** Answers per view (normal, squint, blur). */
  views: Record<string, number>;
}

const isVariant = (unit: CorpusUnit | undefined): unit is VariantUnit => Boolean(unit && 'base' in unit);

/**
 * Variant votes grouped by axis and pair of forms. A vote's variant side says which form each side is in: the
 * variant is in its `to` form and the base in its `from` form.
 */
export function variantReport(votes: Vote[], units: Map<string, CorpusUnit>, model: ShapeModel): VariantRow[] {
  const rows = new Map<string, VariantRow>();
  for (const vote of votes) {
    if (vote.kind !== 'variant' || vote.choice === 'skip') continue;
    const a = units.get(vote.a);
    const b = units.get(vote.b);
    const variant = isVariant(a) ? a : isVariant(b) ? b : undefined;
    if (!a || !b || !variant) continue;

    const formOf = (unit: CorpusUnit) => (unit === variant ? variant.to : variant.from);
    const forms = [variant.from, variant.to].sort() as [string, string];
    const key = `${variant.axis}\n${forms.join('\n')}`;
    const row = rows.get(key) ?? { axis: variant.axis, forms, picked: [0, 0], same: 0, modelAgrees: 0, views: {} };
    row.views[vote.view ?? 'normal'] = (row.views[vote.view ?? 'normal'] ?? 0) + 1;

    if (vote.choice === 'same') row.same++;
    else {
      const chosen = vote.choice === 'a' ? a : b;
      const other = chosen === a ? b : a;
      row.picked[forms.indexOf(formOf(chosen))]++;
      if (unitPoint(chosen, model).badness < unitPoint(other, model).badness) row.modelAgrees++;
    }
    rows.set(key, row);
  }
  return [...rows.values()].sort((left, right) => left.axis.localeCompare(right.axis));
}

/** The report as a markdown table. */
export function variantMarkdown(rows: VariantRow[]): string {
  const lines = ['| axis | form A | form B | picked A | picked B | same | model agrees |', '|---|---|---|---|---|---|---|'];
  for (const row of rows) {
    const decisive = row.picked[0] + row.picked[1];
    const pct = (n: number) => (decisive ? `${Math.round((100 * n) / decisive)}%` : '–');
    lines.push(
      `| ${row.axis} | ${row.forms[0]} | ${row.forms[1]} | ${row.picked[0]} (${pct(row.picked[0])}) | ${row.picked[1]} (${pct(row.picked[1])}) | ${row.same} | ${pct(row.modelAgrees)} |`,
    );
  }
  return lines.join('\n');
}
