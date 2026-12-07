import { appendFileSync, readFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { tokenize, tokensHtml, tokensThumbnail } from '../highlight/highlight.js';
import type { Item, Rating, Session } from './types.js';
import { TAGS } from './types.js';
import { latestChoices } from './fit.js';
import { readRatings, sessionPaths } from './session.js';
import { ratingPage } from './ui.js';

export { readRatings, sessionPaths };

/**
 * What the page needs per unit, highlighted the way the IDE does (JetBrains-like theme): the code view and
 * the squint view in the same colours. No path or score is sent to the page's UI (no bias).
 */
async function renderUnits(session: Session) {
  const out: Record<string, { code: string; thumb: string; lines: number }> = {};
  for (const [id, u] of Object.entries(session.units)) {
    const rows = await tokenize(u.text, u.ext);
    out[id] = { code: tokensHtml(rows), thumb: tokensThumbnail(rows), lines: rows.length };
  }
  return out;
}

type Send = (status: number, type: string, body: string) => void;

const JSON_TYPE = 'application/json';
const CHOICES: string[] = ['a', 'b', 'same', 'skip', 'undo'];

interface ServeContext {
  ratingsFile: string;
  items: Pick<Item, 'id' | 'a' | 'b' | 'view'>[];
  units: Awaited<ReturnType<typeof renderUnits>>;
}

function sender(res: ServerResponse): Send {
  return (status, type, body) => {
    res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' });
    res.end(body);
  };
}

/** Items, rendered units, the choices made so far and the reason tags. */
function sessionJson(ctx: ServeContext): string {
  const latest = latestChoices(readRatings(ctx.ratingsFile));
  const done = Object.fromEntries([...latest].map(([item, rating]) => [item, rating.choice]));
  return JSON.stringify({ items: ctx.items, units: ctx.units, done, tags: TAGS });
}

function isValidRating(ctx: ServeContext, rating: Rating): boolean {
  const knownItem = ctx.items.some((item) => item.id === rating.item);
  return knownItem && CHOICES.includes(rating.choice);
}

/** Only the fields we keep, known tags only, stamped with the server's time. */
function storedRating(rating: Rating): Rating {
  const tags = rating.tags?.filter((tag) => (TAGS as readonly string[]).includes(tag));
  return { item: rating.item, choice: rating.choice, tags, ms: rating.ms, at: new Date().toISOString() };
}

function saveRating(ctx: ServeContext, body: string, send: Send): void {
  try {
    const rating = JSON.parse(body) as Rating;
    if (!isValidRating(ctx, rating)) return send(400, JSON_TYPE, '{"error":"bad rating"}');
    appendFileSync(ctx.ratingsFile, JSON.stringify(storedRating(rating)) + '\n');
    send(200, JSON_TYPE, '{"ok":true}');
  } catch {
    send(400, JSON_TYPE, '{"error":"bad json"}');
  }
}

function handle(ctx: ServeContext, req: IncomingMessage, res: ServerResponse): void {
  const send = sender(res);
  const isGet = req.method === 'GET';
  const isPage = req.url === '/' || req.url === '/index.html';

  if (isGet && isPage) return send(200, 'text/html; charset=utf-8', ratingPage());
  if (isGet && req.url === '/api/session') return send(200, JSON_TYPE, sessionJson(ctx));
  if (req.method === 'POST' && req.url === '/api/rate') {
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => saveRating(ctx, body, send));
    return;
  }
  send(404, 'text/plain', 'not found');
}

export async function serve(dir: string, port: number): Promise<string> {
  const paths = sessionPaths(dir);
  const session = JSON.parse(readFileSync(paths.session, 'utf8')) as Session;
  const ctx: ServeContext = {
    ratingsFile: paths.ratings,
    items: session.items.map(({ id, a, b, view }) => ({ id, a, b, view })),
    units: await renderUnits(session),
  };

  const server = createServer((req, res) => handle(ctx, req, res));
  const url = `http://127.0.0.1:${port}/`;
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve(url)));
}
