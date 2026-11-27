import { port, timing } from './config.js';
import { openDatabase } from './db/connection.js';
import { seedDemoData } from './db/demoSeed.js';
import { createApp } from './http/app.js';
import { startMaintenance } from './jobs/maintenance.js';
import { createTicketCodec } from './lib/ticketToken.js';
import { createAuthRepository } from './repositories/auth.js';
import { createSqliteRepository } from './repositories/sqlite.js';
import { createAuthService } from './services/authService.js';
import { createSeatService } from './services/seatService.js';

if (process.env.AUTH_SECRET === process.env.TICKET_SECRET) {
  throw new Error('Set distinct AUTH_SECRET and TICKET_SECRET values');
}
const ticketCodec = createTicketCodec(process.env.TICKET_SECRET);
const db = openDatabase();
const auth = createAuthService(createAuthRepository(db), { secret: process.env.AUTH_SECRET });
if (process.env.DEMO_SEED === 'true') {
  const created = await seedDemoData(db);
  console.log(`Demo initialization complete (${created} new events).`);
}
const repository = createSqliteRepository(db, timing);
const server = createApp({ repository, auth, ticketCodec });
const stopMaintenance = startMaintenance(createSeatService(repository));
server.on('close', () => {
  stopMaintenance();
  db.close();
});
server.listen(port, () => {
  console.log(`Group 38 server listening at http://localhost:${port}`);
});
