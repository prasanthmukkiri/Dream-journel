// In-memory Redis replacement for development
const store = new Map();

module.exports = {
  set: async (key, value, opts) => {
    const ttl = opts?.ex ? opts.ex * 1000 : null;
    store.set(key, { value, expires: ttl ? Date.now() + ttl : null });
    return 'OK';
  },
  get: async (key) => {
    const entry = store.get(key);
    if (!entry) return null;
    if (entry.expires && Date.now() > entry.expires) { store.delete(key); return null; }
    return entry.value;
  },
  del: async (key) => { store.delete(key); return 1; },
};
