// Cloudflare Pages Function: the shared trip state and position log, stored in D1.
// Bindings: DB (D1 database) and TRIP_KEY (secret passphrase shared by the people on the trip).
//
//   GET  /api/state?trip=ID[&since=MS]  -> {json, at}   (204 if nothing newer than `since`)
//   POST /api/state?trip=ID   {patch}   -> {json, at}   merges `patch` into the stored state
//   POST /api/pos?trip=ID     {t,lat,lon,acc,spd,mile,src} or [{...}, ...]
//   GET  /api/trail?trip=ID[&since=MS]  -> [[t,lat,lon,mile], ...]
//   GET  /api/ping                      -> {ok:true} when the passphrase is right

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS state (trip TEXT PRIMARY KEY, json TEXT NOT NULL, at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS pos (id INTEGER PRIMARY KEY AUTOINCREMENT, trip TEXT NOT NULL, t INTEGER NOT NULL, lat REAL NOT NULL, lon REAL NOT NULL, acc REAL, spd REAL, mile REAL, src TEXT)`,
  `CREATE INDEX IF NOT EXISTS pos_trip_t ON pos (trip, t)`,
];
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

// Two-level merge: top-level keys replace, except plain objects, whose keys are merged.
function merge(base, patch) {
  const out = { ...base };
  for (const [k, v] of Object.entries(patch || {})) {
    if (v && typeof v === 'object' && !Array.isArray(v) && out[k] && typeof out[k] === 'object' && !Array.isArray(out[k])) out[k] = { ...out[k], ...v };
    else out[k] = v;
  }
  return out;
}

const num = (v) => (typeof v === 'number' && isFinite(v) ? v : null);

export async function onRequest({ request, env, params }) {
  if (!env.DB) return json({ error: 'the D1 database binding "DB" is missing' }, 500);
  if (!env.TRIP_KEY) return json({ error: 'the TRIP_KEY secret is not set in Cloudflare' }, 500);
  const auth = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!sameKey(auth, env.TRIP_KEY)) return json({ error: 'wrong passphrase' }, 401);

  if (!ready) {
    try { await env.DB.batch(SCHEMA.map((q) => env.DB.prepare(q))); ready = true; }
    catch (e) { return json({ error: 'database setup failed: ' + (e && e.message || e) }, 500); }
  }

  const url = new URL(request.url);
  const route = (params.route || []).join('/');
  const trip = (url.searchParams.get('trip') || 'default').slice(0, 64);
  const since = Number(url.searchParams.get('since') || 0);

  if (route === 'ping') return json({ ok: true });

  if (route === 'state') {
    if (request.method === 'GET') {
      const row = await env.DB.prepare('SELECT json, at FROM state WHERE trip = ?').bind(trip).first();
      if (!row) return json({ json: null, at: 0 });
      if (since && row.at <= since) return new Response(null, { status: 204 });
      return json({ json: JSON.parse(row.json), at: row.at });
    }
    if (request.method === 'POST') {
      const body = await request.json().catch(() => null);
      if (!body || typeof body.patch !== 'object') return json({ error: 'expected {patch}' }, 400);
      const row = await env.DB.prepare('SELECT json, at FROM state WHERE trip = ?').bind(trip).first();
      const next = merge(row ? JSON.parse(row.json) : {}, body.patch);
      const text = JSON.stringify(next);
      if (text.length > 200000) return json({ error: 'state too large' }, 413);
      const at = Math.max(Date.now(), (row ? row.at : 0) + 1);
      await env.DB.prepare('INSERT INTO state (trip, json, at) VALUES (?, ?, ?) ON CONFLICT(trip) DO UPDATE SET json = excluded.json, at = excluded.at').bind(trip, text, at).run();
      return json({ json: next, at });
    }
  }

  if (route === 'pos' && request.method === 'POST') {
    const body = await request.json().catch(() => null);
    const list = (Array.isArray(body) ? body : [body]).slice(0, 500).filter((p) => p && num(p.lat) !== null && num(p.lon) !== null);
    if (!list.length) return json({ error: 'expected {lat, lon}' }, 400);
    const stmt = env.DB.prepare('INSERT INTO pos (trip, t, lat, lon, acc, spd, mile, src) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
    await env.DB.batch(list.map((p) => stmt.bind(trip, num(p.t) || Date.now(), p.lat, p.lon, num(p.acc), num(p.spd), num(p.mile), String(p.src || 'gps').slice(0, 12))));
    return json({ ok: true, n: list.length });
  }

  if (route === 'trail' && request.method === 'GET') {
    const { results } = await env.DB.prepare('SELECT t, lat, lon, mile FROM pos WHERE trip = ? AND t > ? ORDER BY t LIMIT 5000').bind(trip, since).all();
    return json(results.map((r) => [r.t, r.lat, r.lon, r.mile]));
  }

  return json({ error: 'not found' }, 404);
}
