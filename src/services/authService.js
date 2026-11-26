import { randomUUID } from 'node:crypto';
import { DomainError } from '../domain/errors.js';
import { hashPassword, verifyPassword } from '../lib/password.js';
import { createTokenCodec, unauthenticated } from '../lib/token.js';

const roles = new Set(['attendee', 'organizer', 'staff']);
const dummyHash = `scrypt$${'00'.repeat(16)}$${'00'.repeat(64)}`;
const emailKey = (value) => typeof value === 'string' ? value.trim().toLowerCase() : '';
const publicUser = ({ id, email, role }) => ({ id, email, role });

export function createAuthService(repository, { secret, now = () => Date.now() } = {}) {
  const codec = createTokenCodec(secret);

  function issueSession(user) {
    const time = Math.floor(now() / 1000);
    const exp = time + 60 * 60;
    const jti = randomUUID();
    repository.createSession(jti, user.id, exp, time);
    return { user: publicUser(user), token: codec.sign({ sub: user.id, jti, exp }) };
  }

  return {
    async signup({ email, password, role = 'attendee' }) {
      email = emailKey(email);
      if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        throw new DomainError('VALIDATION', 'Enter a valid email address');
      }
      if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
        throw new DomainError('VALIDATION', 'Password must be 8 to 128 characters');
      }
      if (!roles.has(role)) throw new DomainError('VALIDATION', 'Choose attendee, organizer, or staff');
      if (repository.findAccount(email)) throw new DomainError('EMAIL_TAKEN', 'Email is already registered');
      const passwordHash = await hashPassword(password);
      // Recheck after hashing in case another signup for this address just finished.
      if (repository.findAccount(email)) throw new DomainError('EMAIL_TAKEN', 'Email is already registered');
      const user = { id: randomUUID(), email, role };
      try {
        repository.createAccount({ ...user, passwordHash });
      } catch (error) {
        if (repository.findAccount(email)) throw new DomainError('EMAIL_TAKEN', 'Email is already registered');
        throw error;
      }
      return issueSession(user);
    },
    async login({ email, password }) {
      const user = repository.findAccount(emailKey(email));
      const acceptable = typeof password === 'string' && password.length <= 128;
      const matches = await verifyPassword(acceptable ? password : '', user?.passwordHash ?? dummyHash);
      if (!acceptable || !matches || !user) {
        throw new DomainError('INVALID_CREDENTIALS', 'Email or password is incorrect');
      }
      return issueSession(user);
    },
    authenticate(token) {
      const time = Math.floor(now() / 1000);
      const claims = codec.verify(token, time);
      const user = repository.findSession(claims.jti, claims.sub, time);
      if (!user) throw unauthenticated();
      return { user: publicUser(user), sessionId: claims.jti };
    },
    logout(sessionId) {
      repository.deleteSession(sessionId);
      return { status: 'signed_out' };
    },
  };
}
