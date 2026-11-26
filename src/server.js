import { port, timing } from './config.js';
import { openDatabase } from './db/connection.js';
import { createApp } from './http/app.js';
import { startMaintenance } from './jobs/maintenance.js';
import { createAuthRepository } from './repositories/auth.js';
import { createSqliteRepository } from './repositories/sqlite.js';
import { createAuthService } from './services/authService.js';
import { createSeatService } from './services/seatService.js';

const db = openDatabase();
const auth = createAuthService(createAuthRepository(db), { secret: process.env.AUTH_SECRET });
const repository = createSqliteRepository(db, timing);
const server = createApp({ repository, auth });
const stopMaintenance = startMaintenance(createSeatService(repository));
server.on('close', () => {
  stopMaintenance();
  db.close();
});
server.listen(port, () => {
  console.log(`Group 38 server listening at http://localhost:${port}`);
});
