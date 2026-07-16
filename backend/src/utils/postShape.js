// Shared shaping for a public dream row → the client-facing "post" object.
// Extracted from routes/posts.js so the feed and the Top-Dreams snapshot use
// the exact same shape + anonymity rules (anonymous posts never leak author).
const GROUP = 'Dreams'; // single community for now (label: d/Dreams)

const mediaType = (d) => (d.video_url ? 'video' : d.image_url ? 'image' : 'none');

const shapePost = (r) => {
  const anon = !!r.is_anonymous;
  return {
    id: r.id,
    group: GROUP,
    // Anonymous posts never expose the author's id, name, or avatar to anyone.
    author_id: anon ? null : r.user_id,
    author: anon ? 'Anonymous' : r.username,
    author_avatar: anon ? null : r.avatar_url,
    is_anonymous: anon,
    title: r.title || 'Untitled dream',
    body: r.transcript || '',
    media_type: mediaType(r),
    media_url: r.video_url || r.image_url || null,
    image_url: r.image_url || null,
    video_url: r.video_url || null,
    score: Number(r.score || 0),
    comment_count: Number(r.comment_count || 0),
    my_vote: Number(r.my_vote || 0),
    is_saved: !!r.my_save, // present when the query LEFT JOINs saved_posts
    is_public: r.is_public !== undefined ? !!r.is_public : true, // detail/journal only
    created_at: r.created_at,
  };
};

module.exports = { GROUP, mediaType, shapePost };
