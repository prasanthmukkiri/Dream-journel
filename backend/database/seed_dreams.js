// Launch seed: one good, located dream per persona across India.
// - Deletes nothing (cleanup already done separately).
// - Creates the new personas that don't exist yet (with dicebear avatars).
// - Runs each dream through the REAL pipeline: analyzeDream (Groq) for
//   symbols/emotions/themes/mood/title, then an embedding, so seeded dreams are
//   indistinguishable from real ones and show in the feed, matching and map.
// - Public, non-anonymous, located, timestamps within the last 6 days (the map
//   shows a 7-day window), varied engagement.
//   RUN:  cd backend && node database/seed_dreams.js
require('dotenv').config();
const pool = require('../src/config/database');
const bcrypt = require('bcrypt');
const { analyzeDream } = require('../src/services/aiService');
const { embedText, dreamEmbeddingText, toVectorLiteral } = require('../src/services/embeddingService');
const { canonicalUsername } = require('../src/utils/username');

// 9 personas already exist; the rest are created. `city` = [name, lat, lng].
const D = [
  // ── existing personas ──────────────────────────────────────────────────
  { u: 'meera_visions', city: ['Mumbai', 19.076, 72.877], likes: 14,
    t: "I was walking on the sea at Marine Drive at night, the water hard as glass under my feet. Every wave held a frozen reflection of a different version of me, and if I looked too long at one, I started becoming her." },
  { u: 'rohan_sleepwalker', city: ['Delhi', 28.613, 77.209], likes: 9,
    t: "I kept missing the same metro train at Rajiv Chowk. Each time the doors closed, the station got a little older — tiles cracking, lights dimming — until I was the only person left on a platform from fifty years ago." },
  { u: 'karan_sleepscapes', city: ['Bengaluru', 12.972, 77.594], likes: 22,
    t: "My old terrace turned into a runway and I could take off just by running fast enough. I flew over the whole city but the traffic below had frozen mid-honk, everyone looking up at me, and I felt embarrassed instead of free." },
  { u: 'priya_cosmos', city: ['Hyderabad', 17.385, 78.487], likes: 31,
    t: "I found a door inside Charminar that opened onto deep space. My late grandmother was sitting on a charpai among the stars, stitching a quilt out of constellations, and she told me not to be afraid of the dark between them." },
  { u: 'kavya_moonchild', city: ['Chennai', 13.083, 80.271], likes: 7,
    t: "The Marina waves kept whispering my name in my mother's voice. I waded in to answer and the ocean was only ankle-deep forever, no matter how far I walked." },
  { u: 'vikram_nightsky', city: ['Kolkata', 22.573, 88.364], likes: 18,
    t: "A tram made of paper carried me through Kolkata in the rain. It never got wet. The conductor had my father's face and kept punching holes in a ticket that showed all the years I'd forgotten." },
  { u: 'divya_dreamcatcher', city: ['Pune', 18.520, 73.857], likes: 5,
    t: "I was late for an exam in a school that kept rearranging its corridors. Every door I opened led back to my childhood bedroom, and the clock on the wall had melted into a slow-dripping candle." },
  { u: 'ananya_stardust', city: ['Jaipur', 26.912, 75.787], likes: 26,
    t: "The pink walls of the old city breathed like lungs. I climbed Nahargarh at dusk and the whole of Jaipur below folded up into a tiny paper model I could hold, still lit with a thousand real windows." },
  { u: 'aryan_dreams', city: ['Ahmedabad', 23.023, 72.572], likes: 11,
    t: "I was flying a kite on Uttarayan but the string was tied to my own heartbeat. When the kite dipped, my chest ached; when it soared, I couldn't stop laughing. Then the string cut, and I woke before it landed." },

  // ── new personas ───────────────────────────────────────────────────────
  { u: 'aisha_moonlit', name: 'Aisha Khan', city: ['Lucknow', 26.847, 80.947], likes: 8,
    t: "The whole of Hazratganj had turned to warm ghee-light. I ate a plate of galauti kebabs that never emptied, and with every bite I remembered a stranger's happy memory as if it were mine." },
  { u: 'dev_lucid', name: 'Dev Malhotra', city: ['Kochi', 9.932, 76.267], likes: 34,
    t: "I realised I was dreaming while standing on the Chinese fishing nets at sunset, so I decided to breathe underwater. The backwaters were full of slow golden fish that spelled out sentences I couldn't quite read before they scattered." },
  { u: 'sneha_reverie', name: 'Sneha Rao', city: ['Varanasi', 25.318, 82.973], likes: 41,
    t: "Every diya floating on the Ganga at Dashashwamedh was a year of my life. I walked down the ghat steps into the river to save one that was drifting away, and the water was made of soft candle wax." },
  { u: 'arjun_nocturne', name: 'Arjun Bhat', city: ['Amritsar', 31.634, 74.873], likes: 16,
    t: "Inside the Golden Temple the reflection in the sarovar didn't match anyone standing there. When I looked into it I saw a hall full of people I'd loved and lost, all of them singing, none of them turning around." },
  { u: 'isha_stargazer', name: 'Isha Verma', city: ['Panaji', 15.491, 73.828], likes: 12,
    t: "A Goan beach at 3am where the sand glowed like the sky. I lay down and the stars came loose and settled on me like sand, and I understood I could stay there as long as I didn't fall asleep inside the dream." },
  { u: 'rahul_driftwood', name: 'Rahul Sen', city: ['Chandigarh', 30.733, 76.780], likes: 4,
    t: "I was rowing a boat across the Sukhna Lake but the water kept turning into a giant chessboard. Each square I crossed made me one move older, and a hand I couldn't see was deciding where I'd go next." },
  { u: 'tara_slumber', name: 'Tara Nanda', city: ['Bhopal', 23.260, 77.413], likes: 19,
    t: "The lakes of Bhopal rose up into the sky and hung there like two blue moons. I was on a rooftop trying to warn everyone, but my voice came out as birds that flew away before anyone could hear the words." },
  { u: 'nikhil_mirage', name: 'Nikhil Deshmukh', city: ['Indore', 22.720, 75.858], likes: 6,
    t: "Sarafa bazaar at midnight, but every stall sold a different version of my future for the price of a memory. I bought one, tasted it — it was jalebi and rain — and forgot which memory I'd handed over." },
  { u: 'pooja_dreamtide', name: 'Pooja Iyer', city: ['Nagpur', 21.146, 79.088], likes: 10,
    t: "An orange orchard where the fruit were tiny suns. I picked one and it was warm and heavy, and when I peeled it, morning poured out and the dream started dissolving into real daylight." },
  { u: 'sameer_wanderer', name: 'Sameer Qureshi', city: ['Visakhapatnam', 17.687, 83.219], likes: 23,
    t: "I was standing on Ramakrishna beach when the sea drew all the way back to the horizon, revealing a drowned city of my old houses. I walked out to visit them before the water came rushing back, and it never did." },
  { u: 'anjali_nightbloom', name: 'Anjali Pillai', city: ['Coimbatore', 11.017, 76.956], likes: 15,
    t: "The looms of an old mill wove cloth out of sound. I pressed my hand to the fabric and heard my whole family talking in another room, years ago, all at once, and I didn't want to lift my hand away." },
  { u: 'varun_echoes', name: 'Varun Kapoor', city: ['Guwahati', 26.144, 91.736], likes: 28,
    t: "The Brahmaputra flowed upward into the clouds and I was in a ferry climbing it like a staircase of water. On the far bank waited a version of me who'd made every choice I didn't, and he waved kindly." },
  { u: 'riya_lucidsky', name: 'Riya Ghosh', city: ['Bhubaneswar', 20.296, 85.825], likes: 13,
    t: "Every temple in the old city rang its bell at the exact same second and the sound became solid, a golden dome over the whole town. I floated up inside it and could see everyone's dreams glowing through their roofs." },
  { u: 'akash_dreamer', name: 'Akash Reddy', city: ['Mysuru', 12.295, 76.639], likes: 37,
    t: "Mysore Palace lit up not with bulbs but with fireflies, ten lakh of them, spelling out a message. I read half of it before they scattered — it was in my own handwriting, and it said don't wake up yet." },
  { u: 'neha_moonpool', name: 'Neha Saxena', city: ['Udaipur', 24.585, 73.712], likes: 21,
    t: "I was swimming in Lake Pichola at night and the palace reflected on the water was more real than the one on the shore. I kept trying to swim into the reflection, and each stroke made the moon a little bigger." },
  { u: 'siddharth_veil', name: 'Siddharth Menon', city: ['Shimla', 31.105, 77.173], likes: 9,
    t: "The Mall Road kept snowing indoors. I followed my own footprints backward through the deodar forest and they led to a bench where a younger me sat waiting, refusing to tell me what he knew." },
  { u: 'lakshmi_dreams', name: 'Lakshmi Nair', city: ['Rishikesh', 30.087, 78.267], likes: 44,
    t: "I crossed the Lakshman Jhula and the bridge kept getting longer the more I walked. The Ganga below flowed with light instead of water, and every prayer ever whispered here drifted up past me like moths." },
  { u: 'rohit_sleepwave', name: 'Rohit Chauhan', city: ['Darjeeling', 27.036, 88.263], likes: 17,
    t: "The toy train climbed through clouds so thick they were solid. When it broke through, Kanchenjunga wasn't a mountain but an enormous sleeping animal, breathing slowly, and everyone on the train went quiet." },
  { u: 'shreya_nebula', name: 'Shreya Joshi', city: ['Puducherry', 11.914, 79.812], likes: 25,
    t: "The French Quarter streets rearranged into a spiral every time I blinked. At the centre was a yellow café where my grandmother served filter coffee and asked why I'd taken so long to visit." },
  { u: 'manish_hazel', name: 'Manish Yadav', city: ['Madurai', 9.925, 78.119], likes: 8,
    t: "The gopurams of the Meenakshi temple bent down to whisper to me. Each carved figure told a different piece of one story, and I ran between them trying to hear the ending before the temple straightened up again." },
  { u: 'gauri_whisper', name: 'Gauri Deshpande', city: ['Surat', 21.170, 72.831], likes: 6,
    t: "I was sorting diamonds in a workshop but each stone held a tiny frozen moment of someone's life. My job was to find the one that was mine, and I kept getting distracted living inside the others." },
  { u: 'abhishek_astral', name: 'Abhishek Roy', city: ['Kanpur', 26.449, 80.332], likes: 11,
    t: "The Ganga at Kanpur turned into a highway of light and I drove down it in my father's old scooter. Every bridge I passed under showed a year I'd forgotten, and the fuel gauge was measured in heartbeats." },
  { u: 'mira_dusk', name: 'Mira Kulkarni', city: ['Patna', 25.594, 85.138], likes: 14,
    t: "I was on a boat on the Ganga watching thousands of paper boats float the other way, each carrying a small burning lamp. When I reached for one, it held a note in my mother's handwriting I'd never been given." },
  { u: 'karthik_slumbers', name: 'Karthik Subramanian', city: ['Ranchi', 23.344, 85.310], likes: 5,
    t: "A waterfall near Ranchi flowed sideways across the sky. I climbed into it and the water was warm and slow, full of the voices of everyone who'd ever stood beneath it wishing for something." },
  { u: 'deepa_lantern', name: 'Deepa Menon', city: ['Raipur', 21.251, 81.630], likes: 12,
    t: "The whole city was lit by a single enormous diya in the town square, and everyone's shadow was doing something different from them — dancing, weeping, flying — a second secret life stitched to their feet." },
  { u: 'yash_driftsleep', name: 'Yash Agarwal', city: ['Dehradun', 30.317, 78.032], likes: 20,
    t: "I was cycling down a Doon valley road when the mountains gently leaned in and closed over me like hands. Inside it was warm and dark and I could hear the whole valley's rivers as one slow heartbeat." },
  { u: 'sanya_moonveil', name: 'Sanya Kapadia', city: ['Srinagar', 34.084, 74.797], likes: 39,
    t: "A shikara carried me across the Dal Lake but the lake was the night sky turned upside down. I trailed my hand in the stars and each one I touched played a few seconds of a song I'd loved as a child." },
  { u: 'imran_nightfall', name: 'Imran Sheikh', city: ['Jodhpur', 26.238, 73.024], likes: 16,
    t: "The blue houses of Jodhpur unstacked themselves and floated up like a slow blue snow, and I climbed from one to the next toward Mehrangarh, afraid to look down at how high the whole city had risen." },
  { u: 'bhavana_dreamlet', name: 'Bhavana Rao', city: ['Agra', 27.177, 78.008], likes: 30,
    t: "The Taj Mahal was made of moonlight and I could walk straight through its walls. Inside was a garden where everyone I'd ever said goodbye to was planting the same white flower, in total silence." },
  { u: 'omkar_stillwater', name: 'Omkar Patil', city: ['Nashik', 19.997, 73.790], likes: 7,
    t: "During a dream Kumbh Mela, millions of people all stepped into the Godavari at once and vanished into ripples of light. I was the only one left on the bank, holding everyone's folded clothes." },
  { u: 'jaya_starfall', name: 'Jaya Reddy', city: ['Vadodara', 22.307, 73.181], likes: 9,
    t: "The palace turned into a music box and the whole city spun slowly to a tune I almost recognised. Everyone danced the same steps except me; I kept forgetting them and starting my own dance instead." },
  { u: 'naveen_dreamloom', name: 'Naveen Kumar', city: ['Thiruvananthapuram', 8.524, 76.937], likes: 22,
    t: "The temple's golden flagstaff grew until it touched a second sun. I climbed it hand over hand and near the top the air was full of soft warm rain that tasted of every meal my mother ever cooked." },
  { u: 'kritika_moonwake', name: 'Kritika Bansal', city: ['Jamshedpur', 22.804, 86.203], likes: 4,
    t: "The steel mills poured molten light instead of metal, and it cooled into little glowing animals that followed me home. I let them into my old house and the rooms filled up with warm quiet company." },
  { u: 'harsh_reveries', name: 'Harsh Trivedi', city: ['Gwalior', 26.218, 78.183], likes: 13,
    t: "Gwalior Fort floated a foot above its own hill. I slipped my hand into the gap beneath it and felt the whole weight of history balanced there, light as a held breath, waiting for me to decide something." },
  { u: 'swati_nightsong', name: 'Swati Hegde', city: ['Aurangabad', 19.876, 75.343], likes: 18,
    t: "Inside the Ajanta caves the painted figures stepped off the walls to walk beside me. They didn't speak, only pointed at one unfinished painting and waited, as if they needed me to finish it before dawn." },
  { u: 'aditya_dreamfog', name: 'Aditya Saxena', city: ['Jabalpur', 23.181, 79.986], likes: 6,
    t: "I was on a boat drifting through the marble rocks and they closed above me into a white cathedral. The Narmada glowed from below and I saw my reflection ripple into every age I'd ever be." },
  { u: 'meghna_lull', name: 'Meghna Das', city: ['Ludhiana', 30.901, 75.857], likes: 8,
    t: "The mustard fields went gold to the horizon and each flower was ringing like a tiny bell. I lay down in them and the whole field sang me a lullaby in a language I'd forgotten I knew." },
  { u: 'sunil_sleepdrift', name: 'Sunil Menon', city: ['Kozhikode', 11.259, 75.780], likes: 15,
    t: "A dream monsoon over the Kozhikode beach where the rain fell upward. I stood in it holding an umbrella pointed at the ground and watched the sea rise gently into the clouds, taking the fishing boats with it." },
  { u: 'ira_moonsong', name: 'Ira Sharma', city: ['Warangal', 17.978, 79.594], likes: 11,
    t: "The thousand-pillar temple grew a thousand more pillars while I watched, and between them stood people from every part of my life, each holding a single lit lamp, none of them ageing." },
  { u: 'pranav_dusklight', name: 'Pranav Nair', city: ['Mangaluru', 12.914, 74.856], likes: 24,
    t: "I was on a fishing boat where the sea was thick with bioluminescence and every fish we caught turned into a small piece of a forgotten day. We threw them all back before I could keep even one." },
  { u: 'nandini_dreamweft', name: 'Nandini Rao', city: ['Tirupati', 13.628, 79.419], likes: 33,
    t: "The seven hills folded up like a paper fan and I was standing at the top, higher than the clouds. A queue of my past selves waited beside me, each handing the next a small offering, all the way down to a child." },
  { u: 'gaurav_slumberland', name: 'Gaurav Malhotra', city: ['Shillong', 25.578, 91.893], likes: 7,
    t: "The living root bridges of Meghalaya grew right through my old school. I walked across one and it swayed with my heartbeat, and on the far side it was raining inside a classroom I'd sat in twenty years ago." },
  { u: 'tanvi_starlit', name: 'Tanvi Shah', city: ['Gangtok', 27.339, 88.606], likes: 19,
    t: "Prayer flags unwound from the mountains and became a river of colour flowing through the sky. I caught one and it pulled me up over Gangtok, and every flag I passed whispered a wish someone had let go of." },
  { u: 'vivek_nightmere', name: 'Vivek Anand', city: ['Ajmer', 26.468, 74.639], likes: 5,
    t: "The Ana Sagar lake at night reflected a city that wasn't there. I rowed toward its lights and they turned out to be a thousand candles floating, each one the exact moment I'd been happiest and hadn't noticed." },
  { u: 'anushka_dreamdust', name: 'Anushka Sinha', city: ['Ujjain', 23.179, 75.785], likes: 12,
    t: "The bells of Mahakaleshwar rang backward and time in the whole city flowed the wrong way. I watched the Shipra un-flow, a festival un-happen, and myself grow younger until I was small enough to be carried." },
  { u: 'rana_moonshadow', name: 'Rana Pratap', city: ['Haridwar', 29.946, 78.164], likes: 27,
    t: "At the Ganga Aarti every flame lifted off its lamp and hovered, and then all of them arranged into the face of someone I'd never met but somehow missed terribly. The river held its breath and so did I." },
  { u: 'keerthi_reverel', name: 'Keerthi Menon', city: ['Siliguri', 26.727, 88.395], likes: 6,
    t: "A tea garden where the leaves were tiny green windows into other mornings. I picked a whole basket and each one I looked into showed a stranger waking up somewhere, stretching, starting a day I'd never see." },
  { u: 'sachin_dreamriver', name: 'Sachin Rane', city: ['Kota', 25.213, 75.865], likes: 4,
    t: "I was studying for an exam that would decide everything, but every equation on the page rearranged into a river. When I finally solved one it flowed off the paper and out the window, taking the pressure with it." },
  { u: 'payal_nocturnal', name: 'Payal Jain', city: ['Belagavi', 15.849, 74.498], likes: 10,
    t: "The old fort filled slowly with warm fog and lanterns floated in it at eye level. I moved between them and each lantern held a small scene of my life playing on loop, and I could step into any one to stay." },
  { u: 'mohit_sleepglass', name: 'Mohit Verma', city: ['Cuttack', 20.463, 85.879], likes: 8,
    t: "The silver filigree of the city grew over everything like frost — the streets, the river, my own hands — until the whole world was a delicate silver lace and I was afraid to move in case it shattered into morning." },
  { u: 'ritu_dreamhaze', name: 'Ritu Kapoor', city: ['Nainital', 29.380, 79.463], likes: 21,
    t: "The lake tilted up like a mirror standing on its edge and I could walk into it. On the other side was the same town but softer, warmer, and everyone I'd lost lived there quietly, waiting without impatience." },
];

