import { port } from './config.js';
import { openDatabase } from './db/connection.js';
import { createApp } from './http/app.js';
import { createSqliteRepository } from './repositories/sqlite.js';

const db = openDatabase();
const server = createApp({ repository: createSqliteRepository(db) });
server.on('close', () => db.close());
server.listen(port, () => {
  console.log(`Group 38 server listening at http://localhost:${port}`);
});
