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

## Screens

- **Home**: on the driver's phone, big *Update location* and *Live GPS* controls, town check-ins and what's
  ahead. On the co-pilot's phone, where the van is, how fresh that is, trip progress, tonight's stop, alerts,
  the next hazard and arrival. Each phone picks its role once (changeable in Settings).
- **Map**: full-screen route map with the van, trail, alternates, reach rings and places; layers in a sheet.
- **Plan**: *Today* (hours left today work themselves out from where the day started, with a per-day
  override), *Tomorrow* (from tonight's stop: try hours for tomorrow, where to stop, hazards, alerts,
  forecast) and *Whole trip* (today's leg, then hours a day → days and arrival, alternates).
- **Weather**: NWS alerts on the next 600 miles, forecasts where she'll stop, state road-condition links.
- **Nearby places**: category chips on the Map (gas, coffee, books, thrift, restrooms/rest areas) show places
  along the route from OpenStreetMap, local and independent first; chains appear only where there's no local
  option in that 25-mile stretch, marked "Chain". Settings › Nearby places: how far off the route (1–10 mi),
  how far ahead (tonight's stop, tomorrow's stop, 300 mi), and local only / prefer local / everything.
  Results are cached on the phone for a week.
- **Journal**: statuses, mood, notes, photos, milestones (state lines, summits, halfway), family cheers, and
  private messages between driver and co-pilot.
- **Expenses**: log one from *Expense* on the Drive screen, the Journal's +, or the skippable sheet after *Gas / food*
  and *Done for the night*. *Journal → Spending* (also *Trip log → Spending* on Home) shows the total, each category,
  gallons, $/gal, mpg and an estimate of gas to finish, plus every expense. Tap one to change or delete it; a missed one
  can be added with the date and time it happened. Expenses are private to driver and co-pilot.
- **Settings** (gear on Home): this phone (role, automatic check-ins, Home Screen, Live GPS), trip (route, speed,
  van position for the co-pilot), names, family page, nearby places, van notes, about. Map layers are on the map.

## Automatic check-ins (iPhone Shortcuts)

iOS doesn't let web apps track location in the background, so the driver's iPhone runs a one-step Shortcut,
*Roofoos check-in* (Get Current Location → Get Contents of URL), from personal automations: Google Maps or
Apple Maps opened or closed, charger connected or disconnected, van Bluetooth or CarPlay, and optional
timed backups. It calls `/api/checkin?trip=…&key=…&lat=…&lon=…`; the server snaps the spot to the route
(switching route if she's clearly on the other one), updates the van, logs the trail and posts milestones.
It ignores repeats under 2 minutes apart, and while the status is *Done for the night* it ignores parked
check-ins for 3 hours. Setup steps are in the app: Settings › Automatic check-ins.

## Family page

`/family/` is a read-only page for family: where the van is, progress and arrival, tonight's stop, weather on
the way, notes, photos and milestones, plus a **Send a cheer** box. It never shows the driver/co-pilot messages.
The driver picks how precise the location is in Settings: nearest **town**, **exact** with trail, **delayed**
about 45 minutes, or **hidden**. Family share one passphrase (`FAMILY_KEY`); there are no per-person accounts.

Photos are resized on the phone (about 1600 px) and stored in D1, capped at 400 photos and 250 MB per trip,
well inside the free plan's 5 GB.

## Setup on Cloudflare (one time)

This repo deploys as a **Cloudflare Worker** with static assets (`wrangler.jsonc`), so pushes to `main` redeploy
automatically through Workers Builds.

1. **Database.** *Storage & databases → D1 SQL database → Create*, named `roofoos`. Put its Database ID in
   `wrangler.jsonc` (already done for this repo). The app creates its own tables on first use.
2. **Worker.** *Workers & Pages → Create → Import a repository*, pick this repo, and keep the defaults
   (deploy command `npx wrangler deploy`). The D1 binding comes from `wrangler.jsonc`.
3. **Passphrase.** In the Worker: *Settings → Variables and Secrets → Add*: type **Secret**, name `TRIP_KEY`,
   value: a passphrase you choose. Everyone on the trip uses it to open the app. Secrets survive redeploys.
   Optionally add a second secret, `FAMILY_KEY`, to turn on the family page. Use **Runtime** variables, not the
   Build section.
4. Open the `*.workers.dev` address, enter the passphrase, then use Settings › **Copy team sign-in link** and send it to
   the driver. Opening it signs her in on her phone. For family, use **Share with family** on Home instead.

The API file also works as a Cloudflare Pages Function (`functions/api/[[route]].js`) if you'd rather use Pages:
set the output directory to `public` and add the `DB` binding and `TRIP_KEY` secret in the Pages project settings.

### On her iPhone

- Open the link in **Safari**, then *Share → Add to Home Screen*. It runs full screen like an app.
- The first time she taps **Update location**, allow location access. If she taps "Don't allow" by mistake:
  *Settings → Privacy & Security → Location Services → Safari Websites → While Using the App*.
- **Live GPS** keeps the screen on while the app is open, so it suits a mounted phone. iOS doesn't let web apps
  track in the background, so when the screen locks or she switches to Maps, updates pause until she comes back.
  Tapping **Update location** at fuel stops works well.

## Files

```
public/                static app (no build step)
  index.html app.css   driver / co-pilot app
  app.js               map, routing, plan, weather, GPS, sync, journal, expenses, UI
  version.js           APP_VERSION: bump on every release (also names the offline cache)
  sw.js                offline cache
  family/              read-only family page
  trips/               one JSON file per trip (+ index.json)
  data/                state outlines and the highway network for drive-time rings
functions/api/[[route]].js   the API (D1); also works as a Cloudflare Pages Function
src/worker.js          Worker entry: /api/* -> API, everything else -> public/
tools/                 scripts that built the SF -> Sioux Falls trip file
```

## Releasing

Change `APP_VERSION` in `public/version.js` with every change you push. Phones pick up the new version the next
time the app is opened (it reloads itself once). Settings › Version shows the running version; tapping it copies
details (version, role, sync time, queued items, GPS age, browser) for troubleshooting.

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
