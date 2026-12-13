#!/usr/bin/env python3
"""Download gas, coffee, books, thrift and restroom places along a trip's routes from OpenStreetMap
(Overpass API) and save them as public/data/places-<trip>.json, so the app never has to search live.

    python3 tools/places.py sf-siouxfalls            # everything, one computer (slow)
    python3 tools/places.py sf-siouxfalls 3/8        # download part 3 of 8 -> work/part-3.json
    python3 tools/places.py sf-siouxfalls merge      # combine work/part-*.json into the app's file

No dependencies. Overpass limits each computer's requests, so the GitHub Action runs the parts on separate
computers at once and merges them. The app falls back to a live search if the file is missing.
"""
import glob, json, math, os, re, sys, time, urllib.parse, urllib.request

TRIP = sys.argv[1] if len(sys.argv) > 1 else 'sf-siouxfalls'
CORRIDOR = 10.3            # miles each side of the route (the app's widest "detour" option is 10)
CELL = 0.25                # degrees; the route corridor is covered with cells this size
BATCH = 12                 # cells per request
MODE = sys.argv[2] if len(sys.argv) > 2 else 'all'
MAIN = 'https://overpass-api.de/api/interpreter'
BACKUP = 'https://maps.mail.ru/osm/tools/overpass/api/interpreter'
FILTERS = ['["amenity"~"^(fuel|cafe|toilets)$"]', '["shop"~"^(books|second_hand|charity)$"]', '["highway"~"^(rest_area|services)$"]']
KEEP = ['name', 'brand', 'brand:wikidata', 'operator', 'opening_hours', 'website', 'contact:website', 'phone',
        'contact:phone', 'addr:city', 'highway', 'amenity', 'shop', 'access']


def cat_of(t):
    a, s, h = t.get('amenity'), t.get('shop'), t.get('highway')
    if a == 'fuel': return 'gas'
    if a == 'cafe': return 'coffee'
    if s == 'books': return 'books'
    if s in ('second_hand', 'charity'): return 'thrift'
    if a == 'toilets' or h in ('rest_area', 'services'): return 'rest'
    return None


def miles(lon1, lat1, lon2, lat2):
    p = math.pi / 180
    a = math.sin((lat2 - lat1) * p / 2) ** 2 + math.cos(lat1 * p) * math.cos(lat2 * p) * math.sin((lon2 - lon1) * p / 2) ** 2
    return 7917.6 * math.asin(math.sqrt(a))


def densify(line, step=0.5):
    out = [tuple(line[0])]
    for (x1, y1), (x2, y2) in zip(line, line[1:]):
        n = max(1, int(miles(x1, y1, x2, y2) / step))
        out += [(x1 + (x2 - x1) * i / n, y1 + (y2 - y1) * i / n) for i in range(1, n + 1)]
    return out


def slot_wait():
    """overpass-api.de says how long until this computer may ask again; wait that long."""
    try:
        txt = urllib.request.urlopen('https://overpass-api.de/api/status', timeout=20).read().decode()
        if 'available now' in txt: return
        secs = [int(x) for x in re.findall(r'in (\d+) seconds', txt)]
        if secs: time.sleep(min(min(secs), 300) + 2)
    except Exception:
        time.sleep(5)


def ask(q):
    body = urllib.parse.urlencode({'data': q}).encode()
    for attempt in range(16):
        u = BACKUP if attempt % 4 == 3 else MAIN
        if u == MAIN: slot_wait()
        try:
            req = urllib.request.Request(u, data=body, headers={'User-Agent': 'RoofoosTravel/1.0 (github.com/DrWooodz/RoofoosTravel)'})
            with urllib.request.urlopen(req, timeout=200) as r:
                j = json.load(r)
            if j.get('remark') and any(w in j['remark'].lower() for w in ('error', 'timed out', 'out of memory')):
                raise RuntimeError(j['remark'][:120])
            return j.get('elements', [])
        except Exception as e:
            wait = min(15 * (attempt + 1), 120)
            print(f'  {urllib.parse.urlparse(u).netloc}: {str(e)[:120]} - waiting {wait}s', flush=True)
            time.sleep(wait)
    raise SystemExit('Overpass kept failing; re-run the failed part later.')


