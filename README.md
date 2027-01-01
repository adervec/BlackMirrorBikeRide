# Black Mirror Bike Ride

A homebrew alternative to Zwift — an indoor cycling simulator that reads your real
power (and heart rate) over Bluetooth, runs a proper physics model, and rides you
through painted 3D worlds you build yourself, or real-world routes imported from
GPX files.

Built as a web app so it can read sensors with **zero drivers** and run anywhere
Chrome/Edge does. Wraps cleanly into Electron/Tauri later for a desktop build.

> **Disclaimer** — This is a personal hobby project. I am a software developer, not a
> doctor, coach, physiologist, or fitness professional. Nothing this app displays
> (power, heart rate, calorie estimates, fitness metrics) constitutes medical advice
> or a training prescription. Consult a qualified healthcare provider before starting
> or changing an exercise programme. Stop exercising if you feel unwell. Use at your
> own risk.

## Stack & why

| Requirement | Choice |
|---|---|
| Read a Schwinn 130 / any trainer + HR strap | **Web Bluetooth API** (Cycling Power `0x1818`, FTMS `0x1826`, Heart Rate `0x180D`, CSC `0x1816`) |
| Painted Belle Epoque look | **Three.js**, with brush strokes, flat light and ink lines drawn by shaders |
| Real routes | **GPX import** (native DOMParser) + optional Claude-authored scenery enrichment |
| Build tooling | **Vite**, vanilla ES modules (no framework — keeps the render loop tight) |

## Run it

```bash
npm install
npm run dev      # opens http://localhost:5173 in your browser
```

> Use **Chrome or Edge** for real sensors — Web Bluetooth isn't in Firefox/Safari.
> `localhost` counts as a secure context, so pairing works in dev with no HTTPS setup.

**No bike connected?** The ride starts as practice, with watts you set with the **▲ / ▼** keys.
Practice is never saved and never counts as a best time. Connect a bike at any moment and a real
ride starts from zero.

**Devices.** The Devices screen holds a bike or trainer, a power meter, a cadence sensor and a heart
rate strap or watch, all at once, and names what gives each number. A device that drops out is taken
back by itself. To have your devices found when the app opens, Chrome needs
`chrome://flags/#enable-web-bluetooth-new-permissions-backend` switched on; without it, each device
takes one tap.

**Ideal distance.** Every ride shows how far the same watts would go on a freshly waxed aero bike, on
a flat smooth road with no wind, with a likely range (`src/game/ideal.js`).

### Install it (PWA)

Live at **https://adervec.github.io/BlackMirrorBikeRide/** — installable from the
browser's *Install app* / *Add to Home Screen* prompt, then it runs in its own
window with no browser chrome. A service worker precaches the shell, so it opens
offline (rides, routes and history are local anyway). Icons are generated from a
single glyph by `node tools/make-icons.mjs` — no image files to hand-edit.

## Plans, levels and badges

`src/game/plan.js` makes a training plan (aim, weekdays, length, weeks), reads from the rides which days were done, and checks what the AI coach's `plan` channel may change. `src/game/progress.js` works out the level, a badge for each finished course and weeks in a row, all from the saved rides, so nothing extra is stored. Levels open ornaments for the bike (`TRIMS` in `src/profile/garage.js`), which have no weight and no drag. `src/game/guide.js` holds what the coach says about the landmarks. Tests: `scripts/plantest.mjs`, `scripts/progresstest.mjs`.

## Company on the road

Now and then an animal or a contraption keeps the rider company: 28 kinds, each with its own worlds and a real easy, cruising and top speed. `src/game/company.js` decides who comes, when, how fast and for how long (no screen, tested by `scripts/companytest.mjs`); `src/world/creatures.js` draws them from a few moving parts, feet and wheels in step with the ground. Meetings are kept with the ride as `met: [{ id, t, side }]`, so replays and pictures show them again. To add one, add a row to `COMPANY` and a figure of the same name to `MAKE`.

## Real cities, and free ride

New York, Paris, San Francisco, Amsterdam and Tokyo as they are: 130 to 320 km of real streets in each, real hills, and
12,000 to 27,000 buildings on their real footprint, at their real height where it is known (most heights in Tokyo are estimates). The walls and windows are made up. Set out from anywhere and choose a street at each
junction, by tapping, with **← / →**, or by voice; or be led to a landmark, or be surprised. Each city has set courses
as well, and a free ride can be saved as a course.

