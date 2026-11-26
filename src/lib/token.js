import { createHmac, timingSafeEqual } from 'node:crypto';
import { DomainError } from '../domain/errors.js';

const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
const header = encode({ alg: 'HS256', typ: 'JWT' });

export function unauthenticated() {
  return new DomainError('UNAUTHENTICATED', 'Sign in to continue');
}

export function createTokenCodec(secret) {
  if (typeof secret !== 'string' || Buffer.byteLength(secret) < 32) {
    throw new Error('AUTH_SECRET must contain at least 32 bytes');
  }
  const signature = (value) => createHmac('sha256', secret).update(value).digest();

  return {
    sign(payload) {
      const data = `${header}.${encode(payload)}`;
      return `${data}.${signature(data).toString('base64url')}`;
    },
    verify(token, now) {
      if (typeof token !== 'string' || token.length > 2048) throw unauthenticated();
      const parts = token.split('.');
      if (parts.length !== 3 || !parts.every((part) => /^[A-Za-z0-9_-]+$/.test(part))) throw unauthenticated();
      const [encodedHeader, encodedPayload, encodedSignature] = parts;
      const actual = Buffer.from(encodedSignature, 'base64url');
      const expected = signature(`${encodedHeader}.${encodedPayload}`);
      if (actual.length !== expected.length || actual.toString('base64url') !== encodedSignature
          || !timingSafeEqual(actual, expected)) throw unauthenticated();

      let payload;
      try {
        const metadata = JSON.parse(Buffer.from(encodedHeader, 'base64url').toString('utf8'));
        if (metadata?.alg !== 'HS256') throw unauthenticated();
        payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));
      } catch {
        throw unauthenticated();
      }
      if (typeof payload?.sub !== 'string' || typeof payload?.jti !== 'string'
          || !Number.isSafeInteger(payload?.exp) || payload.exp <= now) throw unauthenticated();
      return payload;
    },
  };
}
