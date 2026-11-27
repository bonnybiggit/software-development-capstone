import { openDatabase } from '../src/db/connection.js';
import { seedDemoData } from '../src/db/demoSeed.js';

const db = openDatabase();
try {
  const created = await seedDemoData(db);
  console.log(`Demo initialization complete (${created} new events).`);
} finally {
  db.close();
}
