// Shared shaping for a public dream row → the client-facing "post" object.
// Extracted from routes/posts.js so the feed and the Top-Dreams snapshot use
// the exact same shape + anonymity rules (anonymous posts never leak author).
const { optimize, thumb } = require('./cloudinaryUrl');

const GROUP = 'Dreams'; // single community for now (label: d/Dreams)

const mediaType = (d) => (d.video_url ? 'video' : d.image_url ? 'image' : 'none');

const shapePost = (r) => {
  const anon = !!r.is_anonymous;
  const img = r.image_url || null;
  return {
    id: r.id,
    group: GROUP,
    // Anonymous posts never expose the author's id, name, or avatar to anyone.
    author_id: anon ? null : r.user_id,
    author: anon ? 'Anonymous' : r.username,
    author_avatar: anon ? null : optimize(r.avatar_url),
    is_anonymous: anon,
    title: r.title || 'Untitled dream',
    body: r.transcript || '',
    media_type: mediaType(r),
    media_url: r.video_url || optimize(img) || null,
    image_url: optimize(img),
    // Downscaled variant for the feed/grid; clients fall back to image_url.
    thumb_url: thumb(img, 600),
    video_url: r.video_url || null,
    score: Number(r.score || 0),
    comment_count: Number(r.comment_count || 0),
    my_vote: Number(r.my_vote || 0),
    is_saved: !!r.my_save, // present when the query LEFT JOINs saved_posts
    // Dream metadata for richer, more explorable feed cards. Safe to expose on
    // anonymous dreams — it describes the dream's content, not the dreamer.
    mood: r.mood || null,
    symbols: Array.isArray(r.symbols) ? r.symbols.slice(0, 4) : [],
    dreamt_count: Number(r.dreamt_count || 0),
    is_public: r.is_public !== undefined ? !!r.is_public : true, // detail/journal only
    created_at: r.created_at,
  };
};

module.exports = { GROUP, mediaType, shapePost };
