// Tiny in-app event bus so a delete in one screen (e.g. PostDetail) instantly
// removes the post from any list showing it (feed, profile) without a refresh.
const listeners = new Set();

export const onPostDeleted = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

export const emitPostDeleted = (id) => {
  listeners.forEach((fn) => { try { fn(id); } catch (_) {} });
};
