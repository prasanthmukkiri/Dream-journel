require('dotenv').config();
const { Pool } = require('pg');
const bcrypt = require('bcrypt');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
  connectionTimeoutMillis: 30000,
});

const USERS = [
  {
    email: 'aryan.sharma@gmail.com',
    password: 'Dream@1234',
    username: 'aryan_dreams',
    full_name: 'Aryan Sharma',
    bio: 'I dream in colors 🌈 Architecture student who sees buildings in his sleep.',
    country: 'India',
    dob: '2001-03-15',
    links: [{ label: 'Instagram', url: 'https://instagram.com/aryan_dreams' }],
  },
  {
    email: 'priya.nair@gmail.com',
    password: 'Dream@1234',
    username: 'priya_cosmos',
    full_name: 'Priya Nair',
    bio: 'Lucid dreamer. Art student. I paint what I see at night 🎨',
    country: 'India',
    dob: '2000-07-22',
    links: [{ label: 'Instagram', url: 'https://instagram.com/priya_cosmos' }],
  },
  {
    email: 'rohan.mehta@gmail.com',
    password: 'Dream@1234',
    username: 'rohan_sleepwalker',
    full_name: 'Rohan Mehta',
    bio: 'Software engineer by day, dream explorer by night 🌙',
    country: 'India',
    dob: '1999-11-08',
    links: [{ label: 'Twitter', url: 'https://twitter.com/rohan_mehta' }],
  },
  {
    email: 'ananya.iyer@gmail.com',
    password: 'Dream@1234',
    username: 'ananya_stardust',
    full_name: 'Ananya Iyer',
    bio: 'Recurring dreams about the ocean 🌊 Psychology major exploring the subconscious.',
    country: 'India',
    dob: '2002-05-30',
    links: [{ label: 'Website', url: 'https://ananya-dreams.netlify.app' }],
  },
  {
    email: 'vikram.reddy@gmail.com',
    password: 'Dream@1234',
    username: 'vikram_nightsky',
    full_name: 'Vikram Reddy',
    bio: 'Astrophysics nerd dreaming about galaxies every night ✨',
    country: 'India',
    dob: '1998-09-12',
    links: [{ label: 'LinkedIn', url: 'https://linkedin.com/in/vikram-reddy' }],
  },
  {
    email: 'kavya.krishna@gmail.com',
    password: 'Dream@1234',
    username: 'kavya_moonchild',
    full_name: 'Kavya Krishna',
    bio: 'Music producer. My best beats come from dream memories 🎵',
    country: 'India',
    dob: '2001-01-19',
    links: [{ label: 'Instagram', url: 'https://instagram.com/kavya_moonchild' }, { label: 'YouTube', url: 'https://youtube.com/@kavya_music' }],
  },
  {
    email: 'aditya.singh@gmail.com',
    password: 'Dream@1234',
    username: 'aditya_dreamweaver',
    full_name: 'Aditya Singh',
    bio: 'Filmmaker capturing dreams on screen 🎬 Mumbai',
    country: 'India',
    dob: '1997-04-03',
    links: [{ label: 'YouTube', url: 'https://youtube.com/@aditya_films' }],
  },
  {
    email: 'meera.patel@gmail.com',
    password: 'Dream@1234',
    username: 'meera_visions',
    full_name: 'Meera Patel',
    bio: 'Yoga teacher & dream journal enthusiast 🧘‍♀️ Every dream is a message.',
    country: 'India',
    dob: '1995-08-25',
    links: [{ label: 'Instagram', url: 'https://instagram.com/meera_yoga' }],
  },
  {
    email: 'karan.joshi@gmail.com',
    password: 'Dream@1234',
    username: 'karan_sleepscapes',
    full_name: 'Karan Joshi',
    bio: 'Game dev building worlds inspired by my dreams 🎮',
    country: 'India',
    dob: '2000-12-07',
    links: [{ label: 'Twitter', url: 'https://twitter.com/karan_dev' }, { label: 'Website', url: 'https://karangames.io' }],
  },
  {
    email: 'divya.menon@gmail.com',
    password: 'Dream@1234',
    username: 'divya_dreamcatcher',
    full_name: 'Divya Menon',
    bio: 'Poet & novelist. My stories live between sleep and waking 📖',
    country: 'India',
    dob: '1999-06-14',
    links: [{ label: 'Instagram', url: 'https://instagram.com/divya_writes' }, { label: 'Website', url: 'https://divyawrites.com' }],
  },
];

async function main() {
  console.log('Seeding 10 fake users...\n');

  for (const u of USERS) {
    const hash = await bcrypt.hash(u.password, 12);
    const avatar = `https://api.dicebear.com/7.x/thumbs/png?seed=${u.username}&backgroundColor=8b5cf6,7c3aed,6d28d9`;

    // Check if user already exists
    const exists = await pool.query('SELECT id FROM users WHERE email = $1 OR username = $2', [u.email, u.username]);
    if (exists.rows.length > 0) {
      console.log(`⚠  Skipped (already exists): ${u.email}`);
      continue;
    }

    const { rows } = await pool.query(
      `INSERT INTO users
        (id, email, password_hash, username, full_name, bio, avatar_url, country, dob, links,
         email_verified, dream_streak, last_dream_date, created_at)
       VALUES
        (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $8, $9, true, $10,
         CURRENT_DATE - (floor(random()*10)::int),
         NOW() - (random() * interval '60 days'))
       RETURNING id, email, username`,
      [
        u.email,
        hash,
        u.username,
        u.full_name,
        u.bio,
        avatar,
        u.country,
        u.dob,
        JSON.stringify(u.links),
        Math.floor(Math.random() * 15) + 1,
      ]
    );

    console.log(`✓ Created: ${rows[0].username} (${rows[0].email})  id: ${rows[0].id}`);
    console.log(`  Password: ${u.password}`);
    console.log(`  Avatar:   ${avatar}\n`);
  }

  console.log('Done! All users seeded.');
  await pool.end();
}

main().catch(err => { console.error(err); process.exit(1); });
