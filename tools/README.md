# Building a trip file

The app reads one JSON file per trip from `public/trips/` and lists them in `public/trips/index.json`.
Open a trip with `?trip=<id>` (the default is the one named in `index.json`).

These scripts are how `sf-siouxfalls.json` was made. They're plain Python 3 with no dependencies, and they
expect the Natural Earth 10m roads file in `work/`:

```
mkdir -p work && curl -L -o work/ne_10m_roads.geojson \
  https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_roads.geojson
python3 tools/route.py   # finds each route along named highways between waypoints  -> lines.json
python3 tools/data.py    # places towns, summits and hazard notes along each route   -> routes.json
python3 tools/alts.py    # builds alternate routes and where they rejoin             -> alts.json
```

For a new trip, edit the waypoint and allowed-highway lists in `route.py`, the town/summit/hazard lists in
`data.py` and the alternates in `alts.py`, then assemble `public/trips/<id>.json` with this shape:

```
{ "id", "title", "vehicle", "tagline", "default": "<route key>",
  "routes": { "<key>": { "name", "short", "via", "line": [[lon,lat]...], "cum": [miles...],
                         "towns": [[name, state, mile, lat, lon, size 1-3, utcOffset]...],
                         "spots": [[name, mile, lat, lon, elevationFt, "g"|"w"]...],
                         "hz":    [[fromMile, toMile, grade 0-2, wind 0-2, snow 0-2, note]...] } },
  "alts":  [ { "r": routeKey, "n", "note", "risk": [g,w,s], "m0", "m1", "mi", "main", "sf", "line" } ],
  "poi":   [ [name, lat, lon, description] ],
  "tips":  [ [bold lead, text] ] }
```

Natural Earth lines run a few percent long; the SF trip scales each route's miles to the real road distance.

## Nearby places

`python3 tools/places.py <trip id>` downloads gas, coffee, books, thrift and restroom places within 10 miles of every
route from OpenStreetMap and writes `public/data/places-<trip id>.json` (10-30 minutes; it pauses between requests).
When that file exists the app uses it and never searches live; without it the app searches OpenStreetMap as you go.
