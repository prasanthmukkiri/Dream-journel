require('dotenv').config();
const pool = require('./src/config/database');
const cloudinary = require('./src/config/cloudinary');
const { extractPublicId } = require('./src/services/cloudinaryService');

async function main() {
  const { rows } = await pool.query('SELECT id, image_url, image_urls FROM dreams LIMIT 10');
  console.log(`Found ${rows.length} dreams\n`);

  for (const r of rows) {
    console.log('Dream:', r.id);
    if (r.image_url) {
      const pid = extractPublicId(r.image_url);
      console.log('  image_url   :', r.image_url);
      console.log('  public_id   :', pid);
      const res = await cloudinary.uploader.destroy(pid, { resource_type: 'image' });
      console.log('  delete result:', JSON.stringify(res));
    }
    const urls = Array.isArray(r.image_urls) ? r.image_urls
      : (typeof r.image_urls === 'string' ? JSON.parse(r.image_urls || '[]') : []);
    for (const u of urls) {
      if (u && u !== r.image_url) {
        const pid = extractPublicId(u);
        console.log('  extra url   :', u);
        console.log('  public_id   :', pid);
        const res = await cloudinary.uploader.destroy(pid, { resource_type: 'image' });
        console.log('  delete result:', JSON.stringify(res));
      }
    }
    console.log();
  }

  await pool.end();
}

main().catch(console.error);
