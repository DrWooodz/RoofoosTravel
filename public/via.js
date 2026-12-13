// Builds the route actually being driven: a main route with chosen alternates spliced in.
// Shared by the app, the family page and the server, so miles mean the same thing everywhere.
// viaRoute(trip, 'south', [1]) -> { line, cum, towns, spots, hz, slow, name, short, via, base, alts }
(function (g) {
  'use strict';
  const cache = new Map();
  function hv(a, b) {
    const p = Math.PI / 180, h = Math.sin((b[1] - a[1]) * p / 2) ** 2 + Math.cos(a[1] * p) * Math.cos(b[1] * p) * Math.sin((b[0] - a[0]) * p / 2) ** 2;
    return 7917.6 * Math.asin(Math.sqrt(h));
  }
  function at(r, m) {
    const c = r.cum; let i = 1; while (i < c.length - 1 && c[i] < m) i++;
    const a = r.line[i - 1], b = r.line[i], t = c[i] - c[i - 1] ? Math.max(0, Math.min(1, (m - c[i - 1]) / (c[i] - c[i - 1]))) : 0;
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  }
  // Which alternates can be taken together: same main route, no overlap, in order.
  function validVia(trip, key, list) {
    const out = [];
    for (const i of [...new Set((list || []).map(Number))].filter((i) => trip.alts[i] && trip.alts[i].r === key).sort((x, y) => trip.alts[x].m0 - trip.alts[y].m0))
      if (!out.length || trip.alts[out[out.length - 1]].m1 <= trip.alts[i].m0 + 0.5) out.push(i);
    return out;
  }
  function viaRoute(trip, key, list) {
    const base = trip.routes[key]; if (!base) return null;
    const via = validVia(trip, key, list);
    if (!via.length) return Object.assign({ base: key, alts: [], slow: [] }, base);
    const ck = trip.id + ':' + key + ':' + via.join(','); if (cache.has(ck)) return cache.get(ck);
    const line = [], cum = [], towns = [], spots = [], hz = [], slow = [];
    const push = (p, m) => { if (line.length && Math.abs(m - cum[cum.length - 1]) < 1e-6 && hv(p, line[line.length - 1]) < 0.05) return; line.push([+p[0].toFixed(4), +p[1].toFixed(4)]); cum.push(+m.toFixed(2)); };
    let pos = 0, shift = 0;   // pos: main-route mile done so far; shift: new mile minus main mile
    const keepMain = (from, to, lastOpen) => {   // copy the main route between two main miles
      push(at(base, from), from + shift);
      for (let i = 0; i < base.line.length; i++) if (base.cum[i] > from && (lastOpen ? base.cum[i] <= to : base.cum[i] < to)) push(base.line[i], base.cum[i] + shift);
      push(at(base, to), to + shift);
      for (const t of base.towns) if (t[2] >= from - 0.5 && t[2] <= to + 0.5 && !towns.some((x) => x[0] === t[0])) towns.push([t[0], t[1], +(t[2] + shift).toFixed(1), ...t.slice(3)]);
      for (const s of base.spots) if (s[1] > from && s[1] <= to) spots.push([s[0], +(s[1] + shift).toFixed(1), ...s.slice(2)]);
      for (const h of base.hz) { const a = Math.max(h[0], from), b = Math.min(h[1], to); if (b - a > 0.5) hz.push([+(a + shift).toFixed(1), +(b + shift).toFixed(1), ...h.slice(2)]); }
    };
    for (const i of via) {
      const a = trip.alts[i];
      keepMain(pos, a.m0, false);
      // the alternate itself, scaled to its stated length
      const start = a.m0 + shift, raw = [0];
      for (let j = 1; j < a.line.length; j++) raw.push(raw[j - 1] + hv(a.line[j - 1], a.line[j]));
      const sc = raw[raw.length - 1] ? a.mi / raw[raw.length - 1] : 1;
      a.line.forEach((p, j) => push(p, start + raw[j] * sc));
      for (const t of a.towns || []) if (!towns.some((x) => x[0] === t[0])) towns.push([t[0], t[1], +(start + t[2]).toFixed(1), ...t.slice(3)]);
      for (const s of a.spots || []) spots.push([s[0], +(start + s[1]).toFixed(1), ...s.slice(2)]);
      hz.push([+start.toFixed(1), +(start + a.mi).toFixed(1), a.risk[0], a.risk[1], a.risk[2], a.note]);
      slow.push([start, start + a.mi, a.sf || 1]);
      shift += a.mi - (a.m1 - a.m0); pos = a.m1;
    }
    const end = base.cum[base.cum.length - 1];
    if (end - pos > 0.05) keepMain(pos, end, true);
    else for (const t of base.towns) if (t[2] >= pos - 1.5 && !towns.some((x) => x[0] === t[0])) towns.push([t[0], t[1], +(t[2] + shift).toFixed(1), ...t.slice(3)]);
    towns.sort((x, y) => x[2] - y[2]);
    // the last town is the destination: put it at the very end
    const total = cum[cum.length - 1]; if (towns.length) towns[towns.length - 1][2] = Math.min(towns[towns.length - 1][2], total);
    const names = via.map((i) => trip.alts[i].n);
    const r = { ...base, line, cum, towns, spots, hz, slow, base: key, alts: via, name: base.name, short: base.short, via: base.via, viaNames: names };
    cache.set(ck, r); return r;
  }
  g.viaRoute = viaRoute; g.validVia = validVia;
})(typeof self !== 'undefined' ? self : globalThis);
