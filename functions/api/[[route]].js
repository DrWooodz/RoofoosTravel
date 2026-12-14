import '../../public/via.js';
const viaRoute = globalThis.viaRoute, validVia = globalThis.validVia;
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
//   POST /api/posts/update {id, ...}     -> edits an expense (amount, qty, cat, text, t, mile) or a note's text
//   GET  /api/familykey                  -> {key} so the app can copy the family link
//   GET|POST /api/checkin?lat=..&lon=..  -> automatic check-in from an iPhone Shortcut. Takes the passphrase as
//                                           &key= (Shortcuts can't easily set headers). The server snaps the spot
//                                           to the route, updates the van, logs the trail and posts milestones.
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
  const url0 = new URL(request.url), qkey = (params.route || []).join('/') === 'checkin' ? url0.searchParams.get('key') : null;
  const auth = qkey || (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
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
  if (route === 'checkin' && team) return checkin({ env, request, url, trip, getState, body });
  if (route === 'places' && team && M === 'POST') return places(body);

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
    const out = { route: route_, via: st.via || {}, share, names: st.names || {}, pub: st.pub || {}, speed: st.speed, dayH: st.dayH, drv: !!st.drv, posAt: st.posAt || 0 };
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
    const { results } = await env.DB.prepare('SELECT t, lat, lon, mile, src FROM pos WHERE trip = ? AND t > ? ORDER BY t LIMIT 5000').bind(trip, since).all();
    return json(results.map((r) => [r.t, r.lat, r.lon, r.mile, r.src]));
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
  // Edit an expense (fix a typo, a missed log added later) or the text of a note. Team only.
  if (route === 'posts/update' && M === 'POST') {
    const id = Number(body && body.id);
    const p = await env.DB.prepare('SELECT kind FROM posts WHERE trip = ? AND id = ?').bind(trip, id).first();
    if (!p) return json({ error: 'not found' }, 404);
    if (p.kind === 'expense') {
      const amount = Number(body.amount), qty = body.qty == null || body.qty === '' ? null : Number(body.qty), t = Number(body.t), mile = body.mile == null ? null : Number(body.mile);
      if (!(amount > 0 && amount < 10000)) return json({ error: 'amount should be between 0 and 10,000' }, 400);
      if (qty != null && !(qty > 0 && qty < 100)) return json({ error: 'gallons should be between 0 and 100' }, 400);
      if (!['gas', 'food', 'lodging', 'other'].includes(body.cat)) return json({ error: 'unknown category' }, 400);
      if (!(t > Date.now() - 400 * 86400e3 && t < Date.now() + 86400e3)) return json({ error: 'date is out of range' }, 400);
      await env.DB.prepare('UPDATE posts SET amount = ?, qty = ?, cat = ?, text = ?, t = ?, mile = COALESCE(?, mile) WHERE trip = ? AND id = ?')
        .bind(Math.round(amount * 100) / 100, qty, body.cat, str(body.text, 200), Math.round(t), Number.isFinite(mile) ? mile : null, trip, id).run();
    } else if (p.kind === 'note') {
      await env.DB.prepare('UPDATE posts SET text = ? WHERE trip = ? AND id = ?').bind(str(body.text, 2000), trip, id).run();
    } else return json({ error: 'this kind of post cannot be edited' }, 400);
    return json({ ok: true });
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

// ---------- automatic check-ins (iPhone Shortcuts) ----------
const CHECKIN_MIN_GAP = 2 * 60e3;     // ignore repeats closer than this (a trigger firing twice, a tap-happy driver)
const NIGHT_GAP = 3 * 3600e3;         // when "Done for the night" and not moving, one check-in every 3 hours is plenty
const STN = { CA: 'California', NV: 'Nevada', UT: 'Utah', WY: 'Wyoming', NE: 'Nebraska', IA: 'Iowa', SD: 'South Dakota', AZ: 'Arizona', NM: 'New Mexico', TX: 'Texas', OK: 'Oklahoma', KS: 'Kansas', MO: 'Missouri' };
const tripCache = {};
function hav(lon1, lat1, lon2, lat2) {
  const p = Math.PI / 180, h = Math.sin((lat2 - lat1) * p / 2) ** 2 + Math.cos(lat1 * p) * Math.cos(lat2 * p) * Math.sin((lon2 - lon1) * p / 2) ** 2;
  return 7917.6 * Math.asin(Math.sqrt(h));
}
// Nearest point on a route line -> {mile, off (miles from the route)}. Same flat projection the app uses.
function snapTo(r, lon, lat) {
  const kx = Math.cos(40 * Math.PI / 180), px = (lon + 105) * kx, py = -lat;
  let best = { d: Infinity, mile: 0, q: null };
  for (let i = 1; i < r.line.length; i++) {
    const a = r.line[i - 1], b = r.line[i], ax = (a[0] + 105) * kx, ay = -a[1], bx = (b[0] + 105) * kx, by = -b[1];
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1e-12, t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2));
    const qx = ax + dx * t - px, qy = ay + dy * t - py, d = qx * qx + qy * qy;
    if (d < best.d) best = { d, mile: r.cum[i - 1] + (r.cum[i] - r.cum[i - 1]) * t, q: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t] };
  }
  return { mile: best.mile, off: hav(lon, lat, best.q[0], best.q[1]) };
}
const townBefore = (r, m) => { let b = r.towns[0]; for (const t of r.towns) if (t[2] <= m + 0.5) b = t; return b; };
const townNear = (r, m) => r.towns.reduce((b, t) => (Math.abs(t[2] - m) < Math.abs(b[2] - m) ? t : b));

