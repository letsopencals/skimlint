import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildGrid } from '../src/grid/grid.js';
import { inferIndentUnit } from '../src/segment/indent.js';
import { isContainerHeader, segment } from '../src/segment/units.js';

const fixture = (name: string) => buildGrid(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8')).lines;

/** Units as 1-based inclusive ranges plus the header text, for readable assertions. */
const units = (name: string) => {
  const lines = fixture(name);
  return segment(lines).units.map((u) => `${u.start + 1}-${u.end} ${lines[u.start].text.trim()}`);
};

describe('indent unit', () => {
  it('infers 2, 4 and tab-expanded steps', () => {
    expect(inferIndentUnit(fixture('nest.ts'))).toBe(2);
    expect(inferIndentUnit(fixture('psr.php'))).toBe(4);
    expect(inferIndentUnit(fixture('sample.go'))).toBe(4);
  });
});

describe('container headers', () => {
  it.each([
    ['class PlantingPlanner', true],
    ['export default abstract class Foo extends Bar {', true],
    ["describe('stations', () => {", true],
    ['impl Display for Foo {', true],
    ['public function classify($x)', false],
    ['<div className="card">', false],
    ['const x = { class: "a" }', false],
  ])('%s → %s', (header, expected) => {
    expect(isContainerHeader(header)).toBe(expected);
  });
});

describe('segmentation', () => {
  it('PHP PSR-12: Allman braces, docblocks, multi-line signatures', () => {
    expect(units('psr.php')).toEqual(['19-24 public function sowable(int $week): array', '26-35 public function summary(']);
  });

  it('NestJS: decorators stay outside, methods and a top-level arrow are units', () => {
    expect(units('nest.ts')).toEqual([
      '8-14 async findOne(@Param(\'code\') code: string): Promise<StationView> {',
      "17-23 async nearby(@Query('km') km = 5): Promise<StationView[]> {",
      '26-33 export const crowdLabel = (n: number, peak: boolean, late: boolean): string =>',
    ]);
  });

  it('React: a component is one unit, closers with deps included', () => {
    expect(units('component.tsx')).toEqual(['1-15 export function WeatherBadge({ city, unit }: Props) {']);
  });

  it('Python: indentation-only blocks; class is a container; docstring is not structure', () => {
    expect(units('sample.py')).toEqual(['9-14 def duration(self):', '17-20 def blend(a, b):']);
  });

  it('Go with tabs', () => {
    expect(units('sample.go')).toEqual(['3-12 func Sum(readings []Reading) (int, error) {']);
  });

  it('a class whose generic list spans lines (`> {`) is still a container', () => {
    const src = [
      'export class Repo extends Base<',
      '    A,',
      '    B',
      '> {',
      '    constructor(p: P) {',
      '        super(p);',
      '        this.x = 1;',
      '    }',
      '',
      '    find(id: string) {',
      '        const r = this.get(id);',
      '        return r;',
      '    }',
      '}',
    ].join('\n');
    const lines = buildGrid(src).lines;
    expect(segment(lines).units.map((u) => lines[u.start].text.trim())).toEqual(['constructor(p: P) {', 'find(id: string) {']);
  });

  it('a function made of two big blocks stays one unit', () => {
    const src = [
      'function run() {',
      '  for (const a of xs) {',
      '    one(a);',
      '    two(a);',
      '  }',
      '  if (ok) {',
      '    three();',
      '    four();',
      '  }',
      '}',
    ].join('\n');
    expect(segment(buildGrid(src).lines).units).toEqual([{ start: 0, end: 10, indent: 0 }]);
  });
});
