import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { raceForLastSeat } from '../scripts/oversell-demo.js';
import { openDatabase } from '../src/db/connection.js';

test('50 concurrent API bookings over two SQLite connections sell exactly one remaining seat', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'group38-oversell-'));
  const database = join(folder, 'race.db');
  const first = openDatabase(database);
  const second = openDatabase(database);
  try {
    assert.deepEqual(await raceForLastSeat(first, second), {
      successes: 1, soldOut: 49, sold: 1, remaining: 0, bookings: 1, attendees: 1,
    });
  } finally {
    second.close();
    first.close();
    rmSync(folder, { recursive: true });
  }
});
