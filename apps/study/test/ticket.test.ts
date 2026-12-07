import { describe, expect, it } from 'vitest';
import { signValue, verifyValue } from '../lib/signing';
import { issueTicket, TICKET_TTL_MS, verifyTicket } from '../lib/ticket';

const KEY = 'test-key';
const pair = { a: 'o/r@abc:x.ts#L1-9', b: 'o/r@abc:y.ts#L1-12', kind: 'pair' as const };

describe('tickets', () => {
  it('round-trips the pair, kind and server time', () => {
    const now = new Date('2026-12-07T10:00:00Z');
    const { token } = issueTicket({ ...pair, kind: 'repeat', repeatOf: 4 }, KEY, now);
    const check = verifyTicket(token, KEY, now);
    expect(check.ok).toBe(true);
    if (!check.ok) return;
    expect(check.body).toMatchObject({ a: pair.a, b: pair.b, kind: 'repeat', repeatOf: 4, servedAt: now.toISOString() });
  });

  it('gives each ticket its own nonce', () => {
    const one = issueTicket(pair, KEY).body.nonce;
    const two = issueTicket(pair, KEY).body.nonce;
    expect(one).not.toBe(two);
  });

  it('rejects a ticket signed with another key', () => {
    const { token } = issueTicket(pair, 'other-key');
    expect(verifyTicket(token, KEY, new Date())).toEqual({ ok: false, reason: 'bad ticket signature' });
  });

  it('rejects a ticket whose payload was edited', () => {
    const { token } = issueTicket(pair, KEY, new Date('2026-12-07T10:00:00Z'));
    const [body, mac] = token.split('.');
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString());
    payload.servedAt = '2026-12-07T09:00:00.000Z';
    const forged = `${Buffer.from(JSON.stringify(payload)).toString('base64url')}.${mac}`;
    expect(verifyTicket(forged, KEY, new Date()).ok).toBe(false);
  });

  it('rejects garbage', () => {
    for (const token of ['', 'abc', '.', 'a.b', `${'x'.repeat(20)}.${'y'.repeat(43)}`]) {
      expect(verifyTicket(token, KEY, new Date()).ok).toBe(false);
    }
  });

  it('expires relative to the answer time, not the submit time', () => {
    const served = new Date('2026-12-01T00:00:00Z');
    const { token } = issueTicket(pair, KEY, served);
    expect(verifyTicket(token, KEY, new Date(served.getTime() + TICKET_TTL_MS - 1000)).ok).toBe(true);
    expect(verifyTicket(token, KEY, new Date(served.getTime() + TICKET_TTL_MS + 1000))).toEqual({ ok: false, reason: 'ticket expired' });
  });

  it('does not accept a session-shaped value as a ticket', () => {
    const session = signValue({ t: 'session', login: 'x', id: 1, exp: 9e9 }, KEY);
    expect(verifyTicket(session, KEY, new Date()).ok).toBe(false);
    expect(verifyValue(session, KEY)).toMatchObject({ login: 'x' });
  });
});
