import { readFileSync } from 'node:fs';
import { Cls } from '../grid/classes.js';
import { buildGrid, type GridLine } from '../grid/grid.js';
import { FEATURES } from '../features/index.js';
import { quantile } from '../features/context.js';
import type { ScanResult, UnitResult } from '../scan/scan.js';
import { thumbnail } from './svg.js';

const LABEL = Object.fromEntries(FEATURES.map((f) => [f.key, f.label]));

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fmt = (n: number, d = 2) => (Number.isInteger(n) ? String(n) : n.toFixed(d));

/** One line of code as HTML: a span per run of a glyph class (CSS class `t<cls>`); spaces stay bare. */
function lineHtml(line: GridLine): string {
  let html = '';
  let start = 0;
  while (start < line.text.length) {
    const cls = line.cls[start];
    let end = start + 1;
    while (end < line.text.length && line.cls[end] === cls) end++;

    const text = esc(line.text.slice(start, end));
    html += cls === Cls.Space ? text : `<span class="t${cls}">${text}</span>`;
    start = end;
  }
  return html;
}

/** Code as skimlint sees it: each run coloured by its glyph class. */
export function codeView(lines: GridLine[], firstLine: number): string {
  return lines.map((line, i) => `<span class="ln">${firstLine + i}</span>${lineHtml(line)}`).join('\n');
}

function unitLines(u: UnitResult, cache: Map<string, GridLine[]>): GridLine[] {
  let lines = cache.get(u.abs);
  if (!lines) {
    lines = buildGrid(readFileSync(u.abs, 'utf8')).lines;
    cache.set(u.abs, lines);
  }
  return lines.slice(u.startLine - 1, u.endLine);
}

function card(u: UnitResult, rank: number, cache: Map<string, GridLine[]>): string {
  const lines = unitLines(u, cache);
  const drivers = u.drivers
    .map((d) => `<span class="chip" title="${esc(LABEL[d.key] ?? d.key)}">${esc(d.key)} <b>${d.z >= 0 ? '+' : ''}${fmt(d.z, 1)}σ</b></span>`)
    .join('');
  const feats = FEATURES.map(
    (f) => `<tr><td>${esc(f.key)}</td><td>${fmt(u.features[f.key] ?? 0)}</td><td>${fmt(u.z[f.key] ?? 0, 1)}</td><td>${esc(f.label)}</td></tr>`,
  ).join('');
  return `<article class="card">
  <header>
    <span class="rank">#${rank}</span>
    <span class="bad">${fmt(u.badness)}</span>
    <span class="pct" title="shape (per-line look) × exposure (log of size)">= ${fmt(u.shape)} × ${fmt(u.exposure)}</span>
    <span class="pct">p${Math.round(u.percentile)}</span>
    <span class="loc" title="${esc(u.abs)}">${esc(u.root)}/${esc(u.path)}<span class="range">:${u.startLine}–${u.endLine}</span></span>
    <span class="size">${u.features.lines} lines</span>
  </header>
  <div class="drivers">${drivers || '<span class="muted">no feature above the median</span>'}</div>
  <div class="thumbwrap">${thumbnail(lines)}</div>
  <details><summary>code</summary><pre class="code">${codeView(lines, u.startLine)}</pre></details>
  <details><summary>all features</summary><table class="feat"><thead><tr><th>feature</th><th>value</th><th>z</th><th></th></tr></thead><tbody>${feats}</tbody></table></details>
</article>`;
}

type BadnessGroup = [key: string, badness: number[]];

/** Every unit's badness, grouped once by its repo root and once by its `.ext`. */
function badnessGroups(result: ScanResult): BadnessGroup[] {
  const groups = new Map<string, number[]>();
  for (const unit of result.units) {
    for (const key of [`${unit.root}`, `.${unit.ext}`]) {
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(unit.badness);
    }
  }
  return [...groups];
}

/** Repos before extensions; within each kind, the group with the most units first. */
function reposFirstThenLargest([firstKey, first]: BadnessGroup, [secondKey, second]: BadnessGroup): number {
  const firstIsExt = firstKey.startsWith('.');
  const secondIsExt = secondKey.startsWith('.');
  if (firstIsExt === secondIsExt) return second.length - first.length;

  return firstIsExt ? 1 : -1;
}

