import { createHmac, timingSafeEqual } from 'node:crypto';

function encode(value) {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

function sign(data, secret) {
  return createHmac('sha256', secret).update(data).digest();
}

export function createQrCode({ reference, eventId }, secret) {
  if (typeof secret !== 'string' || secret.length < 16) {
    throw new TypeError('The QR signing secret must be a string of at least 16 characters');
  }
  const payload = encode({ v: 1, reference, eventId });
  const signature = sign(payload, secret).toString('base64url');
  return `${payload}.${signature}`;
}

export function verifyQrCode(code, secret) {
  if (typeof secret !== 'string' || secret.length < 16) return null;
  const parts = String(code).split('.');
  if (parts.length !== 2) return null;
  const [payload, signature] = parts;
  try {
    const expected = sign(payload, secret);
    const actual = Buffer.from(signature, 'base64url');
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString());
    if (claims.v !== 1 || typeof claims.reference !== 'string' || typeof claims.eventId !== 'string') return null;
    return claims;
  } catch {
    return null;
  }
}