- `scripts/places.py` lists the real places, `scripts/fetch-place.py <place> <folder>` downloads their open data, and
  `scripts/make-city.py <place> <folder>` makes the city file, with what is particular to each city in `scripts/cities.py`
  (needs numpy, Pillow and shapely; New York's file is kept as it is, because saved rides refer to its streets); `scripts/make-city-course.mjs` lays
  courses through it. `src/routes/city.js` holds the streets and the choice of turns, `src/world/cityWorld.js` builds
  the 3D city around the rider in 256 m squares.
- `src/world/cityStyle.js` gives each city its walls, roofs and signs; `src/world/landmarks.js` draws the famous sights.
- Streets and buildings © OpenStreetMap contributors (ODbL). Heights: USGS, IGN, AHN and the Geospatial Information
  Authority of Japan; see `THIRD-PARTY-NOTICES.md`.

### Real islands: Mallorca and Lofoten

The north of Mallorca (76 km of road: Sa Calobra, Lluc, Pollença and Cap de Formentor; Palma is not in it) and the far
end of Lofoten (54 km: Å, Reine, Hamnøy, Ramberg and Nusfjord), with the real coast, mountains and houses. The heights
are surveyed, the walls and plants made up. Each has three set courses.

- `scripts/fetch-place.py <place> <folder>` downloads the open data and `scripts/make-wild.py <place> <folder>` makes the
  file, in Mirror Island's format. `src/world/isles.js` draws the far mountains, the houses and the northern lights, and
  `scripts/wildtest.mjs` rides both.

### Mirror Island

An invented island for free ride, in the same file format as a city: about 40 km of road with a seaside promenade, a glass
tunnel under a bay, a world's fair, a velodrome, a quarter where it is always evening, a clockwork works, and a 9 km
climb at 6% through a cave to an observatory at 619 m. Three doorways lead to small islands of their own. Everything
on it is made up. There are four set courses.

Three more doorways lead to worlds with a card of their own, another 48 km of road in the same file: The Four Seasons
(four islands joined by bridges), The Giant's House (the rider is toy-sized) and The Hollow Mountain (a spiral road up
the inside of a volcano). Each has one set course.

- `scripts/make-island.mjs` lays out the roads, the coast and the hills and writes `public/cities/mirror.json`. Each
  road says what it runs through and what it is built as (tunnel, cave, bridge or glass).
- `src/world/island.js` builds the landmarks and what moves there, and says how the light changes from place to
  place. `src/world/beyond.js` does the same for the three worlds. `scripts/islandtest.mjs` rides all of it.

**Voice commands** (`src/game/voice.js`) are off by default. Speech is recognised on the device; where a browser can
only do it by sending the sound to its maker, nothing listens unless the reader agrees.

## In-ride controls

- **▲ / ▼** — adjust simulated watts
- **C** cycles the camera; **0 to 9** pick one. **P** marks a moment for a picture. **?** lists every key.
- **← / →** turn left or right at the next junction in a free ride. **T** speaks a command.
- **Space** — pause/resume · **Esc** — exit to route list · **M** — mute
- **[ / ]** — workout intensity ±5% · **N** — skip the current workout block

## Workouts, trainer control, zones & export

- **Trainer control (FTMS).** On a smart trainer with a Fitness Machine control point the
  app takes control: the **road gradient** is sent as resistance (scaled by *Settings →
  Trainer difficulty*), and a **workout target** switches it to **ERG mode**. Read-only
  trainers (a Schwinn 130, a power meter) work exactly as before. Your speed in the world
  always uses the real gradient.
- **Structured workouts** (`src/game/workouts.js`, `fit.js`). Sorted by goal, from 20 to 90 minutes, plus
  FTP tests, your own from the builder, and Zwift **`.zwo`** files. A workout keeps its own length, is
  fitted so it ends at the finish, or puts its hard blocks on the climbs. Afterwards you see how well you
  held each block. Without a trainer the **simulator follows the target**.
- **Hold these watts** sets a target on any free ride. **Power and fitness** (`src/game/training.js`) shows
  your best watts for each length of time over 90 days, and fitness and tiredness as 42 and 7 day averages.
