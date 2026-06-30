// Seed a few located public dreams + accepted connections so the live map
// shows real pins + an arc. Sample/demo data — safe to delete later.
require('dotenv').config({ path: '../.env' });
const pool = require('../src/config/database');

(async () => {
  const users = (await pool.query('SELECT id, username FROM users ORDER BY created_at')).rows;
  if (users.length === 0) { console.log('no users'); process.exit(0); }

  // Put the likely logged-in user first so they see an arc they belong to
  const idx = users.findIndex(u => u.username === 'prasanth_mukkiri');
  if (idx > 0) { const [u] = users.splice(idx, 1); users.unshift(u); }

  const seeds = [
    ['Falling Through Clouds',  'flying',     28.61,  77.20, ['clouds', 'falling', 'sky', 'freedom']],   // Delhi
    ['The Mirror City',         'mysterious', 40.71, -74.00, ['mirror', 'city', 'identity']],            // New York
    ['Breathing Underwater',    'water',      35.68, 139.69, ['ocean', 'breath', 'village']],            // Tokyo
    ['The Shadow That Follows', 'scary',      51.50,  -0.12, ['shadow', 'chase', 'hallway']],            // London
    ['The Moment I Went Lucid', 'lucid',     -33.86, 151.20, ['market', 'clarity', 'flying']],           // Sydney
    ['A City Made of Tide',     'water',      48.85,   2.35, ['tide', 'water', 'city']],                 // Paris
  ];

  const made = [];
  for (let i = 0; i < seeds.length; i++) {
    const u = users[i % users.length];
    const [title, mood, lat, lng, sym] = seeds[i];
    const r = await pool.query(
      `INSERT INTO dreams (id, user_id, transcript, title, mood, image_url, symbols, emotions, themes, is_public, lat, lng, created_at)
       VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, '{}', '{}', true, $7, $8, NOW())
       RETURNING id`,
      [u.id, `${title} — a vivid dream drifting through the night.`, title, mood,
       `https://picsum.photos/seed/${encodeURIComponent(title)}/800/800`, sym, lat, lng]
    );
    made.push({ id: r.rows[0].id, uid: u.id });
  }

  const mkConn = async (a, b, score) => {
    if (a.uid === b.uid) return;
    const aFirst = a.uid < b.uid;
    const ua = aFirst ? a.uid : b.uid, ub = aFirst ? b.uid : a.uid;
    const da = aFirst ? a.id : b.id, db = aFirst ? b.id : a.id;
    await pool.query(
      `INSERT INTO connections (user_a, user_b, dream_a, dream_b, score, a_accepted, b_accepted, status, responded_at)
       VALUES ($1,$2,$3,$4,$5,true,true,'accepted',NOW())
       ON CONFLICT (user_a, user_b) DO UPDATE SET status='accepted', a_accepted=true, b_accepted=true, dream_a=$3, dream_b=$4`,
      [ua, ub, da, db, score]
    );
  };
  await mkConn(made[0], made[1], 0.93); // includes the logged-in user
  await mkConn(made[2], made[4], 0.91);

  const pts = (await pool.query(`SELECT count(*) FROM dreams WHERE is_public=true AND lat IS NOT NULL AND created_at > NOW() - INTERVAL '24 hours'`)).rows[0].count;
  const arcs = (await pool.query(`SELECT count(*) FROM connections WHERE status='accepted'`)).rows[0].count;
  console.log(`SEEDED ok → map_points=${pts}  accepted_connection_arcs=${arcs}`);
  process.exit(0);
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
