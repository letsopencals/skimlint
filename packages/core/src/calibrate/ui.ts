/** The rating page: two units side by side, keyboard-driven. Paths and scores are hidden to avoid bias. */
export function ratingPage(): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>skimlint rating</title>
<style>
:root {
  --bg: #f7f7f5; --panel: #ffffff; --ink: #1d1d1f; --muted: #6b6b70; --line: #e3e3e0; --accent: #c2410c; --pick: #2563eb;
  --word: #4b5563; --digit: #d97706; --symbol: #7c3aed; --bracket: #0d9488; --string: #16a34a; --comment: #a3a3a3;
}
@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) {
    --bg: #141416; --panel: #1c1c1f; --ink: #ececee; --muted: #9a9aa2; --line: #2c2c31; --accent: #fb923c; --pick: #60a5fa;
    --word: #b8bcc6; --digit: #fbbf24; --symbol: #a78bfa; --bracket: #2dd4bf; --string: #4ade80; --comment: #5f5f66;
  }
}
* { box-sizing: border-box; }
html, body { height: 100%; }
body { margin: 0; background: var(--bg); color: var(--ink); font: 14px/1.5 ui-sans-serif, system-ui, -apple-system, sans-serif; display: flex; flex-direction: column; }
header { display: flex; flex-wrap: wrap; align-items: center; gap: 12px 20px; padding: 10px 16px; border-bottom: 1px solid var(--line); }
header h1 { font-size: 15px; margin: 0; }
.progress { flex: 1; min-width: 160px; height: 6px; background: var(--line); border-radius: 3px; overflow: hidden; }
.progress > div { height: 100%; background: var(--accent); width: 0; transition: width .2s; }
.count, .view, .help { color: var(--muted); font-size: 13px; }
.view b { color: var(--ink); }
main { flex: 1; display: grid; grid-template-columns: 1fr 1fr; gap: 12px; padding: 12px 16px; min-height: 0; }
@media (max-width: 900px) { main { grid-template-columns: 1fr; } }
.pane { background: var(--panel); border: 2px solid var(--line); border-radius: 10px; display: flex; flex-direction: column; min-height: 0; min-width: 0; transition: border-color .1s; }
.pane.picked { border-color: var(--pick); }
.pane h2 { margin: 0; padding: 6px 12px; font-size: 13px; color: var(--muted); border-bottom: 1px solid var(--line); display: flex; justify-content: space-between; }
.body { flex: 1; overflow: auto; padding: 10px 12px; min-height: 0; background: #1E1F22; color: #BCBEC4; border-radius: 0 0 8px 8px; }
pre.code { margin: 0; font: 12px/1.5 "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace; }
.blur pre.code { filter: blur(2.6px); user-select: none; }
.ln { display: inline-block; width: 4ch; margin-right: 2ch; color: #4B5059; text-align: right; user-select: none; }
.t1 { color: var(--word); } .t2 { color: var(--digit); } .t3 { color: var(--symbol); }
.t4 { color: var(--bracket); } .t5 { color: var(--string); } .t6 { color: var(--comment); font-style: italic; }
.c1 { fill: var(--word); } .c2 { fill: var(--digit); } .c3 { fill: var(--symbol); }
.c4 { fill: var(--bracket); } .c5 { fill: var(--string); } .c6 { fill: var(--comment); }
.thumb { display: block; max-width: none; margin-left: 6ch; }
footer { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 8px; padding: 10px 16px 14px; border-top: 1px solid var(--line); }
button { font: inherit; color: var(--ink); background: var(--panel); border: 1px solid var(--line); border-radius: 8px; padding: 6px 12px; cursor: pointer; }
button:hover { border-color: var(--muted); }
button.main { font-weight: 600; }
.tags { display: flex; flex-wrap: wrap; gap: 6px; justify-content: center; flex-basis: 100%; }
.tag { font-size: 12px; padding: 2px 10px; border-radius: 999px; color: var(--muted); }
.tag.on { color: var(--ink); border-color: var(--accent); background: color-mix(in srgb, var(--accent) 14%, transparent); }
kbd { font: 11px ui-monospace, monospace; border: 1px solid var(--line); border-bottom-width: 2px; border-radius: 4px; padding: 0 4px; color: var(--muted); }
.done { margin: auto; text-align: center; max-width: 520px; padding: 40px 16px; }
.done code { background: var(--panel); border: 1px solid var(--line); border-radius: 6px; padding: 2px 6px; }
</style>
</head>
<body>
<header>
  <h1>Which reads better?</h1>
  <div class="progress"><div id="bar"></div></div>
  <span class="count" id="count"></span>
  <span class="view" id="view"></span>
  <span class="help"><kbd>←</kbd> left <kbd>→</kbd> right <kbd>↓</kbd> same <kbd>s</kbd> skip <kbd>u</kbd> undo · tags <kbd>1</kbd>–<kbd>7</kbd></span>
</header>
<main id="main"></main>
<footer id="footer">
  <button class="main" data-c="a">← Left reads better</button>
  <button data-c="same">↓ About the same</button>
  <button class="main" data-c="b">Right reads better →</button>
  <button data-c="skip">Skip (s)</button>
  <button data-c="undo">Undo (u)</button>
  <div class="tags" id="tags"></div>
</footer>
<script>
const VIEW_TEXT = {
  normal: '<b>normal</b>: code as the IDE shows it',
  squint: '<b>squint</b>: IDE colours, letters gone',
  blur: '<b>blur</b>: code out of focus',
};
let S, queue = [], history = [], cur = null, shownAt = 0, tags = new Set(), busy = false;

const $ = (id) => document.getElementById(id);

async function load() {
  S = await (await fetch('/api/session')).json();
  queue = S.items.filter((it) => !S.done[it.id]);
  $('tags').innerHTML = S.tags.map((t, i) => '<button class="tag" data-t="' + t + '">' + (i + 1) + ' ' + t + '</button>').join('');
  next();
}

function paneHtml(side, unitId, view) {
  const u = S.units[unitId];
  const body = view === 'squint' ? u.thumb : '<pre class="code">' + u.code + '</pre>';
  return '<section class="pane ' + (view === 'blur' ? 'blur' : '') + '" id="pane-' + side + '">' +
    '<h2><span>' + (side === 'a' ? 'Left' : 'Right') + '</span><span>' + u.lines + ' lines</span></h2>' +
    '<div class="body">' + body + '</div></section>';
}

function next() {
  const total = S.items.length;
  const done = total - queue.length;
  $('bar').style.width = (100 * done / total) + '%';
  $('count').textContent = done + ' / ' + total;
  tags.clear();
  document.querySelectorAll('.tag').forEach((b) => b.classList.remove('on'));
  cur = queue.shift() || null;
  if (!cur) {
    $('main').innerHTML = '<div class="done"><h2>Done, thank you.</h2><p>All ' + total + ' pairs are rated. Fit the weights with<br><code>npm run skimlint -- calibrate fit</code></p></div>';
    $('footer').style.display = 'none';
    $('view').textContent = '';
    return;
  }
  $('footer').style.display = '';
  $('view').innerHTML = VIEW_TEXT[cur.view];
  $('main').innerHTML = paneHtml('a', cur.a, cur.view) + paneHtml('b', cur.b, cur.view);
  shownAt = performance.now();
}

async function post(item, choice, extra) {
  await fetch('/api/rate', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ item, choice, ...extra }) });
}

