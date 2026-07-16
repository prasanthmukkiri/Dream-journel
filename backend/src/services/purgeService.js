const pool = require('../config/database');
const logger = require('../config/logger');
const { deleteByPublicId, extractPublicId } = require('./cloudinaryService');

// Everything a dream row stores about its Cloudinary media.
const DREAM_ASSET_COLUMNS =
  'image_url, image_urls, cloudinary_ids, audio_url, audio_public_id, video_url, video_public_id';

const parseJsonArray = (v) => {
  if (Array.isArray(v)) return v;
  try { return JSON.parse(v || '[]'); } catch { return []; }
};

// Fire-and-forget deletion of every Cloudinary asset referenced by a dream row
// (AI images, voice recording, dream video). Failures are logged, never thrown,
// so a Cloudinary outage can't block the DB delete that already happened.
const deleteDreamAssets = (dream) => {
  const logFail = (kind, pid) => (err) =>
    logger.error(`Cloudinary ${kind} delete failed`, { pid, err: err.message });

  const storedIds = parseJsonArray(dream.cloudinary_ids).filter(Boolean);
  if (storedIds.length > 0) {
    // New records: use stored public IDs directly
    storedIds.forEach((pid) => deleteByPublicId(pid, 'image').catch(logFail('image', pid)));
  } else {
    // Old records: extract from URLs
    const seen = new Set();
    [dream.image_url, ...parseJsonArray(dream.image_urls)].filter(Boolean).forEach((url) => {
      const pid = extractPublicId(url);
      if (pid && !seen.has(pid)) {
        seen.add(pid);
        deleteByPublicId(pid, 'image').catch(logFail('image', pid));
      }
    });
  }

  const audioPid = dream.audio_public_id || extractPublicId(dream.audio_url);
  if (audioPid) deleteByPublicId(audioPid, 'video').catch(logFail('audio', audioPid));

  const videoPid = dream.video_public_id || extractPublicId(dream.video_url);
  if (videoPid) deleteByPublicId(videoPid, 'video').catch(logFail('video', videoPid));
};

// Hard-delete a dream plus everything that doesn't cascade: votes on the post
// and on its comments (votes are polymorphic — no FK), then its Cloudinary
// media. Returns the deleted row (id, title, user_id) or null if not found.
const purgeDream = async (dreamId) => {
  const { rows } = await pool.query(
    `SELECT id, title, user_id, ${DREAM_ASSET_COLUMNS} FROM dreams WHERE id = $1`,
    [dreamId]
  );
  if (!rows[0]) return null;

  await pool.query(
    `DELETE FROM votes WHERE target_id = $1
        OR target_id IN (SELECT id FROM comments WHERE dream_id = $1)`,
    [dreamId]
  );
  await pool.query('DELETE FROM dreams WHERE id = $1', [dreamId]);
  deleteDreamAssets(rows[0]);
  return rows[0];
};

// Hard-delete a user account plus everything that doesn't cascade: votes on
// their dreams, on comments under their dreams, and on comments they wrote
// elsewhere — then every Cloudinary asset of every dream they had, and their
// avatar. Returns true if the user existed.
const purgeUser = async (userId) => {
  const [{ rows: dreams }, { rows: users }] = await Promise.all([
    pool.query(`SELECT ${DREAM_ASSET_COLUMNS} FROM dreams WHERE user_id = $1`, [userId]),
    pool.query('SELECT id, avatar_url FROM users WHERE id = $1', [userId]),
  ]);
  if (!users[0]) return false;

  // Must run before the user row goes away: the subqueries need the rows that
  // are about to cascade-delete.
  await pool.query(
    `DELETE FROM votes WHERE
        target_id IN (SELECT id FROM dreams WHERE user_id = $1)
        OR target_id IN (SELECT c.id FROM comments c JOIN dreams d ON d.id = c.dream_id WHERE d.user_id = $1)
        OR target_id IN (SELECT id FROM comments WHERE user_id = $1)`,
    [userId]
  );
  await pool.query('DELETE FROM users WHERE id = $1', [userId]);

  dreams.forEach(deleteDreamAssets);
  const avatarPid = extractPublicId(users[0].avatar_url);
  if (avatarPid) {
    deleteByPublicId(avatarPid, 'image').catch((err) =>
      logger.error('Cloudinary avatar delete failed', { avatarPid, err: err.message })
    );
  }
  return true;
};

module.exports = { purgeDream, purgeUser, deleteDreamAssets, DREAM_ASSET_COLUMNS };
