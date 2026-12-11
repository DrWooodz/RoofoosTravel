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

Plain HTML, CSS and JavaScript with no build step, hosted on Cloudflare Pages. A small Pages Function stores the
shared state in Cloudflare D1. Everything fits in Cloudflare's free plan.

## Setup on Cloudflare (one time, about 10 minutes)

1. **Create the database.** In the Cloudflare dashboard go to *Storage & Databases → D1 SQL Database → Create*.
   Name it `roofoos`. The app creates its own tables on first use, so there's nothing to run.
2. **Create the Pages project.** *Workers & Pages → Create → Pages → Connect to Git*, pick this repo.
   - Framework preset: **None**
   - Build command: *(leave empty)*
   - Build output directory: **`public`**
3. **Add the bindings.** In the new project: *Settings → Bindings → Add*.
   - **D1 database**: variable name `DB`, database `roofoos`.
   - Then *Settings → Variables and Secrets → Add*: type **Secret**, name `TRIP_KEY`, value: a passphrase you
     choose (a few random words is good). Everyone on the trip uses this to open it.
4. **Redeploy** (*Deployments → … → Retry deployment*) so the bindings take effect.
5. Open `https://<project>.pages.dev`, enter the passphrase, then use **Copy sign-in link** at the bottom of the
   page and send that link to the driver. Opening it signs her in on her phone.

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
wrangler pages dev public --d1 DB=local-roofoos --binding TRIP_KEY=dev-pass
```

Then open http://localhost:8788 and use `dev-pass`.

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
