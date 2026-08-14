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

// Same idea for an edit: the lists cache their copy of a post, so without this
// the feed, profile and saved screens keep showing the old title and visual
// until something forces a refetch.
const updateListeners = new Set();

export const onPostUpdated = (fn) => {
  updateListeners.add(fn);
  return () => updateListeners.delete(fn);
};

// `patch` is a partial post: { id, title, body, image_url }.
export const emitPostUpdated = (patch) => {
  updateListeners.forEach((fn) => { try { fn(patch); } catch (_) {} });
};
