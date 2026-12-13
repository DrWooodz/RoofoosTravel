"""Adds towns and summits along each alternate route to public/trips/<trip>.json (alt.towns, alt.spots),
so the app can plan stops when an alternate is taken. Miles are measured from the alternate's turn-off.

    python3 tools/alttowns.py sf-siouxfalls
"""
import json, sys
src = open('tools/data.py').read().replace("L=json.load(open('lines.json'))", "L={}").split("if __name__")[0]
g = {}; exec(src, g)
# towns that are only on alternates: name, state, lat, lon, size (3 city, 2 town, 1 limited)
EXTRA = [('Turlock','CA',37.4947,-120.8466,2),('Madera','CA',36.9613,-120.0607,2),('Delano','CA',35.7688,-119.2471,2),
  ('Logan','NM',35.3631,-103.4155,1),('Dalhart','TX',36.0595,-102.5132,2),('Stratford','TX',36.3364,-102.0721,1),('Guymon','OK',36.6828,-101.4816,2),
  ('Liberal','KS',37.0431,-100.9210,2),('Meade','KS',37.2853,-100.3404,1),('Bucklin','KS',37.5478,-99.6343,1),('Greensburg','KS',37.6028,-99.2926,1),
  ('Pratt','KS',37.6439,-98.7376,2),('Kingman','KS',37.6458,-98.1137,1),
  ('Newton','KS',38.0467,-97.3450,2),('McPherson','KS',38.3708,-97.6642,2),('Salina','KS',38.8403,-97.6114,3),('Minneapolis','KS',39.1219,-97.7067,1),
  ('Concordia','KS',39.5708,-97.6625,2),('Belleville','KS',39.8247,-97.6325,1),('Hebron','NE',40.1661,-97.5864,1),('Geneva','NE',40.5267,-97.5953,1),
  ('Columbus','NE',41.4297,-97.3684,2),('Madison','NE',41.8283,-97.4553,1),('Norfolk','NE',42.0283,-97.4170,3),('Yankton','SD',42.8711,-97.3973,2),('Freeman','SD',43.3525,-97.4381,1),
  ('Yuba City','CA',39.1404,-121.6169,2),('Marysville','CA',39.1457,-121.5914,2),('Oroville','CA',39.5138,-121.5564,2),('Quincy','CA',39.9368,-120.9472,1),('Portola','CA',39.8105,-120.4691,1),
  ('Fort Collins','CO',40.5853,-105.0844,3),('Fort Morgan','CO',40.2503,-103.7999,2),('Brush','CO',40.2589,-103.6238,1),('Sterling','CO',40.6255,-103.2077,2),('Julesburg','CO',40.9886,-102.2644,1),
  ('Central City','NE',41.1158,-98.0017,1),('Schuyler','NE',41.4472,-97.0598,1),('Fremont','NE',41.4333,-96.4981,2),('Blair','NE',41.5444,-96.1250,2)]
def tz(st, lon, name): return -7 if st == 'CO' or (st == 'NE' and lon < -101.3) else -6 if st in ('KS','OK','TX','NE','SD','IA') and not (st == 'TX' and False) else g['tz'](st, lon, name)
TRIP = sys.argv[1] if len(sys.argv) > 1 else 'sf-siouxfalls'
p = f'public/trips/{TRIP}.json'; t = json.load(open(p))
for a in t['alts']:
    line = a['line']; cum = [0]
    for u, v in zip(line, line[1:]): cum.append(cum[-1] + g['hav'](u, v))
    sc = a['mi'] / cum[-1]; cum = [c * sc for c in cum]
    seen, towns = set(), []
    for n, st, la, lo, sz in list(g['T']) + EXTRA:
        if n in seen: continue
        d, m = g['proj'](line, cum, (lo, la))
        if d < 12 and 3 < m < a['mi'] - 3: seen.add(n); towns.append([n, st, round(m, 1), la, lo, sz, tz(st, lo, n)])
    spots = []
    for n, la, lo, ft, kd in g['SP']:
        d, m = g['proj'](line, cum, (lo, la))
        if d < 8 and 1 < m < a['mi'] - 1: spots.append([n, round(m, 1), la, lo, ft, kd])
    a['towns'] = sorted(towns, key=lambda x: x[2]); a['spots'] = spots
    print(a['n'], [f"{x[0]}:{int(x[2])}" for x in a['towns']])
json.dump(t, open(p, 'w'), ensure_ascii=False, separators=(',', ':'))