async function choose(c) {
  if (busy) return;
  if (c === 'undo') {
    const last = history.pop();
    if (!last) return;
    busy = true;
    await post(last.id, 'undo');
    if (cur) queue.unshift(cur);
    queue.unshift(last);
    busy = false;
    return next();
  }
  if (!cur) return;
  busy = true;
  const pane = c === 'a' || c === 'b' ? $('pane-' + c) : null;
  if (pane) pane.classList.add('picked');
  await post(cur.id, c, { tags: [...tags], ms: Math.round(performance.now() - shownAt) });
  history.push(cur);
  setTimeout(() => { busy = false; next(); }, pane ? 140 : 0);
}

function toggleTag(t) {
  tags.has(t) ? tags.delete(t) : tags.add(t);
  document.querySelectorAll('.tag').forEach((b) => b.classList.toggle('on', tags.has(b.dataset.t)));
}

document.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const map = { ArrowLeft: 'a', ArrowRight: 'b', ArrowDown: 'same', s: 'skip', u: 'undo' };
  if (map[e.key]) { e.preventDefault(); return choose(map[e.key]); }
  const n = Number(e.key);
  if (n >= 1 && n <= S.tags.length) toggleTag(S.tags[n - 1]);
});
document.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.c) choose(b.dataset.c);
  if (b.dataset.t) toggleTag(b.dataset.t);
});
load();
</script>
</body>
</html>`;
}