async function checkin({ env, request, url, trip, getState, body }) {
  let lat = Number(url.searchParams.get('lat')), lon = Number(url.searchParams.get('lon'));
  if (body && isFinite(body.lat) && isFinite(body.lon)) { lat = Number(body.lat); lon = Number(body.lon); }
  const note = async (res) => { const c = await getState(); const nx = merge(c.json || {}, { autoTry: { t: Date.now(), res } }); await env.DB.prepare('INSERT INTO state (trip, json, at) VALUES (?, ?, ?) ON CONFLICT(trip) DO UPDATE SET json = excluded.json, at = excluded.at').bind(trip, JSON.stringify(nx), Math.max(Date.now(), c.at + 1)).run(); };
  if (!(isFinite(lat) && isFinite(lon)) || Math.abs(lat) > 90 || Math.abs(lon) > 180 || (lat === 0 && lon === 0)) { await note('no-location'); return json({ error: 'expected lat and lon' }, 400); }
  if (!tripCache[trip]) {
    if (!env.ASSETS) return json({ error: 'static assets binding is missing' }, 500);
    const r = await env.ASSETS.fetch(new Request(new URL(`/trips/${encodeURIComponent(trip)}.json`, request.url)));
    if (!r.ok) return json({ error: 'unknown trip' }, 404);
    tripCache[trip] = await r.json();
  }
  const T = tripCache[trip], cur = await getState(), st = cur.json || {}, now = Date.now();
  const last = st.gps && st.gps.t ? st.gps : null, lastT = Math.max(st.posAt || 0, last ? last.t : 0);
  const movedMi = last ? hav(lon, lat, last.lon, last.lat) : Infinity;
  if (now - lastT < CHECKIN_MIN_GAP) { await note('too-soon'); return json({ ok: true, skipped: 'too soon' }); }
  if (st.status && st.status.k === 'night' && movedMi < 0.5 && now - lastT < NIGHT_GAP) { await note('parked'); return json({ ok: true, skipped: 'parked for the night' }); }

  // Which route: the current one unless the spot is clearly on another.
  // Also notices when she's on an alternate road (or back on the main one) and follows it.
  const via0 = st.via || {}, cur0 = T.routes[st.route] ? st.route : T.default;
  let key = cur0, via = validVia(T, key, via0[key]), r = viaRoute(T, key, via), snap = snapTo(r, lon, lat);
  if (snap.off > 5) {
    for (const k in T.routes) {
      const cur = validVia(T, k, via0[k]), opts = [cur];
      T.alts.forEach((a, i) => { if (a.r !== k) return; const clash = (b) => b.m0 < a.m1 - 0.5 && a.m0 < b.m1 - 0.5; opts.push(cur.includes(i) ? cur.filter((j) => j !== i) : [...cur.filter((j) => !clash(T.alts[j])), i]); });
      for (const v of opts) { const r2 = viaRoute(T, k, v), s2 = snapTo(r2, lon, lat); if (s2.off < Math.min(8, snap.off / 2) && s2.off < snap.off - 0.05) { key = k; via = validVia(T, k, v); r = r2; snap = s2; } }
    }
  }
  const sameRoad = key === cur0 && via.join() === validVia(T, cur0, via0[cur0]).join();
  const end = r.cum[r.cum.length - 1], mile = Math.max(0, Math.min(end, Math.round(snap.mile * 10) / 10));
  const prev = st.mile && sameRoad ? Number(st.mile[key]) || 0 : null;
  const hours = last ? (now - last.t) / 3600e3 : 0, v = last && hours > 0.02 && hours < 3 ? movedMi / hours : null, spd = v != null && v < 100 ? v : null;   // ignore impossible speeds
  const driving = spd != null ? spd > 8 : !!st.drv;

  // Note where the day started (used for "driving left today"): local day at the van's time zone.
  const tz = townBefore(r, mile)[6], day = Math.floor((now + tz * 3600e3) / 86400e3);
  const dayStart = st.dayStart && st.dayStart.day === day ? st.dayStart : { day, mile: prev != null ? prev : mile };
  const patch = { autoTry: { t: now, res: 'ok' }, dayStart, route: key, via: { [key]: via }, mile: { [key]: mile }, posAt: now, drv: driving, gps: { t: now, lat, lon, acc: null, spd: spd == null ? null : Math.round(spd), live: false, src: 'auto' } };
  const next = merge(st, patch), at = Math.max(now, cur.at + 1);
  const stmts = [
    env.DB.prepare('INSERT INTO state (trip, json, at) VALUES (?, ?, ?) ON CONFLICT(trip) DO UPDATE SET json = excluded.json, at = excluded.at').bind(trip, JSON.stringify(next), at),
    env.DB.prepare('INSERT INTO pos (trip, t, lat, lon, acc, spd, mile, src) VALUES (?, ?, ?, ?, NULL, ?, ?, ?)').bind(trip, now, lat, lon, spd, mile, 'auto'),
  ];
  // Milestones, the same ones the app posts (the unique key stops duplicates).
  if (prev != null && mile > prev && mile - prev < 400) {
    const who = (st.names && st.names.driver) || 'Driver', add = (mkey, text) => stmts.push(env.DB.prepare("INSERT OR IGNORE INTO posts (trip, t, who, role, kind, text, mile, private, mkey) VALUES (?, ?, ?, 'driver', 'milestone', ?, ?, 0, ?)").bind(trip, now, who, text, mile, mkey));
    const s0 = townBefore(r, prev)[1], s1 = townBefore(r, mile)[1];
    if (s0 !== s1) add(`state:${key}:${s1}`, `Crossed into ${STN[s1] || s1}`);
    if (prev < end / 2 && mile >= end / 2) add(`half:${key}`, 'Halfway there');
    for (const sp of r.spots) if (sp[1] > prev && sp[1] <= mile && sp[4] >= 6000) add(`spot:${key}:${sp[0]}`, `Over ${sp[0]}, ${Math.round(sp[4]).toLocaleString('en-US')} ft`);
    if (prev < end - 3 && mile >= end - 3) add(`arrive:${key}`, `Made it to ${r.towns[r.towns.length - 1][0]}`);
  }
  await env.DB.batch(stmts);
  const t = townNear(r, mile);
  return json({ ok: true, mile, near: `${t[0]}, ${t[1]}`, offRouteMiles: Math.round(snap.off), driving });
}