def main():
    trip = json.load(open(f'public/trips/{TRIP}.json'))
    lines = {k: densify(r['line']) for k, r in trip['routes'].items()}
    for i, a in enumerate(trip.get('alts', [])): lines[f'alt{i}'] = densify(a['line'])   # alternates can be taken too
    # cells covering every route's corridor, in route order so each request is one compact stretch
    cells, seen = [], set()
    pad_lat = CORRIDOR / 69 + 0.01
    for pts in lines.values():
        for lon, lat in pts[::4]:
            pad_lon = pad_lat / math.cos(lat * math.pi / 180)
            for la in (lat - pad_lat, lat, lat + pad_lat):
                for lo in (lon - pad_lon, lon, lon + pad_lon):
                    c = (math.floor(la / CELL), math.floor(lo / CELL))
                    if c not in seen: seen.add(c); cells.append(c)
    batches = [cells[i:i + BATCH] for i in range(0, len(cells), BATCH)]
    if MODE != 'merge':
        if '/' in MODE:
            k, n = map(int, MODE.split('/'))
            size = math.ceil(len(batches) / n)
            mine = batches[(k - 1) * size:k * size]
        else:
            k, mine = 0, batches
        print(f'{len(cells)} cells in {len(batches)} requests; this part does {len(mine)}', flush=True)
        os.makedirs('work', exist_ok=True)
        found = download(mine)
        with open(f'work/part-{k}.json', 'w') as f: json.dump(found, f)
        if MODE != 'all': return
    found = {}
    for fn in glob.glob('work/part-*.json'):
        found.update(json.load(open(fn)))
    print(f'{len(found)} places from {len(glob.glob("work/part-*.json"))} parts', flush=True)
    write(lines, found)


def download(batches):
    found = {}
    for i, part in enumerate(batches):
        stm = ''.join(f'nwr{f}({a * CELL},{o * CELL},{(a + 1) * CELL},{(o + 1) * CELL});' for a, o in part for f in FILTERS)
        els = ask(f'[out:json][timeout:180];({stm});out tags center;')
        for e in els:
            lat, lon = e.get('lat', (e.get('center') or {}).get('lat')), e.get('lon', (e.get('center') or {}).get('lon'))
            t = e.get('tags') or {}
            if lat is None or not cat_of(t): continue
            found[e['type'][0] + str(e['id'])] = [round(lat, 5), round(lon, 5), {k: str(t[k])[:120] for k in KEEP if k in t}]
        print(f'  {i + 1}/{len(batches)}: {len(els)} places, {len(found)} total', flush=True)
    return found


def write(lines, found):
    # keep only what's within the corridor of some route (grid lookup of route points)
    grid = {}
    for pts in lines.values():
        for lon, lat in pts: grid.setdefault((round(lat * 4), round(lon * 4)), []).append((lon, lat))
    out = {c: [] for c in ('gas', 'coffee', 'books', 'thrift', 'rest')}
    for pid, (lat, lon, tg) in found.items():
        ga, go = round(lat * 4), round(lon * 4)
        near = min((miles(lon, lat, x, y) for da in (-1, 0, 1) for do in (-1, 0, 1) for x, y in grid.get((ga + da, go + do), [])), default=99)
        if near <= CORRIDOR: out[cat_of(tg)].append([pid, lat, lon, tg])
    for v in out.values(): v.sort(key=lambda p: p[0])
    res = {'trip': TRIP, 'made': time.strftime('%Y-%m-%d'), 'corridor': CORRIDOR, 'alts': True, 'cats': out}
    with open(f'public/data/places-{TRIP}.json', 'w') as f: json.dump(res, f, separators=(',', ':'), ensure_ascii=False)
    print({k: len(v) for k, v in out.items()})


if __name__ == '__main__':
    main()
