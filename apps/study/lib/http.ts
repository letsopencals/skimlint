import type { StudyUnit } from './corpus';

export const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export const fail = (status: number, error: string, details?: string[]) => json({ error, ...(details ? { details } : {}) }, status);

/** Parsed JSON body, or null when it isn't JSON or is larger than `limit` bytes. */
export async function readBody<T>(request: Request, limit = 4_000_000): Promise<T | null> {
  const text = await request.text();
  if (text.length > limit) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

export interface Source {
  repo: string;
  license: string;
  /** Link to the lines at the pinned commit; null for the made-up dev fixtures. */
  url: string | null;
  /** Set when this side is a rewrite made for the study: what was changed. */
  rewritten?: string;
}

/** Where a unit comes from, shown only after the voter answered. */
export function sourceOf(entry: StudyUnit): Source {
  const { unit, repo } = entry;
  const real = !unit.repo.startsWith('fixture/');
  const url = real ? `https://github.com/${unit.repo}/blob/${unit.sha}/${unit.path}#L${unit.startLine}-L${unit.endLine}` : null;
  const change = 'change' in unit ? String((unit as { change: unknown }).change) : undefined;
  return { repo: unit.repo, license: repo.license, url, ...(change ? { rewritten: change } : {}) };
}
