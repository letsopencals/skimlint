/**
 * Fixed-window counters kept in process memory. On a serverless host each instance counts on its own, so this
 * stops a single client hammering one instance, not a distributed flood.
 */
const store = globalThis as typeof globalThis & { __studyRate?: Map<string, { start: number; count: number }> };

export function allow(key: string, limit: number, windowMs: number, now = Date.now()): boolean {
  store.__studyRate ??= new Map();
  const entry = store.__studyRate.get(key);
  if (!entry || now - entry.start >= windowMs) {
    store.__studyRate.set(key, { start: now, count: 1 });
    if (store.__studyRate.size > 10000) prune(windowMs, now);
    return true;
  }
  entry.count += 1;
  return entry.count <= limit;
}

function prune(windowMs: number, now: number) {
  for (const [key, entry] of store.__studyRate!) if (now - entry.start >= windowMs) store.__studyRate!.delete(key);
}

/** The client address as the host's proxy reports it. */
export function clientIp(request: Request): string {
  return request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || request.headers.get('x-real-ip') || 'local';
}
