import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DomainError } from '../src/domain/errors.js';
import { assertTransition, canTransition } from '../src/domain/bookingStateMachine.js';

const states = ['pending', 'paid', 'cancelled', 'refunded', 'checked_in'];
const allowedMoves = new Set([
  'pending -> paid',
  'pending -> cancelled',
  'paid -> checked_in',
  'paid -> refunded',
  'paid -> cancelled',
]);

for (const from of states) {
  for (const to of states) {
    const move = `${from} -> ${to}`;
    const allowed = allowedMoves.has(move);
    test(`${move} is ${allowed ? 'allowed' : 'rejected'}`, () => {
      assert.equal(canTransition(from, to), allowed);
      if (allowed) {
        assert.doesNotThrow(() => assertTransition(from, to));
      } else {
        assert.throws(() => assertTransition(from, to),
          (error) => error instanceof DomainError && error.code === 'INVALID_TRANSITION');
      }
    });
  }
}

test('unknown booking states are rejected', () => {
  assert.equal(canTransition('expired', 'paid'), false);
  assert.equal(canTransition('pending', 'expired'), false);
  assert.throws(() => assertTransition('pending', 'expired'), { code: 'INVALID_TRANSITION' });
});
