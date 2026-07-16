// In-memory Redis replacement for development
const store = new Map();

const live = (key) => {
  const entry = store.get(key);
  if (!entry) return null;
  if (entry.expires && Date.now() > entry.expires) { store.delete(key); return null; }
  return entry;
};

module.exports = {
  set: async (key, value, opts) => {
    // NX must be honoured or job locks would always "win" in dev and behave
    // differently from production.
    if (opts?.nx && live(key)) return null;
    const ttl = opts?.ex ? opts.ex * 1000 : null;
    store.set(key, { value, expires: ttl ? Date.now() + ttl : null });
    return 'OK';
  },
  get: async (key) => live(key)?.value ?? null,
  del: async (key) => { store.delete(key); return 1; },
};
