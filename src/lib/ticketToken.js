import { createHmac, timingSafeEqual } from 'node:crypto';
import { DomainError } from '../domain/errors.js';

function invalidTicket() {
  return new DomainError('INVALID', 'This ticket code is invalid');
}

export function createTicketCodec(secret) {
  if (typeof secret !== 'string' || Buffer.byteLength(secret) < 32) {
    throw new Error('TICKET_SECRET must contain at least 32 bytes');
  }
  const signature = (payload) => createHmac('sha256', secret).update(payload).digest();
  return {
    sign(reference, issuedAt) {
      const payload = Buffer.from(JSON.stringify({ reference, issuedAt })).toString('base64url');
      return `${payload}.${signature(payload).toString('base64url')}`;
    },
    verify(token) {
      if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{1,256}\.[A-Za-z0-9_-]{43}$/.test(token)) {
        throw invalidTicket();
      }
      const [payload, encodedSignature] = token.split('.');
      const actual = Buffer.from(encodedSignature, 'base64url');
      if (actual.toString('base64url') !== encodedSignature || !timingSafeEqual(actual, signature(payload))) {
        throw invalidTicket();
      }
      try {
        const { reference, issuedAt } = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
        if (typeof reference !== 'string' || reference.length === 0
            || !Number.isSafeInteger(issuedAt) || issuedAt < 0) throw invalidTicket();
        return { reference, issuedAt };
      } catch {
        throw invalidTicket();
      }
    },
  };
}