- **FTP tests & zones.** Finish a test and the summary offers to **set your FTP** (ramp: 75% of
  best minute; 20-min: 95% of the test average). Live power tiles take the colour of your
  **Coggan zone**; the summary shows **time in zone**.
- **Timed climbs.** Runs of ≥2% on a route are detected and categorised (Cat 4 → HC by
  length × gradient). Hitting one shows a banner and a live timer, with the **gap to your PB**
  on that climb when a ghost is riding.
- **TCX export.** Any ride downloads as a `.tcx` (power, HR, cadence, speed, altitude) from
  History or the ride summary — upload it to Strava, Intervals.icu, Garmin Connect…
- **Ride hygiene.** Screen wake-lock while riding, **auto-pause** when a real trainer goes
  quiet at a standstill (pedal to resume), battery chimes at 20/10/5%, and an **autosave** every
  few seconds — a crash or a killed tab still lands the ride in History on next launch.
- **Sound.** Fully synthesised (no audio files): tyre & wind hiss scale with speed, a chain hum
  follows cadence, the freewheel clicks when coasting, and short cues mark zone changes,
  workout blocks and climbs. *Settings, Sound* to adjust or turn off.
- **Coach** (`src/game/coach.js`): seven characters who speak with the device's own voices, or write
  when there is none for your language. *Settings, Coach* sets who, how much and how loud. A coach only
  adds words around the facts and never changes a number.
- **Main screen**: today and this week, with an optional weekly target (`src/game/summary.js`). The course
  bar under the map counts by distance, climbing or estimated effort (`src/game/effort.js`).
- **Weather & night.** Skyboxes can carry **rain, snow or thick fog**, and a **night** flag that
  puts a headlamp on the bike — see *Rainy Dusk*, *Snowfall*, *Pea-Souper*, *Night Ride*, or
  set them on a custom skybox.

## Races and pacers

- **Race computer riders:** 10 to 100 of them, with a mass start or as a time trial, over laps, a
  whole course or one climb. Their strength follows published Zwift figures by age and sex
  (`src/game/field.js`, dated in the file). They use the player's physics and never adapt to you.
- **Slipstream** exists in races only and can be turned off. Drafted laps are never best times.
- **Other riders on ordinary rides** (`src/game/traffic.js`): up to 50 computer riders around you, alone or
  in groups, both ways, from a cast of 200 made-up people with regulars in every world. Only those within
  about 450 m exist. In a free ride each group finds its own way through the same streets. The nearest are
  drawn like the player and dressed in a worker (`src/world/sewing.js`); the rest are one simple figure,
  drawn together (`src/world/peloton.js`). They never adapt to you, give no slipstream and are not recorded.
- **Pacers:** seven levels from 1.5 to 4.5 W/kg, or your own, holding their average within 2%.

## Pictures

- `src/world/photo.js` draws stills from the 3D world and scores them: rider in clear view, something
  behind, good light and colour, not like the last ones. After a ride the best four are offered. All of it
  happens on the device, and only the chosen thumbnail syncs.
- **Photo mode** in a replay: any angle, another sky, a border or poster frame, save or share.
- **Course pictures** for the route picker ship in `public/pictures/`. After changing a course or the
  graphics, run `node scripts/make-pictures.mjs http://localhost:4188/` with the dev server on that port,
  then look through them. CI fails when a course has no up-to-date picture.

## Preview, replay, history & ghosts

- **Preview** a route (button on the route list): scrub/fast-forward through it with **no
  avatar** — speed slider, ±200 m skip, and a scrub bar.
- Every ride is **recorded to history** (~1 Hz samples). The **History & PBs** screen lists
  past rides, flags the **personal best** per route+direction, and lets you **replay** any
  activity at an adjustable speed multiplier.
- Turn on the **player ghost** (Settings, Ghosts and replays, on by default): your all-time
  PB rides alongside you as a **ghost icon on the overhead map only**, with a live
  **time-behind / time-ahead** readout. Never a second rider in the 3D world.
- **AI coach (cowork).** History, AI coach: the shared house panel (`cowork.js`) keeps request files
  in the reader's own cloud, and the reader's AI runner answers them there (`src/cloud/cowork.js`,
  `src/cloud/brief.js`). Three channels: `coach` (advice from the last 40 rides), `ride-review` (a
  grade for each new ride, asked for after every ride) and `strava-notes` (a title and text for a
  Strava activity). Replies are checked, reviewed before they are applied, and can be undone. A
  precomputed `BRIEF.md` / `brief.json` goes along for a daily or weekly brief.
