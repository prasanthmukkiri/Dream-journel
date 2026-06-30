// In-memory user store for development — replaces PostgreSQL when DATABASE_URL is not configured
const { v4: uuidv4 } = require('uuid');

const users = new Map(); // keyed by phone

const devQuery = async (sql, params) => {
  const s = sql.trim().toUpperCase();

  // SELECT user by phone
  if (s.startsWith('SELECT') && params && params.length === 1 && !s.includes('WHERE ID')) {
    const phone = params[0];
    const user = [...users.values()].find((u) => u.phone === phone);
    return { rows: user ? [user] : [] };
  }

  // SELECT user by id
  if (s.startsWith('SELECT') && s.includes('WHERE ID')) {
    const id = params[0];
    const user = users.get(id);
    return { rows: user ? [user] : [] };
  }

  // INSERT new user
  if (s.startsWith('INSERT')) {
    const [id, phone, username] = params;
    const user = { id, phone, username, avatar_url: null, dream_streak: 0 };
    users.set(id, user);
    return { rows: [user] };
  }

  // UPDATE user
  if (s.startsWith('UPDATE')) {
    // simple: find user by last param (id) and update username
    const id = params[params.length - 1];
    const user = users.get(id);
    if (user && params[0]) user.username = params[0];
    return { rows: user ? [user] : [] };
  }

  // DELETE user
  if (s.startsWith('DELETE')) {
    const id = params[0];
    users.delete(id);
    return { rows: [] };
  }

  return { rows: [] };
};

module.exports = { query: devQuery };
