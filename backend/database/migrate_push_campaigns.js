// Daily push-campaign system (super-admin controlled).
//   push_campaigns — the pool of rotating messages
//   push_runs      — history of every send (manual + scheduled)
//   push_config    — single-row schedule config (enable, time IST, rotation)
// Re-runnable; seeds 6 starter messages only if the pool is empty.
require('dotenv').config({ path: '../.env' });
const { Pool } = require('pg');
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });

const schema = `
CREATE TABLE IF NOT EXISTS push_campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title VARCHAR(120) NOT NULL,
  body  VARCHAR(240) NOT NULL,
  deep_link VARCHAR(120),
  active BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 0,
  send_count INTEGER NOT NULL DEFAULT 0,
  last_sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS push_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id UUID REFERENCES push_campaigns(id) ON DELETE SET NULL,
  title VARCHAR(120), body VARCHAR(240),
  recipients INTEGER NOT NULL DEFAULT 0,
  success INTEGER NOT NULL DEFAULT 0,
  trigger VARCHAR(12) NOT NULL DEFAULT 'manual',   -- manual | scheduled
  sent_by VARCHAR(80),
  sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_push_runs_at ON push_runs(sent_at DESC);

CREATE TABLE IF NOT EXISTS push_config (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  enabled  BOOLEAN NOT NULL DEFAULT false,
  hour     INTEGER NOT NULL DEFAULT 20 CHECK (hour BETWEEN 0 AND 23),   -- IST
  minute   INTEGER NOT NULL DEFAULT 0  CHECK (minute BETWEEN 0 AND 59),
  rotation VARCHAR(12) NOT NULL DEFAULT 'sequential',                   -- sequential | random
  last_index INTEGER NOT NULL DEFAULT -1,
  last_run_date DATE
);
INSERT INTO push_config (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
`;

const seeds = [
  ['Your dreams miss you 🌙', 'Capture last night’s dream before it fades away.', 'Record'],
  ['The dream world is awake 🌌', 'See what everyone is dreaming about right now.', 'Feed'],
  ['3 free AI dreams today 🎨', 'Turn your dream into stunning art — free.', 'Record'],
  ['What did you dream? 💭', 'Tap to record your dream in 30 seconds.', 'Record'],
  ['Fresh dreams just landed ✨', 'New dreams are waiting in your feed.', 'Feed'],
  ['Keep your streak alive 🔥', 'Log tonight’s dream and don’t break the chain.', 'Record'],
];

(async () => {
  console.log('Creating push-campaign schema…');
  try {
    await pool.query(schema);
    const n = (await pool.query('SELECT COUNT(*)::int c FROM push_campaigns')).rows[0].c;
    if (n === 0) {
      for (let i = 0; i < seeds.length; i++) {
        await pool.query('INSERT INTO push_campaigns (title, body, deep_link, sort_order) VALUES ($1,$2,$3,$4)', [...seeds[i], i + 1]);
      }
      console.log(`  ✓ seeded ${seeds.length} starter messages`);
    } else { console.log(`  • ${n} campaigns already exist (no seed)`); }
    console.log('  ✓ schema ready; default schedule = 8:00 PM IST, sequential, DISABLED');
  } catch (e) { console.error('✗', e.message); process.exit(1); }
  finally { await pool.end(); }
})();