- **Garmin and Strava.** The runner's `shared-activities.json` is matched with the rides here by time
  (`src/game/matching.js`): several rides in one recording, one ride split over two, clocks a few
  minutes apart. Doubtful matches are asked about; nothing is counted twice.
- **Addresses and keys.** Every screen has an address (`src/ui/router.js`), back asks before it leaves
  a ride, and `?` lists the keys (`src/ui/keys.js`).

## Tests

```bash
node scripts/selftest.mjs    # physics, units, route geometry, activity/PB math
node scripts/fieldtest.mjs   # Computer riders and pacers: strength, races, held watts
node scripts/traffictest.mjs # Other riders on ordinary rides, in every world: no jumps, no popping up, no riding through you
node scripts/sessiontest.mjs # Session ride-recording / preview / replay / ghost (headless)
node scripts/trainingtest.mjs # .zwo parsing, ERG targets, FTP estimates, zones, climbs, TCX, FTMS encoding
node scripts/brieftest.mjs   # cowork brief digest (totals, trend, PBs, gaps, anomalies) + the files of each channel
node scripts/matchtest.mjs   # rides matched to Garmin and Strava activities
node scripts/yearstest.mjs   # five years of rides stay quick
node scripts/routertest.mjs  # addresses and the back button
node scripts/erasetest.mjs   # "Erase all data" removes only this app's keys (the origin is shared)
node scripts/i18ntest.mjs    # all 16 languages cover every English string, placeholders intact
node scripts/gpxtest.mjs     # GPX parsing / downsampling / gradient clamping / landmarks
node scripts/synctest.mjs    # two pretend devices sharing a cloud; moving old rides
node scripts/terraintest.mjs # the ground under every built-in course
node scripts/viewtest.mjs    # cameras, map marks, hill profile, climbs ridden alone
node scripts/texturetest.mjs # procedural surface textures + per-surface road draw groups
node scripts/pwatest.mjs     # manifest / icons / service worker installability contract
node scripts/biometest.mjs   # biome data + every artifact type has a working builder
node scripts/routestest.mjs  # bundled route library: valid, rideable, varied
node scripts/smoke.mjs       # renders every non-WebGL screen under jsdom
npm run build                # production build / import-resolution check
```

## Architecture

```
src/
  state.js                 persistent app state (localStorage)
  sensors/                 ble.js (Web Bluetooth), models.js (makers), sensorManager.js (four slots, reconnecting, launch search), simulator.js
  physics/                 engine.js (power→motion) · surfaces.js (Crr per material)
  profile/                 rider.js (biometrics→aero) · garage.js (bike build) · customize.js
  routes/                  virtualRoute.js · gpx.js · geo.js · biomes.js · skyboxes.js · bundled.js
  cloud/                   config.js (OAuth gate) · sync.js (Drive REST) · merge.js (pure merge)
  world/                   scene.js (road, light, loop) · sky.js · terrain.js · structures.js (bridges, tunnels, caves, waterfalls, doorways) · paint.js (the painted look: brush, ink, grade)
                           scenery.js (models) · artifacts.js (what stands where) · scatter.js (draws thousands of them cheaply)
                           body.js (the human figure, from public/body.bin) · human.js (clothes, grip, pedalling) · head.js (face, hair, hats)
                           avatar.js · textures.js · quality.js · cameras.js · minimap.js
  game/                    session.js (game loop) · hud.js · hudConfig.js (every stat) · screens.js (ride screens and looks) · metrics.js (averages, load, reserve) · units.js
  ui/                      router + one module per screen
```

### Physics model

Standard cycling force balance, integrated with inertia:

```
Fp = P·η / v         (propulsion, capped near standstill)
Fg = m·g·sinθ        (gravity / grade)
Fr = Crr·m·g·cosθ    (rolling resistance, per surface material)
Fa = ½·ρ·CdA·v²      (aero — ρ is a per-route constant; no wind/drafting)
a  = (Fp − Fg − Fr − Fa) / m_eff
```

- **Body dimensions matter**: frontal area is estimated from height & mass (Heil model),
  combined with the bike's frame Cd and riding position to get CdA.
