# ORBIT WATCH technical plan

ORBIT WATCH is a mission-control web app that shows Earth and satellites in 3D. Satellite positions come from published orbital elements propagated with SGP4. The app does not invent positions, pass times, or city coordinates.

## 1. Requirements

1. Three.js Earth with rotate, zoom, and orbit controls.
2. ISS (NORAD 25544) position propagated continuously from a real TLE/OMM, labeled with the time that position belongs to.
3. Searchable satellite catalog and orbit lines for the selected satellite.
4. Search by name and by NORAD catalog number.
5. Selected-satellite altitude, speed, inclination, and period.
6. Timeline that can play forward and backward, scrub, change speed, and return to now.
7. Pass prediction over a user-specified place: latitude/longitude, a radius/region, or a city name.
8. City sky passes: the user types a city (including Chinese names such as 北京, 上海, 新加坡). The app resolves it to real coordinates and lists when the ISS or the selected satellite crosses the nearby sky: rise, culmination, set, duration, and max elevation, in the city's local time and in UTC.
9. Fullscreen and a dark sci-fi mission-control layout: satellite list on the left, live data on the right, timeline on the bottom.
10. If a feed fails, the UI says so and shows the source, fetch time, epoch, and whether elements are live, cached, or bundled. Bundled elements are used only as a labeled fallback.

## 2. Stack

| Piece | Choice |
| --- | --- |
| UI | Vite, TypeScript, HTML/CSS. No UI framework. |
| 3D | Three.js `0.187` (`WebGLRenderer`, `OrbitControls`, `CSS2DRenderer`) |
| Propagator | `satellite.js` `7.2.0` JavaScript SGP4/SDP4 via `json2satrec` and `propagate`. The optional WASM runtime is not used. |
| Tests | Vitest |
| Local development | Node.js 24+ with npm and a current Chrome or Edge on Windows |

`satellite.js` `json2satrec` accepts CelesTrak OMM JSON. It treats `EPOCH` as UTC (it appends `Z` when the timestamp has no zone). Propagation uses that element set; nothing in the app substitutes a hand-written orbit.

## 3. Data sources

### Orbital elements

Primary feed, fetched in the browser (CelesTrak sends `Access-Control-Allow-Origin: *`):

`https://celestrak.org/NORAD/elements/gp.php?GROUP=<group>&FORMAT=JSON`

Also used:

- `CATNR=25544` for the ISS if the stations group does not contain it
- `CATNR=<digits>` when a search is an exact catalog number that is not loaded
- `NAME=<text>` only when the user explicitly searches CelesTrak

Default groups loaded at startup:

`stations`, `visual`, `weather`, `amateur`, `science`, `gps-ops`, `galileo`, `beidou`, `glo-ops`, `noaa`, `goes`, `resource`

`stations` includes ISS (ZARYA) 25544. Larger groups (Starlink, active catalog, and similar) load only when requested, and the point cloud updates in batches.

OMM fields used for propagation and display: `OBJECT_NAME`, `OBJECT_ID`, `EPOCH`, `MEAN_MOTION`, `ECCENTRICITY`, `INCLINATION`, `RA_OF_ASC_NODE`, `ARG_OF_PERICENTER`, `MEAN_ANOMALY`, `NORAD_CAT_ID`, `BSTAR`, `MEAN_MOTION_DOT`, `MEAN_MOTION_DDOT`, `EPHEMERIS_TYPE`, `CLASSIFICATION_TYPE`, `ELEMENT_SET_NO`, `REV_AT_EPOCH`.

### Fallback order

1. Live CelesTrak response for that group.
2. If the live fetch fails, `localStorage` catalog from the last successful fetch in this browser, if its ISS epoch is at least as new as the bundled snapshot.
3. Otherwise `public/data/fallback-omm.json`, a CelesTrak snapshot saved by `scripts/prepare-data.mjs`, labeled **bundled** with its retrieval time and each satellite's epoch.

The UI never calls a bundled or cached position "live". A refresh button retries CelesTrak.

### Cities

