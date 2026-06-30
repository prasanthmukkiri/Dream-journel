// Deletes ALL Cloudinary assets in echo/dreams and echo/audio folders
// that have no matching dream in the database (orphaned assets).
require('dotenv').config();
const { Pool } = require('pg');
const cloudinary = require('../src/config/cloudinary');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
  connectionTimeoutMillis: 10000,
});

async function main() {
  // Get all public IDs currently in Cloudinary
  const listAll = async (folder, resourceType = 'image') => {
    const results = [];
    let nextCursor;
    do {
      const res = await cloudinary.api.resources({
        resource_type: resourceType,
        type: 'upload',
        prefix: folder,
        max_results: 500,
        next_cursor: nextCursor,
      });
      results.push(...res.resources.map(r => r.public_id));
      nextCursor = res.next_cursor;
    } while (nextCursor);
    return results;
  };

  console.log('Fetching Cloudinary assets...');
  const [imageIds, audioIds] = await Promise.all([
    listAll('echo/dreams', 'image'),
    listAll('echo/audio', 'video'),
  ]);
  console.log(`Found ${imageIds.length} images, ${audioIds.length} audio files in Cloudinary`);

  // Get all public IDs referenced in the database
  const { rows } = await pool.query(`
    SELECT image_url, image_urls, cloudinary_ids, audio_url, audio_public_id
    FROM dreams
  `);

  const dbImageIds = new Set();
  const dbAudioIds = new Set();

  const parseJson = (v) => {
    if (Array.isArray(v)) return v;
    try { return JSON.parse(v || '[]'); } catch { return []; }
  };

  const extractPid = (url) => {
    if (!url) return null;
    const parts = url.split('/');
    const idx = parts.indexOf('upload');
    if (idx === -1) return null;
    let start = idx + 1;
    if (/^v\d+$/.test(parts[start])) start++;
    return parts.slice(start).join('/').replace(/\.[^/.]+$/, '') || null;
  };

  for (const row of rows) {
    const storedIds = parseJson(row.cloudinary_ids).filter(Boolean);
    if (storedIds.length > 0) {
      storedIds.forEach(id => dbImageIds.add(id));
    } else {
      const allUrls = [row.image_url, ...parseJson(row.image_urls)].filter(Boolean);
      allUrls.forEach(u => { const pid = extractPid(u); if (pid) dbImageIds.add(pid); });
    }
    if (row.audio_public_id) {
      dbAudioIds.add(row.audio_public_id);
    } else if (row.audio_url) {
      const pid = extractPid(row.audio_url);
      if (pid) dbAudioIds.add(pid);
    }
  }

  console.log(`DB references: ${dbImageIds.size} images, ${dbAudioIds.size} audio\n`);

  // Delete orphaned images
  const orphanImages = imageIds.filter(id => !dbImageIds.has(id));
  console.log(`Orphaned images to delete: ${orphanImages.length}`);
  for (const pid of orphanImages) {
    const res = await cloudinary.uploader.destroy(pid, { resource_type: 'image' });
    console.log(`  DELETE image "${pid}" → ${res.result}`);
  }

  // Delete orphaned audio
  const orphanAudio = audioIds.filter(id => !dbAudioIds.has(id));
  console.log(`\nOrphaned audio to delete: ${orphanAudio.length}`);
  for (const pid of orphanAudio) {
    const res = await cloudinary.uploader.destroy(pid, { resource_type: 'video' });
    console.log(`  DELETE audio "${pid}" → ${res.result}`);
  }

  console.log('\nDone.');
  await pool.end();
}

main().catch(err => { console.error(err); process.exit(1); });