- **Bike build matters**: frame/wheels/tyres/position resolve to mass, Crr, Cd, drivetrain loss.
- **Air resistance** is a constant per route, defaulting to a southern-Ontario average
  (ρ ≈ 1.25 kg/m³), exactly as the spec requests.

### Real routes (GPX)

A GPX file (Strava, Komoot, RideWithGPS, Garmin…) is reduced to the *same* segment
model virtual routes use, so physics/world/minimap render it unchanged:

- length & turns from the lat-lng track; gradient from the GPX `<ele>` data,
  downsampled to ~30 m segments, smoothed over ~150 m and clamped to ±25% so GPS
  noise never produces absurd walls (no elevation data → the route rides flat)
- surface & biome default to asphalt / neutral ground, overridable at import

### Rides and cloud sync

Rides live in IndexedDB (`src/rideStore.js`): one store for the list, one for the 1 Hz recordings,
so years of riding fit and a recording is read only when needed. Everything else is in localStorage
(`src/state.js`).

Sync is optional and goes through the house cloud door, `appFont.cloud` in
[font.js](https://adervec.github.io/font.js), into a private folder of the reader's own cloud:

- `bmbr-doc.json` holds riders, bikes, own routes, workouts, settings and the list of rides. It is
  merged record by record and the latest change wins; a deletion is a record too
  (`src/cloud/merge.js`, tested by `scripts/synctest.mjs`).
- `bmbr-ride-<id>.json` holds one recording and never changes.
- `bmbr-sync.json` is the file of older versions: read once, never written.
- Units, screen layout, theme and graphics stay on each device. Sync waits while a ride runs.

`sync-recipe.mjs` lets the hub's two-device test drive the app. A fork on another address needs its
own Google client ID: set `window.appGoogleClient` before font.js loads.

### Bundled routes & Claude enrichment (`gpx-route` skill)

For a proper *recreation* of the real world, hand the GPX to Claude (Claude Code or
Cowork) — the repo's `gpx-route` skill converts it with `scripts/gpx2route.mjs`, then
enriches the JSON: real-world **biomes per segment** (farmland, forest, urban,
lakeside, alpine…), named **landmarks** (town, peak, water, bridge, church) rendered
as signposts + props at the right distances, a title and a skybox. Enriched routes
live in `public/routes/` and are fetched & merged into every device on app load
(deleting one sticks — its id is remembered). Validate any route file with
`node scripts/gpx2route.mjs --check <file>`.

## Spec coverage

✅ BLE power (Cycling Power/FTMS) + optional heart rate · ✅ biometric profile affecting
performance · ✅ bike garage · ✅ avatar + bike customization · ✅ 3D painted world +
top-down map icon · ✅ virtual routes (material/incline/length segments) · ✅ skyboxes
(normal → existentially bizarre) · ✅ **58 biomes / 114 roadside artifact types**,
from Mojave/redwood/fjord/rice-terraces to the outright bizarre (Void, Flesh,
Clockwork, Static, Black Mirrors, Origami, Chessboard) ·
✅ matching simplified overhead map · ✅ real routes from GPX files (distance / turns /
gradients straight from the track, Claude-enriched biomes & landmarks) · ✅ full stats
HUD · ✅ show/hide/reorder stats · ✅ units (metric/imperial/per-measurement/per-reading +
deeply obscure: furlongs/fortnight, smoots, donkeypower…) · ✅ current surface display ·
✅ next-turn info · ✅ rear/left/right/chase/cockpit cameras · ✅ constant Ontario air
resistance, no wind/drafting · ✅ reverse any route · ✅ session end modes
(complete / teleport to start / turn around at terminus) · ✅ **route preview** (scrub/
fast-forward, no avatar) · ✅ **replay past activities** (adjustable fast-forward) ·
✅ **history + PBs per route/direction** · ✅ **player ghost** of the all-time PB with
time-behind, ghost icon on the overhead map only · ✅ **bundled routes** synced to every
device via the repo (`public/routes/`).

### Players, riders, garage & customization
- **Players vs riders are separate**: a *player* is the real human (weight/height → physics);
  *riders* are avatars (have many, each with its own look and visual body, optionally **snapped**
  to a player's proportions). Physics always uses the player; riders/clothing/decals never affect speed.
- **Painted worlds**, after French travel posters of the 1890s: `paint.js` gives every surface brush strokes
  and banded light, then draws ink outlines from the depth of the finished picture. Scenery is instanced and
  streams in ahead of the rider. The parts that can be set to low, medium or high (shadows, shade in corners, glow, brush and so on) and the four presets are in `src/world/quality.js`; `DETAIL` in
  `src/world/poly.js` sets how round curved shapes are.
- **Riders** are real human figures: `scripts/make-body.py` packs MakeHuman's CC0 mesh, shape targets and skeleton into
  `public/body.bin`; figure, build, height, age and face are mixed from those shapes, and the clothes are cut from the body.
- **Faces**: `src/profile/face.js` lists every slider, choice and colour of the face editor (`src/ui/faceEditor.js`) and holds the
  randomizer; most sliders are signed shapes in `public/body.bin`, the rest are drawn by `src/world/head.js`.
- **Ride screens**: any number of layouts, each with its stats, places, look and what else is shown; one can come up by
  itself in a race, a workout, on a climb, a descent or a free ride.
- **Vehicles**: bicycle / trike / quad / unicycle / tandem; a **parts shop** spanning real →
  Mad Max → sci-fi that snaps together with cheerful Ork logic. Wheels now roll correctly with
  visible tread + a marker knob.
- **Clothing** (helmets, hats, jerseys, gilets, gloves, shorts, socks, shoes) with one-click
  **outfits**; **decals** usable as vehicle sprays and/or tattoos (wholesome permanent defaults).
- **Garage 3D preview**: drag-to-rotate, in-game-animated view of the active rider on the active bike.
- **Menu themes**: Midnight, Arcade, CRT Terminal, Pastel, Vaporwave, Graphite, Wasteland.

### Routes & skyboxes
- **35 routes ship with the app** (~660 km), covering every biome and surface: warm-ups and
  recovery spins, sweet-spot rollers, VO2 sawtooths and hill repeats, an 80 km endurance
  haul, alpine hairpins, a volcano ascent and a fjord wall, a cobbled classic, a gravel
  grinder, a wooden velodrome, a desert time trial, and the strange ones — the Void Run,
  Flesh Corridor, Arcade Grid, Clockwork Circuit. They're generated from a spec table by
  `node tools/make-routes.mjs`; edit a spec and re-run rather than hand-editing 100 segments.
- The route list and ride history are **sortable-width data tables** — aligned distance,
  climb, PB and lap columns rather than stacked cards — and the route list **filters by
  name or terrain**. Wide tables scroll inside their own frame so a phone page never
  scrolls sideways.
- **An in-progress ride can't be lost by accident**: leaving via Escape or *Exit* asks
  first, closing or reloading the tab raises the browser's own warning, and if you leave
  anyway the ride is still written to History on the way out.
- **Import / export** routes as `.json`, **clone** routes, per-route **activity counts**, and
  **edit-locking** once a route has activities (clone to edit) — protects PBs/replays.
- The **upcoming end behaviour** (finish 🏁 / teleport ⊚ / U-turn ⟲) is marked on the overhead map.
- **Custom skyboxes**: create/edit (colours, sun, special FX), import/export, built-ins preserved.

---

## Legal & compliance

### License

MIT — see [LICENSE](LICENSE). Free to use, modify, and redistribute. No warranty of any kind.

### Dependencies

| Package | License |
|---|---|
| [three](https://github.com/mrdoob/three.js) | MIT |
| [vite](https://github.com/vitejs/vite) | MIT |
| [jsdom](https://github.com/jsdom/jsdom) | MIT *(dev / test only)* |

### Health & safety

This software is a hobbyist cycling simulator. The author is a software developer — not
a medical doctor, physiologist, personal trainer, or licensed coach. **Nothing the app
displays or calculates constitutes medical advice, a diagnosis, or a training
prescription.** Heart rate, power, and calorie figures are estimates based on simplified
models and may be inaccurate. Consult a qualified healthcare professional before starting,
modifying, or intensifying an exercise programme. Stop exercising immediately if you
experience pain, chest tightness, dizziness, or other symptoms and seek medical attention.

*Black Mirror Bike Ride is not affiliated with, endorsed by, or in any way connected to
Zwift, Google, or any other company mentioned in this readme.*