function breakdownRow([key, badness]: BadnessGroup): string {
  const median = fmt(quantile(badness, 0.5));
  const p90 = fmt(quantile(badness, 0.9));
  const max = fmt(Math.max(...badness));

  return `<tr><td>${esc(key)}</td><td>${badness.length}</td><td>${median}</td><td>${p90}</td><td>${max}</td></tr>`;
}

function breakdown(result: ScanResult): string {
  const rows = badnessGroups(result).sort(reposFirstThenLargest).map(breakdownRow).join('');
  const head = '<tr><th>repo / extension</th><th>units</th><th>median</th><th>p90</th><th>max</th></tr>';

  return `<table class="grid"><thead>${head}</thead><tbody>${rows}</tbody></table>`;
}

export interface ReportOptions {
  top: number;
  best: number;
}

export function renderReport(r: ScanResult, opt: ReportOptions = { top: 50, best: 12 }): string {
  const cache = new Map<string, GridLine[]>();
  const worst = r.units.slice(0, opt.top).map((u, i) => card(u, i + 1, cache)).join('\n');
  const best = r.units
    .slice(-opt.best)
    .reverse()
    .map((u, i) => card(u, r.units.length - i, cache))
    .join('\n');
  const files = r.files
    .slice(0, 30)
    .map(
      (f, i) =>
        `<tr><td>${i + 1}</td><td>${fmt(f.badness)}</td><td>p${Math.round(f.percentile)}</td><td class="loc">${esc(f.root)}/${esc(f.path)}</td><td>${f.lines}</td><td>${f.units}</td></tr>`,
    )
    .join('');
  const rank = new Map(r.units.map((u, i) => [u.id, i + 1]));
  const roots = [...new Set(r.units.map((u) => u.root))];
  const perRepo = roots
    .map((root) => {
      const top = r.units.filter((u) => u.root === root).slice(0, 5);
      return `<h3>${esc(root)}</h3><div class="cards">${top.map((u) => card(u, rank.get(u.id) ?? 0, cache)).join('\n')}</div>`;
    })
    .join('\n');
  const data = r.data
    .slice(0, 20)
    .map(
      (u) =>
        `<tr><td>${u.features.lines}</td><td>${fmt(u.features.comma_end_share ?? 0)}</td><td>${fmt(u.features.literal_share ?? 0)}</td><td class="loc">${esc(u.root)}/${esc(u.path)}:${u.startLine}–${u.endLine}</td></tr>`,
    )
    .join('');
  const legend = ['word', 'digit', 'symbol', 'bracket', 'string', 'comment']
    .map((n, i) => `<span class="key"><svg width="18" height="8"><rect class="c${i + 1}" width="18" height="8"/></svg>${n}</span>`)
    .join('');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>skimlint report</title>
<style>
:root {
  --bg: #f7f7f5; --panel: #ffffff; --ink: #1d1d1f; --muted: #6b6b70; --line: #e3e3e0; --accent: #c2410c;
  --word: #4b5563; --digit: #d97706; --symbol: #7c3aed; --bracket: #0d9488; --string: #16a34a; --comment: #a3a3a3;
}
@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) {
    --bg: #141416; --panel: #1c1c1f; --ink: #ececee; --muted: #9a9aa2; --line: #2c2c31; --accent: #fb923c;
    --word: #b8bcc6; --digit: #fbbf24; --symbol: #a78bfa; --bracket: #2dd4bf; --string: #4ade80; --comment: #5f5f66;
  }
}
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--ink); font: 14px/1.5 ui-sans-serif, system-ui, -apple-system, sans-serif; }
main { max-width: 1280px; margin: 0 auto; padding: 24px 16px 64px; }
h1 { font-size: 22px; margin: 0 0 4px; }
h2 { font-size: 16px; margin: 32px 0 12px; }
h3 { font-size: 14px; margin: 20px 0 8px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
.muted, .meta { color: var(--muted); }
.legend { display: flex; flex-wrap: wrap; gap: 12px; margin: 12px 0; }
.key { display: inline-flex; align-items: center; gap: 6px; color: var(--muted); }
.c1 { fill: var(--word); } .c2 { fill: var(--digit); } .c3 { fill: var(--symbol); }
.c4 { fill: var(--bracket); } .c5 { fill: var(--string); } .c6 { fill: var(--comment); }
.t1 { color: var(--word); } .t2 { color: var(--digit); } .t3 { color: var(--symbol); }
.t4 { color: var(--bracket); } .t5 { color: var(--string); } .t6 { color: var(--comment); font-style: italic; }
table { border-collapse: collapse; width: 100%; }
th, td { text-align: left; padding: 4px 8px; border-bottom: 1px solid var(--line); vertical-align: top; }
th { color: var(--muted); font-weight: 500; }
.tablewrap { overflow-x: auto; background: var(--panel); border: 1px solid var(--line); border-radius: 8px; }
.cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(340px, 1fr)); gap: 12px; }
.card { background: var(--panel); border: 1px solid var(--line); border-radius: 8px; padding: 12px; min-width: 0; }
.card header { display: flex; flex-wrap: wrap; align-items: baseline; gap: 8px; }
.rank { color: var(--muted); }
.bad { font-weight: 700; color: var(--accent); }
.pct, .size { color: var(--muted); font-size: 12px; }
.loc { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; word-break: break-all; flex-basis: 100%; }
.range { color: var(--muted); }
.drivers { display: flex; flex-wrap: wrap; gap: 4px; margin: 8px 0; }
.chip { font-size: 11px; border: 1px solid var(--line); border-radius: 999px; padding: 1px 8px; color: var(--muted); }
.chip b { color: var(--ink); font-weight: 600; }
.thumbwrap { overflow: auto; max-height: 520px; padding: 4px 0; }
.thumb { display: block; }
details { margin-top: 6px; }
summary { cursor: pointer; color: var(--muted); font-size: 12px; }
pre.code { font: 11px/1.45 ui-monospace, SFMono-Regular, Menlo, monospace; overflow: auto; max-height: 480px; background: var(--bg); padding: 8px; border-radius: 6px; }
.ln { display: inline-block; width: 4ch; margin-right: 1ch; color: var(--comment); text-align: right; user-select: none; }
table.feat { font-size: 12px; }
</style>
</head>
<body>
<main>
  <h1>skimlint report</h1>
  <div class="meta">${r.meta.files} files · ${r.meta.units} code units · ${r.meta.dataUnits} data units · ${r.meta.skipped.length} skipped · ${(r.meta.millis / 1000).toFixed(1)}s · ${esc(r.meta.createdAt)}</div>
  <div class="meta">${r.meta.roots.map(esc).join(' · ')}</div>
  <p class="muted">Pre-calibration: equal hand-set weights, features normalised against this scan. Badness is relative to this corpus (0 ≈ typical, higher is worse); the percentile is the unit's rank among all units.</p>
  <div class="legend">${legend}</div>

  <h2>By repo and extension</h2>
  <div class="tablewrap">${breakdown(r)}</div>

  <h2>Worst ${opt.top} units</h2>
  <div class="cards">${worst}</div>

  <h2>Worst 5 per repo</h2>
  ${perRepo}

  <h2>Worst files</h2>
  <div class="tablewrap"><table><thead><tr><th>#</th><th>badness</th><th>pct</th><th>file</th><th>lines</th><th>units</th></tr></thead><tbody>${files}</tbody></table></div>

  <h2>Best ${opt.best} units (for contrast)</h2>
  <div class="cards">${best}</div>

  <h2>Largest data units (not ranked as code)</h2>
  <p class="muted">Units where comma-ended lines plus string/digit cells dominate: lists, maps, translations, fixtures.</p>
  <div class="tablewrap"><table><thead><tr><th>lines</th><th>comma-end</th><th>literal</th><th>unit</th></tr></thead><tbody>${data}</tbody></table></div>
</main>
</body>
</html>`;
}
