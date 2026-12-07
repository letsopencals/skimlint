import { createHmac, timingSafeEqual } from 'node:crypto';

const b64url = (input: Buffer | string) => Buffer.from(input).toString('base64url');

function mac(body: string, key: string): string {
  return createHmac('sha256', key).update(body).digest('base64url');
}

/** `<base64url(json)>.<base64url(hmac)>`: readable by anyone, forgeable by no one without the key. */
export function signValue(value: unknown, key: string): string {
  const body = b64url(JSON.stringify(value));
  return `${body}.${mac(body, key)}`;
}

/** The signed value, or null when the token is malformed or its signature doesn't match. */
export function verifyValue<T>(token: string, key: string): T | null {
  if (typeof token !== 'string') return null;
  const dot = token.indexOf('.');
  if (dot <= 0) return null;
  const body = token.slice(0, dot);
  const given = Buffer.from(token.slice(dot + 1));
  const expected = Buffer.from(mac(body, key));
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    return JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as T;
  } catch {
    return null;
  }
}
