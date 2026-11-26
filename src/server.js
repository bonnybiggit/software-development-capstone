import { port } from './config.js';
import { openDatabase } from './db/connection.js';
import { createApp } from './http/app.js';
import { createAuthRepository } from './repositories/auth.js';
import { createSqliteRepository } from './repositories/sqlite.js';
import { createAuthService } from './services/authService.js';

const db = openDatabase();
const auth = createAuthService(createAuthRepository(db), { secret: process.env.AUTH_SECRET });
const server = createApp({ repository: createSqliteRepository(db), auth });
server.on('close', () => db.close());
server.listen(port, () => {
  console.log(`Group 38 server listening at http://localhost:${port}`);
});