const rndPast = () => {
  // within the last 6 days (map shows 7-day window), varied time of day
  const now = Date.now();
  const ms = Math.floor(Math.random() * 6 * 24 * 60 * 60 * 1000) + 30 * 60 * 1000;
  return new Date(now - ms);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  console.log(`Seeding ${D.length} located dreams…\n`);
  const passHash = await bcrypt.hash('EchoDreamer!' + Math.random().toString(36).slice(2), 10);
  let created = 0, seeded = 0, failed = 0;

  for (const d of D) {
    try {
      // 1) ensure the persona exists
      let ures = await pool.query('SELECT id FROM users WHERE username = $1', [d.u]);
      let userId = ures.rows[0]?.id;
      if (!userId) {
        const email = `${d.u.replace(/_/g, '.')}@gmail.com`;
        const avatar = `https://api.dicebear.com/7.x/notionists/png?seed=${encodeURIComponent(d.u)}&backgroundColor=b6e3f4,c0aede,d1d4f9,ffd5dc,ffdfbf`;
        const ins = await pool.query(
          `INSERT INTO users (id, username, username_canonical, full_name, email, password_hash, avatar_url,
                              email_verified, public_profile, show_in_feed, allow_matches, country)
           VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, true, true, true, true, 'India')
           RETURNING id`,
          [d.u, canonicalUsername(d.u), d.name, email, passHash, avatar]
        );
        userId = ins.rows[0].id;
        created++;
      } else {
        // existing persona: make sure it's fully visible / located-friendly
        await pool.query('UPDATE users SET public_profile = true, show_in_feed = true, allow_matches = true WHERE id = $1', [userId]);
      }

      // Idempotent: a persona that already has a located dream is already seeded —
      // skip so re-runs don't double-post (the 9 that succeeded first pass).
      const already = await pool.query('SELECT 1 FROM dreams WHERE user_id = $1 AND lat IS NOT NULL LIMIT 1', [userId]);
      if (already.rows.length) { process.stdout.write(`  · ${d.u.padEnd(22)} already seeded — skip\n`); continue; }

      // 2) real analysis (Groq) → metadata; fall back to light defaults on failure
      let a = {};
      try { a = await analyzeDream(d.t); } catch (_) { a = {}; }
      const title = (a.title || d.t.split(/[.,]/)[0]).slice(0, 100);
      const symbols = a.symbols || [];
      const emotions = a.emotions || [];
      const themes = a.themes || [];
      const mood = a.mood || 'surreal';

      // 3) insert the located, public dream
      const [cityName, lat, lng] = d.city;
      const created_at = rndPast();
      const dr = await pool.query(
        `INSERT INTO dreams (id, user_id, transcript, symbols, emotions, themes, mood, title,
                             language, is_public, is_anonymous, like_count, score, comment_count,
                             lat, lng, created_at)
         VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, 'english', true, false, $8, $8, 0, $9, $10, $11)
         RETURNING id`,
        [userId, d.t, symbols, emotions, themes, mood, title, d.likes, lat, lng, created_at]
      );

      // 4) embedding for feed + matching (best-effort)
      try {
        const vec = await embedText(dreamEmbeddingText({ title, mood, symbols, themes, transcript: d.t }));
        if (vec) await pool.query('UPDATE dreams SET embedding = $1::vector WHERE id = $2', [toVectorLiteral(vec), dr.rows[0].id]);
      } catch (_) {}

      seeded++;
      process.stdout.write(`  ✓ ${d.u.padEnd(22)} ${cityName.padEnd(18)} "${title.slice(0, 34)}"\n`);
      await sleep(1200); // throttle Groq/Gemini
    } catch (e) {
      failed++;
      console.log(`  ✗ ${d.u}: ${e.message}`);
    }
  }

  console.log(`\nDone. personas created: ${created} · dreams seeded: ${seeded} · failed: ${failed}`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('FATAL', e.message); process.exit(1); });
