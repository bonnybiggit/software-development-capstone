export function createAuthRepository(db) {
  const findAccount = db.prepare('SELECT id, email, role, password_hash AS passwordHash FROM users WHERE email = ?');
  const addAccount = db.prepare(`
    INSERT INTO users (id, email, role, password_hash) VALUES (?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET email = excluded.email, role = excluded.role, password_hash = excluded.password_hash
    WHERE users.email IS NULL
  `);
  const addSession = db.prepare('INSERT INTO sessions (id, user_id, expires_at) VALUES (?, ?, ?)');
  const prune = db.prepare('DELETE FROM sessions WHERE expires_at <= ?');
  const findSession = db.prepare(`
    SELECT u.id, u.email, u.role FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.id = ? AND s.user_id = ? AND s.expires_at > ?
  `);
  const deleteSession = db.prepare('DELETE FROM sessions WHERE id = ?');
  return {
    findAccount(email) {
      return findAccount.get(email);
    },
    createAccount({ id, email, role, passwordHash }) {
      return addAccount.run(id, email, role, passwordHash).changes === 1;
    },
    createSession(id, userId, expiry, now) {
      prune.run(now);
      addSession.run(id, userId, expiry);
    },
    findSession(id, userId, now) {
      return findSession.get(id, userId, now);
    },
    deleteSession(id) {
      deleteSession.run(id);
    },
  };
}