[GeoNames](https://www.geonames.org/) publishes [`cities15000.zip`](https://download.geonames.org/export/dump/cities15000.zip) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The [export documentation](https://download.geonames.org/export/dump/readme.txt) defines the selection and source fields. [The preparation script](../scripts/prepare-data.mjs) uses `/tmp/orbit-data/cities15000.txt` when available and downloads the archive otherwise. It writes [`cities.json`](../public/data/cities.json) without applying another population threshold.

The `fields` array gives the order of the ten values in each city row.

- The script keeps the GeoNames ID, name, country code, population and time zone. Missing population and time zone default to zero and UTC, respectively. It stores an empty `ascii` string if the ASCII name is missing or identical to the name.
- It rounds WGS84 latitude and longitude to five decimal places. For `elev` in meters it uses the elevation field, then `dem`, then zero if neither is usable.
- It trims alternate names and removes duplicates, including matches to the name or ASCII name, ignoring case and collapsing runs of whitespace for comparison. It keeps the shortest names in each group, up to eight containing CJK characters and five matching the script's short ASCII name pattern. The bundled aliases include 北京, 上海 and 新加坡.

Lookup order when the user commits a city:

1. Exact alias match in the GeoNames index. If several exact matches are similarly populous, the UI lists them and waits for a choice. A single dominant match is selected and shown with its id, country, coordinates, and timezone.
2. If nothing matches locally, one OpenStreetMap Nominatim request: `https://nominatim.openstreetmap.org/search`. Results are labeled as OSM and still require a displayed coordinate pair from that response. Nominatim is not queried on every keystroke.
3. If both sources miss, the pass panel says the city could not be resolved and does not compute times.

Direct latitude/longitude entry is separate. Those numbers are the user's, not a guessed city. Timezone for raw coordinates is taken from the nearest GeoNames city within 400 km and labeled as such; otherwise times are UTC only.

### Earth imagery

Day and night textures are NASA Blue Marble / Earth at Night equirectangular images, stored under `public/textures/`. They are aligned to the Three.js sphere so longitude 0 is +X and latitude 90 is +Y.

## 4. Coordinate frames and the globe

The scene is Earth-fixed (ECEF). Continents do not spin under the markers; dragging with orbit controls rotates the view, and an optional auto-rotate spins the camera. Sidereal motion shows up as the moving terminator and as satellite motion when the clock runs.

`satellite.js` ECF axes: +X through longitude 0, +Y through longitude 90° E, +Z through the north pole.

Three.js sphere used here: +X longitude 0, +Y north, −Z longitude 90° E. Conversion:

```
sceneX = ecfX
sceneY = ecfZ
sceneZ = -ecfY
```

The same mapping is applied to geodetic latitude/longitude. Earth radius on screen is 1. Altitude scales the radius by `(6378.137 + heightKm) / 6378.137`.

Per simulation instant, for each updated satellite:

1. `propagate(satrec, date)` → TEME/ECI position (km) and velocity (km/s).
2. Reject the sample when the result is null, the position is not a vector, or `satrec.error` is a decay / range error.
3. `gstime(date)` then `eciToGeodetic` for latitude, longitude, and height.
4. Speed is the magnitude of the ECI velocity vector.
5. Inclination is the OMM value in degrees (an element, not a position guess).
6. Period is `1440 / MEAN_MOTION` minutes (`MEAN_MOTION` is revolutions per day).
7. Mean apogee and perigee altitudes are the Keplerian values from mean motion and eccentricity, labeled as mean-element estimates. The headline altitude is the propagated geodetic height.

The sun direction comes from `sunPos(jday)` (Vallado) rotated into ECF with `eciToEcf`, then into the scene. The globe shader mixes the day and night textures across that terminator.

The ISS marker is always drawn when its elements exist. Its label shows the simulation timestamp and the age of the TLE epoch. A "REAL-TIME" badge is shown only when the clock is the computer's current UTC and the elements are live. Simulated times and non-live elements are labeled explicitly.

Orbit graphics for the **selected** satellite only:

- A closed inertial ellipse: one revolution of ECI samples, all converted to ECF with the GMST of the current simulation time.
- A ground track: subsatellite points at each sample's own time, split at the antimeridian.
- A footprint ring: Earth-central angle `acos(R / (R + height))`.

## 5. Time control

The simulation clock defaults to `Date.now()` and starts paused, so the first picture is the current propagation.

- Play / pause. Speed is sim-seconds per real second: ±1, 10, 60, 300, 1200, 3600, 10000.
- At 1× and within two seconds of the wall clock, the sim clock locks to `Date.now()`.
- The bottom slider scrubs. Range starts at ±36 hours and extends if playback or the ±6 h / ±1 d steps need it.
- "Now" sets the clock back to the wall clock and pauses.

Pass search is anchored at the simulation clock and looks forward by the selected window (12, 24, 48, or 72 hours). The panel says which instant is the start, so a scrubbed clock is not presented as "now".

## 6. Pass prediction

Two modes share one observer:

### Nearby sky (default)

This is the city feature (附近天空). A pass is a continuous interval where elevation, from `ecfToLookAngles`, is at least the mask (default 10°, adjustable 0–40°).

For each pass, when the geometry supports it:

- Rise (acquisition of signal): refined by bisection to sub-second.
- Culmination: time of maximum elevation inside the interval.
- Set (loss of signal): refined the same way.
- Duration: set minus rise, only when both ends were actually found.
- Max elevation and the azimuth at culmination.

Samples are every 15 s for periods under 225 minutes, 30 s up to 800 minutes, and 60 s after that. A 25-minute look-back catches an ISS pass already in progress. If the satellite stays above the mask for the whole window, the result says that, with the time of maximum elevation, and does not invent a rise or set. If it is already up and then sets, the set time is shown and the rise is reported as unknown rather than filled in.

### Ground region

A pass is the interval when the subsatellite point is within the user's radius (haversine, Earth radius 6371.0088 km). The row lists entry, closest approach, exit, minimum range, and the maximum elevation during that interval. The globe draws that circle around the observer.

Predictions are skipped, with an explicit reason, when the city is unresolved, elements are missing, or SGP4 cannot propagate the satellite. The element banner (live / cached / bundled, fetch time, epoch, age, error) sits on the pass list itself. Stale elements (epoch older than 72 hours) still propagate, with a drift warning.

For bundled cities, the app converts `elev` from meters to kilometers for the observer height. Manual coordinates use the user's height.

## 7. Performance

Hundreds of satellites are drawn as one `THREE.Points` cloud, not as individual meshes.

- Orbit lines, footprint, and the HTML label exist only for the ISS label and the selected satellite.
- The animation frame always propagates the selected satellite and the ISS. Other visible satellites share a budget (about 60 per frame, more when the clock is fast). While paused, propagation stops after a full cycle until the clock changes.
- The satellite list is virtualized (fixed row height, only visible rows in the DOM).
- Pass search runs on a timer after a click, selection change, or scrub, not per frame. A 24-hour LEO window is a few thousand SGP4 evaluations.
- Large catalogs (Starlink, active) stay in the same batched updater. The status line tells the user updates are batched.
- Device pixel ratio is capped.

Decay errors drop that satellite from the point cloud and the side panel explains why.

## 8. Layout

```
header: ORBIT WATCH, data-status pill, language, fullscreen
left:   search, group toggles, virtual list, extra-group loader
center: WebGL Earth, ISS label, observer marker
right:  identity, propagated state, elements, city/pass panel
bottom: play, speed, step, scrubber, now, position time
```

Colors are near-black navy with cyan data, amber for the ISS and for non-live elements, and red when a computation is refused. English and Chinese strings live in `src/i18n.ts`. The city field accepts Chinese names regardless of UI language.

## 9. Project layout

```
docs/TECHNICAL_PLAN.md
public/data/cities.json
public/data/fallback-omm.json
public/textures/
scripts/prepare-data.mjs
server/serve.mjs
src/main.ts
src/style.css
src/i18n.ts
src/types.ts
src/orbit/geo.ts
src/orbit/propagate.ts
src/orbit/metrics.ts
src/orbit/passes.ts
src/orbit/sun.ts
src/data/cities.ts
src/data/celestrak.ts
src/data/catalog.ts
src/data/status.ts
src/scene/earth.ts
src/ui/format.ts
src/ui/app.ts
tests/*.test.ts
```

## 10. How it is run

Development (Vite, also proxies Nominatim so the server can send a User-Agent):

```
npm ci
npm run dev
```

Open `http://127.0.0.1:5173` in Chrome or Edge.

Production-style local server (builds, then serves `dist` and the Nominatim proxy):

```
npm start
```

Open `http://127.0.0.1:4173`.

Do not open `index.html` from the filesystem; module scripts and the network feeds will fail.

To run from source on Windows, install Node.js 24 or later and run the same commands in Command Prompt or PowerShell from the project directory. If Windows Firewall asks about Node, allow private network access. The app is only a local web page.

`npm test` runs the Vitest suite. `npm run prepare-data` refreshes the bundled GeoNames extract and the CelesTrak snapshot when those upstream files should be updated.

## 11. Tests

Unit and integration tests, no browser required:

- GeoNames resolution of 北京 (1816670), 上海 (1796236), 新加坡 (1880252), including published coordinates, and a clear miss for an unknown name.
- Scene mapping: equator/prime meridian and the north pole land on the expected axes; dateline splitting does not draw a chord across the globe.
- ISS fixture from the bundled snapshot: SGP4 position radius agrees with the semi-major axis implied by mean motion; geodetic altitude is in the LEO band; speed, inclination, and period match the elements; a second call at the same time matches; a different time does not.
- Synthetic elevation samples produce one pass with ordered rise, culmination, and set, and a window that never rises does not invent one.
- Real ISS elements over the Beijing record produce internally consistent sky passes in a fixed window near the epoch, and a ground-radius search returns consistent ranges.
- Element-status text distinguishes live, cached, and bundled, and a missing element set does not return pass times.
- Catalog search hits both a name and a NORAD number.
- Propagating the whole bundled catalog stays within a loose time budget.

Browser pass (after `npm run dev`): load the globe, confirm the ISS and the data pill, search, select a satellite and read altitude/speed/inclination/period, scrub and play the timeline, enter 北京 and read pass times, confirm the city marker, toggle fullscreen. Screenshots of that running UI are saved as artifacts.

## ## Version 2.0 — 太空监控中心

The 1.0 behavior stays. These additions use the same SGP4 positions and the same live / cached / bundled labels.

1. **Starlink.** `GROUP=starlink` from CelesTrak GP, loaded on request (about 11,000 elements). A separate point cloud is colored by inclination shell (about 43°, 53°, 70°, 97°). Positions advance a few hundred satellites per frame so the page stays interactive. They are omitted from the name list until the user searches. If the fetch fails, the status line says so and nothing is drawn.
2. **Distribution map.** An equirectangular plot of the positions already propagated for the loaded catalog, plus Starlink and ground stations when those layers are on. It is not a picture of every satellite in orbit, only the ones whose elements are loaded.
3. **Pass countdown.** The next rise, or the set time if a pass is already in progress, comes from the same pass search as 1.0. The clock is the simulation time. The element origin and epoch sit on the countdown. A window with no pass does not show a made-up time.
4. **History playback.** `Play history` moves the simulation clock back by 45–360 minutes and plays forward. The pink track is SGP4 samples from the start of that window to the playhead.
5. **Ground stations.** SatNOGS Network `https://network.satnogs.org/api/stations/?format=json`. The browser calls it through `/api/satnogs` because SatNOGS does not send `Access-Control-Allow-Origin`. If that fails, `public/data/stations.json` is a labeled snapshot. Stations without a finite latitude and longitude are dropped. The note shows live or bundled, the retrieval time, and any error.
6. **Library.** OMM fields come from the element set in memory. Launch date, owner, site code, decay date, and the other catalog fields come from CelesTrak SATCAT (`/satcat/records.php`). An empty SATCAT field is shown as unknown. Launch-site names come only from `https://celestrak.org/satcat/launchsites.php`, saved in `public/data/launch-sites.json`. A missing SATCAT response leaves the OMM fields and says the catalog request failed.

## As built

The running app follows this plan. Two details changed while fetching data: CelesTrak rejected the group name `noaa` (weather satellites stay in `weather`), and the page imports `satellite.js` through `src/orbit/sgp4.ts` so the optional WASM pthread build is not pulled into the browser bundle. Propagation is still the library’s JavaScript SGP4.

## 12. Implementation order

1. This plan.
2. Tooling, data preparation, bundled snapshot and city index.
3. Propagation, metrics, geodesy, pass engine, status text, and tests.
4. Earth scene and mission-control UI wired to those modules.
5. Run, browser check, fix, then README.
