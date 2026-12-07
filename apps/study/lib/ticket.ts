import { randomBytes } from 'node:crypto';
import type { PairKind, VoteView } from 'skimlint';
import { signValue, verifyValue } from './signing';

/** What the server vouches for when it issues a pair. The page can't change any of it. */
export interface TicketBody {
  t: 'pair';
  a: string;
  b: string;
  kind: PairKind;
  repeatOf?: number;
  view?: VoteView;
  servedAt: string;
  /** Random id, so one ticket can't be answered twice in a batch. */
  nonce: string;
}

/** Votes may be kept in the browser for weeks before they are submitted; older tickets are refused. */
export const TICKET_TTL_MS = 30 * 24 * 3600 * 1000;

export function issueTicket(
  pair: { a: string; b: string; kind: PairKind; repeatOf?: number; view?: VoteView },
  key: string,
  now = new Date(),
): { token: string; body: TicketBody } {
  const body: TicketBody = {
    t: 'pair',
    a: pair.a,
    b: pair.b,
    kind: pair.kind,
    ...(pair.repeatOf === undefined ? {} : { repeatOf: pair.repeatOf }),
    ...(pair.view && pair.view !== 'normal' ? { view: pair.view } : {}),
    servedAt: now.toISOString(),
    nonce: randomBytes(9).toString('base64url'),
  };
  return { token: signValue(body, key), body };
}

export type TicketCheck = { ok: true; body: TicketBody } | { ok: false; reason: string };

/**
 * Checks the signature and that the ticket was still fresh at `answeredAt` (the vote's own time, not the time
 * of submission, so a late submit of an old answer still counts).
 */
export function verifyTicket(token: string, key: string, answeredAt: Date): TicketCheck {
  const body = verifyValue<TicketBody>(token, key);
  if (!body || body.t !== 'pair') return { ok: false, reason: 'bad ticket signature' };
  const served = Date.parse(body.servedAt);
  if (!Number.isFinite(served)) return { ok: false, reason: 'bad ticket time' };
  if (answeredAt.getTime() - served > TICKET_TTL_MS) return { ok: false, reason: 'ticket expired' };
  return { ok: true, body };
}
