// Trip API, stored in Cloudflare D1. Runs as the Worker's /api/* handler (src/worker.js) or as a Pages Function.
// Bindings: DB (D1), TRIP_KEY (secret: driver + co-pilot), FAMILY_KEY (optional secret: read-only family page).
//
// Team (TRIP_KEY):
//   GET  /api/ping                       -> {ok, role}
//   GET  /api/state[&since=MS]           -> {json, at} (204 if nothing newer)
//   POST /api/state {patch}              -> merges patch into the shared state
//   POST /api/pos {..} | [..]            -> logs positions
//   GET  /api/trail[&since=MS]           -> [[t, lat, lon, mile], ...]
//   GET  /api/posts[&since=MS]           -> journal (statuses, notes, photos, messages, cheers, milestones)
//   POST /api/posts {kind, text, ...}    -> adds a post; optional photo {full, thumb} as base64 JPEG
//   (expenses are posts with kind 'expense', amount, qty = gallons, cat; always private to the team)
//   POST /api/posts/delete {id}          -> removes a post (and its photo)
//   GET  /api/familykey                  -> {key} so the app can copy the family link
// Family (FAMILY_KEY) and team:
//   GET  /api/family                     -> what the family page shows (location precision set by the driver)
//   POST /api/cheer {who, text, emoji}   -> a cheer or short message for the driver (rate-limited)
//   GET  /api/photo?id=N[&s=thumb]       -> JPEG
// All routes take ?trip=ID.

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS state (trip TEXT PRIMARY KEY, json TEXT NOT NULL, at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS pos (id INTEGER PRIMARY KEY AUTOINCREMENT, trip TEXT NOT NULL, t INTEGER NOT NULL, lat REAL NOT NULL, lon REAL NOT NULL, acc REAL, spd REAL, mile REAL, src TEXT)`,
  `CREATE INDEX IF NOT EXISTS pos_trip_t ON pos (trip, t)`,
  `CREATE TABLE IF NOT EXISTS posts (id INTEGER PRIMARY KEY AUTOINCREMENT, trip TEXT NOT NULL, t INTEGER NOT NULL, who TEXT, role TEXT, kind TEXT NOT NULL, text TEXT, emoji TEXT, mood INTEGER, energy INTEGER, mile REAL, lat REAL, lon REAL, photo INTEGER, private INTEGER DEFAULT 0, mkey TEXT)`,
  `CREATE INDEX IF NOT EXISTS posts_trip_t ON posts (trip, t)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS posts_mkey ON posts (trip, mkey)`,
  `CREATE TABLE IF NOT EXISTS photos (id INTEGER PRIMARY KEY AUTOINCREMENT, trip TEXT NOT NULL, t INTEGER NOT NULL, full BLOB NOT NULL, thumb BLOB NOT NULL, bytes INTEGER NOT NULL)`,
];
// Photo limits keep the free D1 plan (5 GB) far away: at most 400 photos and 250 MB per trip, 900 KB each.
const PHOTO_MAX = 900_000, PHOTO_COUNT = 400, PHOTO_TOTAL = 250_000_000, CHEERS_PER_HOUR = 40;
const KINDS = new Set(['status', 'note', 'photo', 'mood', 'msg', 'milestone', 'cheer', 'expense']);
// Columns added after the first release; applied once per database, errors (already added) are ignored.
const ADD_COLS = ['amount REAL', 'qty REAL', 'cat TEXT'].map((c) => `ALTER TABLE posts ADD COLUMN ${c}`);
let ready = false;

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
function sameKey(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !b) return false;
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] || 0) ^ (y[i] || 0);
  return diff === 0;
}
function merge(base, patch) {
  const out = { ...base };
  for (const [k, v] of Object.entries(patch || {})) {
    if (v && typeof v === 'object' && !Array.isArray(v) && out[k] && typeof out[k] === 'object' && !Array.isArray(out[k])) out[k] = { ...out[k], ...v };
    else out[k] = v;
  }
  return out;
}
const num = (v) => (typeof v === 'number' && isFinite(v) ? v : null);
const str = (v, n) => (v == null ? null : String(v).slice(0, n));
function b64(s) { const bin = atob(String(s).replace(/^data:[^,]*,/, '')); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; }
const isJpeg = (u) => u.length > 3 && u[0] === 0xff && u[1] === 0xd8;
const POST_COLS = 'id, t, who, role, kind, text, emoji, mood, energy, mile, lat, lon, photo, private, amount, qty, cat';

export async function onRequest({ request, env, params }) {
  if (!env.DB) return json({ error: 'the D1 database binding "DB" is missing' }, 500);
  if (!env.TRIP_KEY) return json({ error: 'the TRIP_KEY secret is not set in Cloudflare' }, 500);
  const auth = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  const role = sameKey(auth, env.TRIP_KEY) ? 'team' : env.FAMILY_KEY && sameKey(auth, env.FAMILY_KEY) ? 'family' : null;
  if (!role) return json({ error: 'wrong passphrase' }, 401);

  if (!ready) {
    try { await env.DB.batch(SCHEMA.map((q) => env.DB.prepare(q))); for (const q of ADD_COLS) await env.DB.prepare(q).run().catch(() => {}); ready = true; }
    catch (e) { return json({ error: 'database setup failed: ' + (e && e.message || e) }, 500); }
  }

  const url = new URL(request.url);
  const route = (params.route || []).join('/');
  const trip = (url.searchParams.get('trip') || 'default').slice(0, 64);
  const since = Number(url.searchParams.get('since') || 0);
  const M = request.method;
  const body = M === 'POST' ? await request.json().catch(() => null) : null;
  const team = role === 'team';
  const getState = async () => { const r = await env.DB.prepare('SELECT json, at FROM state WHERE trip = ?').bind(trip).first(); return r ? { json: JSON.parse(r.json), at: r.at } : { json: {}, at: 0 }; };

  if (route === 'ping') return json({ ok: true, role });

  // ---- family + team
  if (route === 'photo' && M === 'GET') {
    const id = Number(url.searchParams.get('id')), thumb = url.searchParams.get('s') === 'thumb';
    // Family only gets photos attached to posts they can already see.
    const q = team
      ? `SELECT ${thumb ? 'thumb' : 'full'} AS b FROM photos WHERE trip = ? AND id = ?`
      : `SELECT ${thumb ? 'thumb' : 'full'} AS b FROM photos p WHERE p.trip = ? AND p.id = ? AND EXISTS (SELECT 1 FROM posts WHERE posts.trip = p.trip AND posts.photo = p.id AND posts.private = 0)`;
    const r = await env.DB.prepare(q).bind(trip, id).first();
    if (!r) return json({ error: 'not found' }, 404);
    const bytes = r.b instanceof ArrayBuffer ? r.b : ArrayBuffer.isView(r.b) ? r.b : new Uint8Array(r.b);
    return new Response(bytes, { headers: { 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=31536000, immutable' } });
  }
  if (route === 'cheer' && M === 'POST') {
    const text = str(body && body.text, 280), emoji = str(body && body.emoji, 16), who = str(body && body.who, 40) || 'Family';
    if (!text && !emoji) return json({ error: 'empty cheer' }, 400);
    const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM posts WHERE trip = ? AND kind = 'cheer' AND t > ?").bind(trip, Date.now() - 3600e3).first();
    if (n && n.n >= CHEERS_PER_HOUR) return json({ error: 'lots of cheers this hour already — try again a bit later' }, 429);
    const r = await env.DB.prepare('INSERT INTO posts (trip, t, who, role, kind, text, emoji, private) VALUES (?, ?, ?, ?, ?, ?, ?, 0) RETURNING id, t')
      .bind(trip, Date.now(), who, team ? 'copilot' : 'family', 'cheer', text, emoji).first();
    return json({ ok: true, id: r.id, t: r.t });
  }
  if (route === 'family' && M === 'GET') {
    const st = (await getState()).json, share = st.share || 'town', route_ = st.route;
    const mile = st.mile ? st.mile[route_] : null;
    const out = { route: route_, share, names: st.names || {}, pub: st.pub || {}, speed: st.speed, dayH: st.dayH, drv: !!st.drv, posAt: st.posAt || 0 };
    if (share === 'hidden') { out.mile = null; out.posAt = 0; }
    else if (share === 'delayed') {
      const r = await env.DB.prepare('SELECT t, mile FROM pos WHERE trip = ? AND t < ? AND mile IS NOT NULL ORDER BY t DESC LIMIT 1').bind(trip, Date.now() - 45 * 60e3).first();
      out.mile = r ? r.mile : null; out.posAt = r ? r.t : 0;
    } else out.mile = mile;
    if (share === 'exact') {
      out.gps = st.gps ? { t: st.gps.t, lat: st.gps.lat, lon: st.gps.lon, spd: st.gps.spd } : null;
      const { results } = await env.DB.prepare('SELECT t, lat, lon FROM pos WHERE trip = ? ORDER BY t LIMIT 5000').bind(trip).all();
      out.trail = results.map((r) => [r.t, r.lat, r.lon]);
    }
    const { results: posts } = await env.DB.prepare(`SELECT ${POST_COLS} FROM posts WHERE trip = ? AND private = 0 AND kind != 'msg' ORDER BY t DESC LIMIT 200`).bind(trip).all();
    out.posts = posts.map((p) => (share === 'exact' ? p : { ...p, lat: null, lon: null, mile: share === 'hidden' ? null : p.mile }));
    return json(out);
  }
  if (!team) return json({ error: 'the family passphrase can only view the trip' }, 403);

  // ---- team only
  if (route === 'familykey' && M === 'GET') return json({ key: env.FAMILY_KEY || null });
  if (route === 'state') {
    if (M === 'GET') {
      const s = await getState();
      if (!s.at) return json({ json: null, at: 0 });
      if (since && s.at <= since) return new Response(null, { status: 204 });
      return json(s);
    }
    if (M === 'POST') {
      if (!body || typeof body.patch !== 'object') return json({ error: 'expected {patch}' }, 400);
      const cur = await getState();
      const next = merge(cur.json, body.patch), text = JSON.stringify(next);
      if (text.length > 200000) return json({ error: 'state too large' }, 413);
      const at = Math.max(Date.now(), cur.at + 1);
      await env.DB.prepare('INSERT INTO state (trip, json, at) VALUES (?, ?, ?) ON CONFLICT(trip) DO UPDATE SET json = excluded.json, at = excluded.at').bind(trip, text, at).run();
      return json({ json: next, at });
    }
  }
  if (route === 'pos' && M === 'POST') {
    const list = (Array.isArray(body) ? body : [body]).slice(0, 500).filter((p) => p && num(p.lat) !== null && num(p.lon) !== null);
    if (!list.length) return json({ error: 'expected {lat, lon}' }, 400);
    const stmt = env.DB.prepare('INSERT INTO pos (trip, t, lat, lon, acc, spd, mile, src) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
    await env.DB.batch(list.map((p) => stmt.bind(trip, num(p.t) || Date.now(), p.lat, p.lon, num(p.acc), num(p.spd), num(p.mile), String(p.src || 'gps').slice(0, 12))));
    return json({ ok: true, n: list.length });
  }
  if (route === 'trail' && M === 'GET') {
    const { results } = await env.DB.prepare('SELECT t, lat, lon, mile FROM pos WHERE trip = ? AND t > ? ORDER BY t LIMIT 5000').bind(trip, since).all();
    return json(results.map((r) => [r.t, r.lat, r.lon, r.mile]));
  }
  if (route === 'posts' && M === 'GET') {
    const { results } = await env.DB.prepare(`SELECT ${POST_COLS} FROM posts WHERE trip = ? AND t > ? ORDER BY t DESC LIMIT 500`).bind(trip, since).all();
    return json(results);
  }
  if (route === 'posts' && M === 'POST') {
    if (!body || !KINDS.has(body.kind)) return json({ error: 'unknown post kind' }, 400);
    let photo = null;
    if (body.photo && body.photo.full && body.photo.thumb) {
      const full = b64(body.photo.full), thumb = b64(body.photo.thumb);
      if (!isJpeg(full) || !isJpeg(thumb)) return json({ error: 'photos must be JPEG' }, 400);
      if (full.length + thumb.length > PHOTO_MAX) return json({ error: 'photo is too large' }, 413);
      const u = await env.DB.prepare('SELECT COUNT(*) AS n, COALESCE(SUM(bytes), 0) AS b FROM photos WHERE trip = ?').bind(trip).first();
      if (u.n >= PHOTO_COUNT || u.b + full.length > PHOTO_TOTAL) return json({ error: 'photo limit reached for this trip' }, 507);
      const r = await env.DB.prepare('INSERT INTO photos (trip, t, full, thumb, bytes) VALUES (?, ?, ?, ?, ?) RETURNING id').bind(trip, Date.now(), full, thumb, full.length + thumb.length).first();
      photo = r.id;
    }
    const t = num(body.t) || Date.now();
    try {
      const r = await env.DB.prepare('INSERT INTO posts (trip, t, who, role, kind, text, emoji, mood, energy, mile, lat, lon, photo, private, mkey, amount, qty, cat) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id, t')
        .bind(trip, t, str(body.who, 40), str(body.role, 12), body.kind, str(body.text, 2000), str(body.emoji, 16), num(body.mood), num(body.energy), num(body.mile), num(body.lat), num(body.lon), photo, body.private || body.kind === 'msg' || body.kind === 'expense' ? 1 : 0, str(body.mkey, 80), num(body.amount), num(body.qty), str(body.cat, 12)).first();
      return json({ ok: true, id: r.id, t: r.t, photo });
    } catch (e) {
      if (String(e).includes('UNIQUE')) return json({ ok: true, dup: true });
      throw e;
    }
  }
  if (route === 'posts/delete' && M === 'POST') {
    const id = Number(body && body.id);
    const p = await env.DB.prepare('SELECT photo FROM posts WHERE trip = ? AND id = ?').bind(trip, id).first();
    if (!p) return json({ ok: true });
    await env.DB.batch([env.DB.prepare('DELETE FROM posts WHERE trip = ? AND id = ?').bind(trip, id), ...(p.photo ? [env.DB.prepare('DELETE FROM photos WHERE trip = ? AND id = ?').bind(trip, p.photo)] : [])]);
    return json({ ok: true });
  }
  return json({ error: 'not found' }, 404);
}