// ---- nearby places: OpenStreetMap's Overpass API, asked from Cloudflare (shared cache, time limits, logged)
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
async function places(body) {
  const q = body && typeof body.q === 'string' ? body.q : '';
  if (!q || q.length > 6000 || !/^\[out:json\]/.test(q) || /out\s+(body|geom|meta|skel)/.test(q)) return json({ error: 'bad query' }, 400);
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(q)))].map((b) => b.toString(16).padStart(2, '0')).join('');
  const cache = typeof caches !== 'undefined' ? caches.default : null, ck = new Request('https://cache.roofoos/places/' + hash);
  if (cache) { const hit = await cache.match(ck); if (hit) return hit; }
  const tried = [], t0 = Date.now();
  for (const u of OVERPASS) {
    if (Date.now() - t0 > 22000) break;
    const host = new URL(u).host;
    try {
      const r = await fetch(u, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'content-type': 'application/x-www-form-urlencoded', 'user-agent': 'RoofoosTravel/1.0 (github.com/DrWooodz/RoofoosTravel)', accept: 'application/json' }, signal: AbortSignal.timeout(12000) });
      if (!r.ok) { tried.push(`${host} ${r.status}`); continue; }
      const j = await r.json().catch(() => null);
      if (!j) { tried.push(`${host} sent no JSON`); continue; }
      if (j.remark && /error|timed out|out of memory|rate/i.test(j.remark)) { tried.push(`${host}: ${String(j.remark).slice(0, 80)}`); continue; }
      const els = (j.elements || []).map((e) => ({ type: e.type, id: e.id, lat: e.lat, lon: e.lon, center: e.center, tags: e.tags }));
      const res = new Response(JSON.stringify({ elements: els, via: host }), { headers: { 'content-type': 'application/json', 'cache-control': `max-age=${els.length ? 7 * 86400 : 3600}` } });
      if (cache) await cache.put(ck, res.clone()).catch(() => {});
      return res;
    } catch (e) { tried.push(`${host} ${e && e.name === 'TimeoutError' ? 'timed out' : (e && e.message || e)}`.slice(0, 90)); }
  }
  console.log('places failed', tried.join('; '));
  return json({ error: tried.join('; ') || 'no answer' }, 502);
}
