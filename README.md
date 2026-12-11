# Roofoos Travel

A shared road-trip companion for a driver and a remote co-pilot. One person drives; the other plans from home. Both
see the same live trip.

- **Where she is:** an Update location button, or Live GPS that sends her position every couple of minutes while
  the app is open, with a trail of where she's been. Town buttons and pasted coordinates work too.
- **Where to stop today:** enter the hours of driving left and get the town with lodging nearest that point, plus
  alternatives such as stopping before a steep or windy pass. Each comes with the forecast for her arrival time.
- **Weather alerts ahead:** active National Weather Service alerts (winter storm, high wind, blizzard…) along the
  next 600 miles of route, with where they start and when they end.
- **Rest of the trip:** how many days it takes at 4–12 hours of driving a day, where each night lands, and that
  day's forecast.
- **Map:** route, steep and windy stretches, alternate highways, drive-time reach rings, places worth a detour.
- **Works with no signal:** the app and map load from the phone, and check-ins queue until it's back online.

Plain HTML, CSS and JavaScript with no build step, hosted on Cloudflare Workers with static assets. A small
API stores the shared state in Cloudflare D1. Everything fits in Cloudflare's free plan.

## Setup on Cloudflare (one time)

This repo deploys as a **Cloudflare Worker** with static assets (`wrangler.jsonc`), so pushes to `main` redeploy
automatically through Workers Builds.

1. **Database.** *Storage & databases → D1 SQL database → Create*, named `roofoos`. Put its Database ID in
   `wrangler.jsonc` (already done for this repo). The app creates its own tables on first use.
2. **Worker.** *Workers & Pages → Create → Import a repository*, pick this repo, and keep the defaults
   (deploy command `npx wrangler deploy`). The D1 binding comes from `wrangler.jsonc`.
3. **Passphrase.** In the Worker: *Settings → Variables and Secrets → Add*: type **Secret**, name `TRIP_KEY`,
   value: a passphrase you choose. Everyone on the trip uses it to open the app. Secrets survive redeploys.
4. Open the `*.workers.dev` address, enter the passphrase, then use **Copy sign-in link** at the bottom of the
   page and send that link to the driver. Opening it signs her in on her phone.

The API file also works as a Cloudflare Pages Function (`functions/api/[[route]].js`) if you'd rather use Pages:
set the output directory to `public` and add the `DB` binding and `TRIP_KEY` secret in the Pages project settings.

### On her iPhone

- Open the link in **Safari**, then *Share → Add to Home Screen*. It runs full screen like an app.
- The first time she taps **Update location**, allow location access. If she taps "Don't allow" by mistake:
  *Settings → Privacy & Security → Location Services → Safari Websites → While Using the App*.
- **Live GPS** keeps the screen on while the app is open, so it suits a mounted phone. iOS doesn't let web apps
  track in the background, so when the screen locks or she switches to Maps, updates pause until she comes back.
  Tapping **Update location** at fuel stops works well.

## Running it locally

```
npm i -g wrangler
wrangler dev --var TRIP_KEY:dev-pass
```

Then open http://localhost:8787 and use `dev-pass`. A local copy of the database is created automatically.

## API

All routes need `Authorization: Bearer <TRIP_KEY>` and take `?trip=<id>`.

| Route | |
|---|---|
| `GET /api/state[&since=ms]` | Shared state `{json, at}`; 204 if nothing changed since `since` |
| `POST /api/state` `{patch}` | Merges `patch` into the state (objects merge one level deep) |
| `POST /api/pos` | Logs one position `{t, lat, lon, acc, spd, mile, src}` or a list of them |
| `GET /api/trail[&since=ms]` | Position history `[[t, lat, lon, mile], …]` |
| `GET /api/ping` | Checks the passphrase |

## Adding another trip

Each trip is one JSON file in `public/trips/`, listed in `public/trips/index.json`; open it with `?trip=<id>`.
See [tools/README.md](tools/README.md) for how the SF → Sioux Falls file was built and the file format.
Add any new trip file to the list in `public/sw.js` so it's available offline.

## Data and credits

- Weather and alerts: [National Weather Service API](https://www.weather.gov/documentation/services-web-api).
- Roads, state outlines and towns: [Natural Earth](https://www.naturalearthdata.com/) and
  [us-atlas](https://github.com/topojson/us-atlas) (public domain).
- Distances, grades and town positions are approximate. Follow posted closures and chain controls.

MIT licensed.
