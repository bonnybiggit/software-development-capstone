import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRouter } from '../src/http/router.js';

test('matches the method and static path and extracts decoded parameters', () => {
  const router = createRouter();
  const handler = () => {};
  router.add('GET', '/events/:eventId/tiers/:tierId', handler);
  const match = router.match('GET', '/events/Lagos%20Tech/tiers/general');
  assert.equal(match.handler, handler);
  assert.deepEqual({ ...match.params }, { eventId: 'Lagos Tech', tierId: 'general' });
});

test('rejects method mismatches, missing parameters and unmatched paths', () => {
  const router = createRouter();
  router.add('GET', '/events/:id', () => {});
  assert.equal(router.match('POST', '/events/123'), undefined);
  assert.equal(router.match('GET', '/events/'), undefined);
  assert.equal(router.match('GET', '/tiers/123'), undefined);
  assert.equal(router.match('GET', '/events/123/extra'), undefined);
});
