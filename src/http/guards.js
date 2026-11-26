import { DomainError } from '../domain/errors.js';
import { unauthenticated } from '../lib/token.js';

export function requireUser(request, auth) {
  const token = /^Bearer ([^\s]+)$/i.exec(request.headers.authorization ?? '')?.[1];
  if (!token) throw unauthenticated();
  return auth.authenticate(token);
}

export function requireRole(request, auth, role) {
  const { user } = requireUser(request, auth);
  if (user.role !== role) throw new DomainError('FORBIDDEN', `This action requires the ${role} role`);
  return user;
}
