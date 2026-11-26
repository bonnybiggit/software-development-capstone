import { mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

export const defaultDatabase = fileURLToPath(new URL('../../data/ticketing.db', import.meta.url));

export function openDatabase(filename = process.env.DB_PATH ?? defaultDatabase) {
  if (filename !== ':memory:') mkdirSync(dirname(filename), { recursive: true });
  const db = new DatabaseSync(filename, { enableForeignKeyConstraints: true });
  try {
    db.exec('PRAGMA busy_timeout = 5000');
    db.exec('PRAGMA journal_mode = WAL');
    db.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
    db.exec('BEGIN IMMEDIATE');
    const columns = new Set(db.prepare('PRAGMA table_info(users)').all().map(({ name }) => name));
    if (!columns.has('email')) db.exec('ALTER TABLE users ADD COLUMN email TEXT');
    if (!columns.has('password_hash')) db.exec('ALTER TABLE users ADD COLUMN password_hash TEXT');
    if (!columns.has('role')) {
      db.exec("ALTER TABLE users ADD COLUMN role TEXT CHECK (role IN ('attendee', 'organizer', 'staff'))");
    }
    db.exec('CREATE UNIQUE INDEX IF NOT EXISTS users_email ON users (email)');
    db.exec('COMMIT');
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}
