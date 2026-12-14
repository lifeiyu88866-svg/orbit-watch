# ORBIT WATCH 3.0 test report

This report is chronological. The first pass below (50 tests, density over 256 positions, historical URLs returning 404) was superseded by “Follow-up: real legacy archives” and then by “Follow-up 2: ECI separation and nearest-40 screening” at the end. Current state (4.0): 18 files, 70 tests, ISS historical separation 3553.1 km (ECI), screening, density, observation plan and pass forecast in a worker, pass visibility estimate, history evolution chart, all 196 legacy archives verified, offline cache, URL state sharing, Chinese localization, text export, browser check 15/15. See “Follow-up 12: 4.0 visibility and evolution chart” at the end.

Browser check on 2026-12-13: Google Chrome 157 headless, 1440×900, SwiftShader. The page was the Vite dev server at http://127.0.0.1:5173. No page errors were logged.

## Automated tests

`npx vitest run`: 15 files, 50 tests, all passed. That includes the 37 tests from 2.1. The 13 new tests are in `tests/screening.test.ts`, `tests/groundtrack.test.ts`, `tests/density.test.ts`, `tests/compare.test.ts`, `tests/plan.test.ts`, `tests/history-compare.test.ts`, and `tests/console.test.ts`.

`npm run build` (`tsc --noEmit` and `vite build`) completed for this source.

## What was verified in the browser

- Approach screening of the ISS against 40 of 668 non-Starlink objects, threshold 50 km, window 180 min. The panel included the “not a precise collision warning” line, the no-covariance line, the threshold, the window, the sample step, and the element epochs. ISS (NAUKA) was listed at 0.00 km because that object is published with the same elements as the ISS.
- Density view titled `256 positions · 203 cells` at the simulation time. The map was drawn from positions the app had already propagated, not from a filled-in picture.
- Orbit comparison of 2026-195A (100465) and the ISS: inclination 97.56° versus 51.63°, period 95.41 min versus 92.91 min, altitude 541.4 km versus 418.8 km, with the differences shown. A second ground track was drawn for the pinned satellite.
- Observation plan for Beijing, sky mode, 24 h, 10° minimum elevation. The ISS rise was 2026-12-13 11:32:43 GMT+8, max elevation 20.8°, duration 5m 14s, live epoch 2026-12-12 13:11:02 UTC. The assumptions text says weather and sunlight are not included.
- Historical elements for NORAD 25544. Both public URLs returned HTTP 404. The panel said the altitude change of −1.69 km is the same live element set at its epoch and at the clock, not two published sets.
- Console: unchecking the library stored `library: false`. After reload the library section stayed hidden and the metrics were still on the page.
- Focus on the ISS showed the surface track under the satellite at the simulation clock.

## Follow-up: real legacy archives

`npx vitest run` after this change: 16 files, 54 tests, all passed. The four new tests are in `tests/legacy-archive.test.ts`. They parse `public/data/legacy/zarya.txt`, check 10,214 sets, NORAD 25544, epochs 1998-11-20 and 2004-12-31, compare the first and last sets with SGP4, and check that an unknown catalog number produces no invented history. The bundled-ISS fallback is covered by a test that makes the live request return HTTP 502.

`npm run build` completed again.

In Chrome, Load historical elements on the ISS returned the live zip `https://celestrak.org/NORAD/archives/legacy/zarya.zip`. The panel showed status live, 10,214 sets, epochs 1998-11-20 06:49:59 UTC through 2004-12-31 23:19:22 UTC, inclination 51.5908° then 51.6395°, and an SGP4 separation of 3547.0 km at the later epoch. That separation is the 1998 set propagated forward to the 2004 epoch. It is not a collision miss. The current 2026 element set was labeled as outside the archive. A satellite with no listed archive (the second list row) showed “No public CelesTrak legacy archive” and no substitute comparison. The density title read 669/669 loaded catalog satellites, Starlink not loaded, stations excluded.

The legacy index was built by downloading all 196 zips on the archives page and reading each file’s catalog number. Those 196 downloads were not each opened again in the browser. Only the ISS zip was loaded in the page. The bundled fallback was not the path this browser took, because the live request succeeded.

## What was not verified

- The other 195 legacy zips were identified by catalog number, but only the ISS zip was opened in the browser. A listed non-ISS archive was not given its own page check.
- History after 2004 is still not a direct download. That limit is stated in the panel.
- Clicking a station marker was not re-checked in this pass. The 2.1 list path was not repeated except that the existing page still loaded.
- Frame rate was not measured again. 3.0 does not change the Starlink worker.

## Follow-up 2: ECI separation and nearest-40 screening

Independent re-check on 2026-12-13 found two issues in the follow-up above, both fixed:

- The 3547.0 km separation was not a direct SGP4 distance. The code converted both positions to latitude/longitude/altitude and applied a spherical-Earth formula (radius 6378.137 km + altitude). `compareLegacySets` now takes the Euclidean distance between the two SGP4 ECI positions at the later epoch. For the ISS archive that is **3553.1 km**, and `tests/legacy-archive.test.ts` now asserts that value so the spherical shortcut cannot return unnoticed. The panel labels it “SGP4 ECI separation” and states it is the distance between two historical element sets, not a collision miss distance.
- The screening compared the first 40 non-Starlink objects in catalog order. It now ranks every non-Starlink object by its smallest sampled ECI separation over the window (10 min coarse samples, `selectScreenCandidates` in `src/orbit/screening.ts`) and runs the detailed screen on the 40 closest. The panel states this selection method. A new test in `tests/screening.test.ts` puts a distant object first in the pool and checks the identical-elements copy is selected ahead of it.

After these changes: `npm test` 16 files, **55 tests, all passed** (the 54 above plus the candidate-selection test). `npm run build` succeeded; `dist/data/legacy/zarya.txt` is present and byte-identical to the bundled file.

Also re-checked in this pass: the bundled `public/data/legacy/zarya.txt` is byte-identical to the file inside a freshly downloaded CelesTrak `zarya.zip` (SHA-256 `6645df99d65a6ac95e92f0ef52ddb8903579299445f45bdbe4c3183d6e458285`), and a non-ISS archive loads through the production server: `GET /api/legacy/lageos-1` returned 12,564 element sets for NORAD 8820, 1980-02-02 through 2004-12-31. That is a server-endpoint check, not a browser page check; the “What was not verified” list above still stands for the other archives, station-marker clicking, and frame rate. The detailed screen still compares at most 40 objects, now the closest 40 in the window rather than the first 40 in the catalog.

## Follow-up 3: 3.1 optimization

Version 3.1.0, 2026-12-13. Changes and how each was checked:

- Marker picking no longer selects through the globe. `pick` and `pickStation` in `src/scene/earth.ts` skip raycast hits whose line of sight from the camera crosses the unit sphere (`isVisibleFromCamera` in `src/orbit/geo.ts`). New unit test covers front-side, far-side, visible past-limb, and occluded low past-limb points. The click itself was not re-driven in a browser in this pass; the geometry is unit-tested, the wiring is unchanged.
- Screening speed: `screenApproaches` propagates the primary once per sample time instead of once per peer per sample, and caches refinement positions. Local benchmark (ISS against 40 catalog objects, 181 samples, median of 5): 13.0 ms before, 7.5 ms after, about 42% faster for the detailed-screen core. Candidate ranking coarse step now adapts to the window (at most about 61 samples), and the panel states the actual coarse step. Screening and pass-plan panels state the total count when more than 12 rows exist.
- History panel now also shows archive-wide ranges (inclination, mean motion, eccentricity) from `summarizeLegacySets`; unit test asserts the ISS archive ranges (inclination 51.5496°–51.6443°, mean motion 15.55693499–16.05621877 rev/day).
- Density map caches by simulation time, catalog size, positioned-Starlink count, and language, so a paused clock does not re-propagate the whole catalog on every redraw. Title is localized.
- Production server: gzip for text resources (verified: `/` and the three.js chunk return `content-encoding: gzip`; `data/cities.json` downloads as 1,683,944 bytes instead of about 4.28 MB), hashed `/assets/` files get a one-year immutable cache header, `/data/` and `/textures/` one hour. Legacy archives are cached in server memory; verified `x-orbit-cache: miss` then `hit` on repeated `GET /api/legacy/zarya`, with a one-day private browser cache header.
- Build: three.js (552 kB) and satellite.js (23 kB) are separate chunks; the application chunk is about 129 kB instead of about 702 kB. Vite still warns that the three.js chunk alone exceeds 500 kB.

`npm test`: 16 files, **57 tests, all passed**. `npm run build` succeeded. Not re-verified in this pass: browser click-through of station/satellite picking, frame rate, and the other legacy archives in the page (unchanged from the list above).

## Follow-up 4: 3.2 optimization and browser verification

Version 3.2.0, 2026-12-13.

- New `scripts/browser-check.mjs` (`npm run browser-check`, playwright-core; point `CHROME_PATH` at a Chrome/Chromium binary, `BASE_URL` at the running server). It checks catalog load, ISS history (10214 sets, 3553.1 km, yearly first sets), screening disclaimer and closest-40 wording, density canvas non-blank, station list open plus globe-centre click picking a station, arrow-key clock step, console hide surviving reload, and page errors. Blocked external fetches are reported as a note, not a failure, because the app falls back to bundled data.
- Run against the production server in headless Chromium (1440×900, SwiftShader): **9/9 checks passed**. Catalog showed 670 satellites (live CelesTrak fetch was blocked by the sandbox proxy, 24 external resource loads failed, fallback data used). The globe click picked the same station the list had focused (Hackerspace.gr 1), which verifies the station marker click path and the far-side picking filter in a real page. Frame rate was about 4.8 fps under software rendering after adaptive pixel ratio settled; that number is a headless reference only and says nothing about a real GPU.
- Adaptive pixel ratio: sustained frame times over 50 ms step the renderer ratio down to a 0.75 floor, recovery under 20 ms, capped at the display ratio (max 1.75). The step logic is unit-tested.
- Frame-loop allocation cuts: visible-id list cached by catalog/selection/groups, marker objects pooled, marker positions written without temporary vectors, label DOM text only rewritten when it changes.
- History panel lists the first archived set of each year (ISS: 1998–2004) with inclination and mean motion; unit-tested.
- Keyboard: Left/Right arrows step the simulation clock by 1 minute (Shift: 10 minutes), pausing follow-now; verified in the browser check (clock advanced exactly 60 s).

`npm test`: 16 files, **59 tests, all passed**. `npm run build` succeeded. Still not verified: frame rate on a real GPU, and the remaining legacy archives opened one by one in the page.

## Follow-up 5: 3.3 screening worker

Version 3.3.0, 2026-12-13.

- Approach screening (coarse ranking of the whole pool plus the detailed screen) now runs in a Web Worker (`screening.worker.ts` via `ScreeningClient`), so the globe thread keeps drawing. If the worker is unavailable, errors, or times out after 60 s, the same `runScreening` pipeline runs on the main thread; the panel states the compute time and which path ran. The shared pipeline is unit-tested (pool ranking picks the identical-elements copy over a distant object).
- Browser check extended to 11 checks and run against the production server in headless Chromium: **11/11 passed**. New: TERRA (NORAD 25994) legacy archive opened in the page — 5,424 element sets with the ECI separation line — and ISS (NAUKA, 49044), which has no public legacy archive, states that plainly with no substitute history. The screening check now also asserts the worker path: “Computed in 286 ms (worker)” for ISS against 669 pool objects, 3 h window.
- `npm test`: 16 files, **60 tests, all passed**. `npm run build` succeeded. Still not verified: frame rate on a real GPU; the other 194 legacy archives have not each been opened in the page (ISS and TERRA have, LAGEOS-1 through the server endpoint).

## Follow-up 6: 3.4 legacy sweep and offline cache

Version 3.4.0, 2026-12-13.

- New `scripts/verify-legacy.mjs` (`npm run verify-legacy`): downloads every indexed legacy archive through the app server's `/api/legacy/<slug>` endpoint (concurrency 4) and checks set count, that every set's NORAD number matches the index, and the epoch range. Full run against the production server: **196/196 archives verified, 1,288,186 element sets total**, earliest first epoch 1980-01-02, latest last epoch 2004-12-31, largest archive Mir with 22,333 sets. This is a server-endpoint sweep of all archives; in-page opening has been verified for ISS and TERRA.
- Offline cache: production builds register `public/sw.js`. Navigations are network-first with the cached shell as fallback; hashed assets, bundled data and textures are cache-first with background refresh; `/api/` is never cached. The cache name carries the release version and old caches are deleted on activation.
- Browser check extended to 12 checks: the new step waits for the service worker, reloads to populate the runtime cache, switches the browser offline, reloads again, and asserts catalog rows are present from the fallback data. **12/12 passed** in headless Chromium; screening ran in the worker (303 ms this run).
- `npm test`: 16 files, **60 tests, all passed**. `npm run build` succeeded and `dist/sw.js` is present. Still not verified: frame rate on a real GPU.

## Follow-up 7: 3.5 density worker and URL state

Version 3.5.0, 2026-12-13.

- Density binning moved into the same worker as screening. Catalog element sets are sent once per catalog generation (`density-init`); later requests carry only the time and the already-positioned Starlink lat/lon array. The worker propagates the loaded non-Starlink catalog at the requested time and bins it with the positioned Starlink points. On worker failure the previous main-thread computation runs instead, with identical title semantics. The 800 ms throttle while playing and the paused-clock cache are unchanged.
- URL state sharing: the hash continuously records `#sat=<norad>&t=<epoch ms>` (updated at most once per second via `replaceState`). Opening such a link, or pasting a new hash into an open page (`hashchange`), restores the selected satellite and simulation time. Parsing/formatting is unit-tested, including invalid values.
- Browser check extended to 13 checks: the new step navigates to `#sat=25994&t=<2026-01-01T12:00Z>` and asserts TERRA becomes the selected satellite with the hash intact. First run failed because a same-page hash change was not re-read; the `hashchange` listener fixed that. Final run: **13/13 passed**, screening in the worker (306 ms), density canvas non-blank, offline reload intact.
- `npm test`: 17 files, **62 tests, all passed**. `npm run build` succeeded. Still not verified: frame rate on a real GPU.

## Follow-up 8: 3.6 plan worker

Version 3.6.0, 2026-12-13.

- Observation plan computation moved into the worker: pass prediction for the pinned satellites (up to four, windows up to 72 h) plus plan assembly now run through `runPlan`, shared by the worker and the main-thread fallback. The panel states compute time and which path ran. Geometric semantics unchanged: no weather, clouds, or sunlight.
- The shared pipeline is unit-tested against the bundled ISS elements over Beijing (24 h, minimum elevation 10°): rows exist, first row is the ISS, max elevation at least the threshold, visibility disclaimer present.
- Browser check extended to 14 checks. The plan step first sets observer coordinates (39.9, 116.4) — without an observer the plan is empty and computed in 0 ms, which the first version of the check exposed — then asserts the worker path, the disclaimer, and pass rows. Final run: **14/14 passed**, plan computed in 87 ms in the worker with 5 pass rows shown.
- `npm test`: 17 files, **63 tests, all passed**. `npm run build` succeeded. Still not verified: frame rate on a real GPU.

## Follow-up 9: 3.7 forecast worker

Version 3.7.0, 2026-12-13.

- The selected satellite's pass forecast moved into the worker. A 72 h window at 15 s steps is about 17,280 look-angle samples; that no longer runs on the main thread when the selection, observer, or clock changes. Requests carry a token so a stale result cannot overwrite a newer selection, and worker failure falls back to the same `runForecast` pipeline on the main thread. Screening, density, plan, and forecast now all compute in the worker; orbit/track sampling (hundreds of points, throttled) stays on the main thread.
- The shared forecast pipeline is unit-tested with the bundled ISS elements over Beijing, 72 h window: forecast ok, passes found, 15 s step.
- Browser check: the plan step now first asserts the forecast panel actually renders pass cards after setting observer coordinates, then checks the plan. **14/14 passed**; plan computed in 27 ms in the worker this run.
- `npm test`: 17 files, **64 tests, all passed**. `npm run build` succeeded. Still not verified: frame rate on a real GPU.

## Follow-up 10: 3.8 Chinese localization

Version 3.8.0, 2026-12-13.

- Chinese localization completed for the remaining English-hardcoded panels: approach-screening notes (disclaimer, covariance, threshold/window, sampling method, epoch age), observation-plan assumptions (geometric passes, visibility disclaimer, observer/mode/window, element origin), and the history panel line by line (set count and epoch range, archive end note, first/middle/last set, change, ECI separation explanation, current-set note). Language is threaded through the worker options, so worker and fallback agree. Provenance strings from the archive loader stay as-is.
- Unit tests assert the Chinese disclaimer wording for screening and plan and that the English wording is absent; English output is unchanged and still asserted by the existing tests and browser check.
- Browser check **14/14 passed** in headless Chromium (English UI). `npm test`: 17 files, **66 tests, all passed**. `npm run build` succeeded. Still not verified: frame rate on a real GPU.

## Follow-up 11: 3.9 text export

Version 3.9.0, 2026-12-13.

- Export buttons on the screening, observation-plan, and history panels download the full panel text (including disclaimers and method notes) as a UTF-8 `.txt` file named `orbit-watch-<kind>-<norad>-<simulation time>.txt`. Empty panels download nothing.
- Browser check extended to 15 checks: the new step captures the real download after an ISS screening run, asserts the filename pattern, and reads the file back to confirm the collision-warning disclaimer is inside. **15/15 passed**.
- `npm test`: 17 files, **66 tests, all passed**. `npm run build` succeeded. Still not verified: frame rate on a real GPU.

## Follow-up 12: 4.0 visibility and evolution chart

Version 4.0.0, 2026-12-13. Major upgrade.

- **Pass visibility estimate** (`src/orbit/visibility.ts`): at culmination, whether the satellite is sunlit under a cylindrical Earth-shadow model (penumbra and refraction not modelled, stated in the plan assumptions) and the observer's sun elevation. `visibleLikely` requires sunlit plus observer sun below −6° (civil twilight or darker). Forecast cards show likely visible / in Earth shadow / observer in daylight-twilight with the sun elevation; plan rows carry the same marking. The old assumption text saying sunlight was not included was replaced in both languages; weather and clouds remain excluded and the not-a-guarantee wording stays.
- **History evolution chart**: after a legacy archive loads, inclination and mean motion are drawn against epoch on a canvas (downsampled to 400 sets, first/last kept, each series normalized to its archive-wide range, legend states ranges and sample count, years at both ends). Hidden again when a satellite has no archive.
- Tests: cylindrical-shadow geometry (day side, behind Earth, beside the shadow, far inside the cylinder, terminator plane), observer sun elevation at local noon/midnight (midnight −43° at lat 23.4 on the June solstice, matching lat + declination − 90), unit sun direction, combined assessment, and downsampling invariants.
- Browser check **15/15 passed**: history step asserts the chart is drawn with its legend; plan step asserts visibility markings in both the plan rows and the forecast cards. `npm test`: 18 files, **70 tests, all passed**. `npm run build` succeeded. Still not verified: frame rate on a real GPU.

## Follow-up 13: 4.0 independent verification and 4.0.1 fix

2026-12-13. The delivered 4.0.0 ZIP was verified from a fresh extraction: SHA-256 matched, no `node_modules/` or `dist/` inside, `npm ci` clean, 70 tests passed, production build succeeded, browser check 15/15 against the fresh copy. Visibility physics cross-checked independently with satellite.js: ISS sunlit fraction over 24 h is 72.8%, and Beijing sun elevation at 2026-12-13 12:22 local computes to 26.9°, matching the expected winter-noon value near 27°.

The verification screenshot exposed a real bug: after the offline reload the selected satellite was ISS again, not the TERRA named in the URL hash — boot logic forced ISS selection on first catalog load, overriding the URL. Same-page hash changes worked, fresh loads did not. Fixed in 4.0.1 by respecting a URL satellite at boot; the browser check's offline step now asserts the hash selection survives the reload. Re-run: 70 tests, browser check 15/15.

## Follow-up 14: 4.1 visible-only filter and sunlight metric

2026-12-13. A "Likely visible only" toggle filters forecast cards and plan rows to `visibleLikely` passes with an explicit shown/total count, repainting without recomputing. The metrics panel gains a Sunlight row (sunlit vs in Earth shadow at the simulation time). The first browser-check run exposed a race: the once-per-second URL hash rewrite could overwrite a just-pasted shared hash before `hashchange` was processed (14/16); the frame loop now treats a foreign hash as authoritative and applies it instead of overwriting. Final: 70 tests, browser check 16/16 (filter step: ISS sunlit, 1 likely-visible card survived, none non-visible).

## Follow-up 15: 4.2 share link and shortcut help

2026-12-13. Timebar gains a Copy link button (current satellite + simulation time URL to clipboard, URL shown on the button as fallback) and a keyboard-shortcut help overlay (`?` or the `?` button, Esc/background/Close to dismiss). 70 tests passed, build succeeded. Browser check 16/17: the share/help step passed (clipboard contained `#sat=49044&t=...`, overlay opened and closed), but the TERRA legacy step timed out because the sandbox could no longer reach celestrak.org (direct curl returned 000; the app server returned 502 fetch failed). That step passed in every run earlier the same day and the 196-archive sweep had already verified TERRA's archive; it needs a re-run once network access returns.

## Follow-up 16: 4.3 history chart hover and click

2026-12-13. The history evolution chart now reads out the nearest sampled set on hover (epoch, inclination, mean motion in the legend) and a click jumps the simulation clock to that epoch, paused. Browser check 16/17: the ISS history step verified the hover readout and a click that moved the clock to 1999-04-01; the TERRA legacy step still timed out because the sandbox cannot reach celestrak.org (curl 000), unchanged from 4.2 and not an app failure. 70 tests passed, build succeeded.

## Follow-up 17: 4.4 comparison chart

2026-12-13. The orbit-comparison panel draws a chart for two or more pinned satellites: blue bars for current altitude, orange dots for inclination, each normalized with ranges in the legend, updating with simulation time and hiding when pins are cleared. Browser check 17/18: pinning ISS and TERRA produced altitude 421–710 km and inclination 51.63°–97.92°; the TERRA legacy step still timed out on the sandbox's blocked celestrak.org access. 70 tests passed, build succeeded.

## Follow-up 18: 4.5 screening presets

2026-12-13. Approach screening gains three preset buttons (5 km/1 h, 25 km/3 h, 100 km/12 h) that fill the threshold/window inputs and immediately re-run. Browser check 17/18: the 100 km/12 h preset applied and re-ran in the worker (283 ms for the initial screen); the TERRA legacy step still timed out on blocked celestrak.org access from the sandbox. 70 tests passed, build succeeded.

## Follow-up 19: 4.6 density colour scale

2026-12-13. The density map gains a colour scale bar using the same heat formula as the cells, labelled 1 to the current maximum with a "satellites per 10°×10° cell" unit in both languages. Browser check 17/18: the density step sampled 27 colours overall and 35 distinct colours along the scale bar; the TERRA legacy step still timed out on blocked celestrak.org access. 70 tests passed, build succeeded.

## Follow-up 20: 4.7 browser geolocation observer

2026-12-13. A "Use my location" button fills observer latitude/longitude (and altitude when provided) from browser geolocation and applies it; denial or unavailability shows a plain message to enter coordinates manually. Browser check 18/19 with mocked geolocation filling 39.9042, 116.4074; the TERRA legacy step still timed out on blocked celestrak.org access. 70 tests passed, build succeeded.

## Follow-up 21: 4.8 persisted observer and filter

2026-12-13. Coordinate observer and the likely-visible toggle persist in localStorage and restore on load (city observers are not stored; corrupted prefs are ignored). Browser check 19/20: after setting Beijing coordinates and the filter, a reload restored both; the TERRA legacy step still timed out on blocked celestrak.org access. 70 tests passed, build succeeded.

## Follow-up 22: 4.9 persisted pins

2026-12-13. Pinned comparison satellites (up to 4) persist with the other preferences and restore after reload, including the comparison chart; clearing pins clears the stored list. Browser check 19/20: ISS+TERRA pins survived a reload with the chart redrawn; the TERRA legacy step still timed out on blocked celestrak.org access. 70 tests passed, build succeeded.

## Follow-up 23: 5.0 sky chart

2026-12-13. Major release: polar sky chart for the first shown pass (zenith centre, horizon rim, north up/east right, 30°/60° elevation rings, rise/culmination/set markers, green when likely visible). New `src/orbit/sky.ts` with unit tests (cardinal geometry; real ISS pass over Beijing sampled, peak within 3° of forecast culmination). 72 tests passed, build succeeded, browser check 19/20 with the sky chart drawn; the TERRA legacy step still timed out on blocked celestrak.org access. The user then set the target: continue major versions to 10.0, then publish to GitHub.

## Follow-up 24: 6.0–10.0 major versions

2026-12-13. Per the user's target, major versions continued: 6.0 separation timeline chart for screening; 7.0 ground-track map view; 8.0 .ics calendar export of passes; 9.0 catalog altitude/inclination range filters; 10.0 release polish (README updated, MIT LICENSE, texture CDN fallback for repository checkouts without binary textures). Unit tests grew to 75 across 20 files, all passing, production build succeeded. Browser verification for 10.0 is recorded below once complete; the TERRA legacy step remained blocked by sandbox access to celestrak.org.

Browser check for 10.0: 20/21 passed, including separation timeline, ground-track map, .ics download, and polar inclination filter (313 of 670 shown). The only failure remained the TERRA legacy step timing out on blocked celestrak.org access.

## Follow-up 25: 1.1 clickable screening events and plan CSV

2026-12-13. Screening event rows are now buttons: clicking selects the peer object and jumps the simulation clock to the closest-approach time. Observation plan gained CSV export of the currently shown rows (UTC ISO times, visibility estimate column). Unit tests: 76 across 21 files, all passing; production build succeeded. Sandbox access to celestrak.org recovered (HTTP 200), and the browser check passed 21/21, including the TERRA legacy archive step, 10 clickable screening events (click selected peer 36086), and plan CSV download. Headless frame rate remains software-rendering reference only; real-GPU frame rate still unverified.

## Follow-up 26: 1.2 watchlist

2026-12-13. Catalog rows gained a star toggle (clicking the star does not select the row); a watchlist-only filter composes with search, groups and range filters; the watchlist persists in local preferences across reloads. Unit tests: 78 across 22 files, all passing; production build succeeded; browser check 22/22 including star/filter/reload persistence. Real-GPU frame rate still unverified.

## Follow-up 27: 1.3 watchlist plan and W shortcut

2026-12-13. Observation plan gained a watchlist plan button computing passes for all watched satellites (first 20, truncation stated; empty watchlist explained). Keyboard W toggles watching the selected satellite; help overlay updated. Unit tests: 78, all passing; build succeeded; browser check 22/22 including watchlist plan computation via W-starred satellite. Real-GPU frame rate still unverified.

## Follow-up 28: 1.4 catalog sorting

2026-12-13. Catalog sorting added: name (default, ISS first), NORAD id, mean altitude, inclination, and freshest epoch, composing with search/groups/ranges/watchlist filters. Unit tests: 79, all passing; build succeeded; browser check 22/22 including NORAD-ascending sort. Real-GPU frame rate still unverified.

## Follow-up 29: 1.5 next-pass countdown in forecast panel

2026-12-13. Forecast panel gained a per-second next-pass countdown (to rise, or to culmination while already up; respects the likely-visible filter), complementing the existing footer countdown. Unit tests: 80, all passing; build succeeded; browser check 22/22 including countdown text. Real-GPU frame rate still unverified.

## Follow-up 30: 1.6 globe PNG snapshot

2026-12-13. Timebar gained a Save PNG button capturing the current globe canvas (rendered once before capture, no preserveDrawingBuffer cost), filename with NORAD id and simulation time. Unit tests: 80, all passing; build succeeded; browser check 22/22 including PNG download (one earlier run had a flaky arrow-key step, passing on re-run). Real-GPU frame rate still unverified.

## Follow-up 31: 1.7 screening CSV export

2026-12-13. Screening gained CSV export of all approach events (not only the 12 shown), with closest-approach time, miss distance, both epochs and data ages; still screening, not a collision warning. Unit tests: 81, all passing; build succeeded; browser check 22/22 including screening CSV download. Real-GPU frame rate still unverified.

## Follow-up 32: 1.8 settings export/import

2026-12-13. Settings export/import added: watchlist, comparison pins, observer coordinates and likely-visible flag as JSON; foreign files rejected, invalid ids/coords sanitized. Unit tests: 83, all passing; build succeeded; browser check 22/22 including settings export download. Real-GPU frame rate still unverified.

## Follow-up 33: 1.9 orbit regime filter

2026-12-13. Catalog gained an orbit-regime filter (LEO mean altitude under 2000 km, MEO, GEO period near 1436 min, HEO eccentricity at least 0.25), composing with other filters. Unit tests: 84, all passing; build succeeded; browser check 22/22 (GEO filter showed 38 of 670). Real-GPU frame rate still unverified.

## Follow-up 34: 2.0 desktop app (not yet published)

2026-12-13. Electron desktop shell added (Windows portable .exe via electron-builder, built by GitHub Actions on push, released as v<version>); desktop and web share version 2.0.0 and one codebase. Unit tests: 84, all passing; web build succeeded; electron main syntax checked. The Windows .exe itself is produced by CI after publishing and has not been run locally (Linux sandbox). Publishing held per user instruction.

## Follow-up 35: 2.1 Android app and PWA (not yet published)

2026-12-13. Capacitor Android project added; GitHub Actions builds the Windows portable .exe and Android APK and publishes both to one Release tagged v<version>; all three platforms share version 2.1.0. Legacy archives now fall back to direct CelesTrak zip download and in-page unzip when no local server exists (Android/static), unit-tested with a zipped fixture. PWA manifest added. Unit tests: 85, all passing; web build succeeded; browser check 23/23 including manifest. The .exe and .apk are produced by CI after publishing and have not been run locally. Publishing held per user instruction.

## Follow-up 36: 2.2 pass reminder (not yet published)

2026-12-13. "Remind me" button schedules a system notification five minutes before the next future pass (page must stay open; respects likely-visible filter). Unit tests: 86, all passing; build succeeded; browser check 23/23. Publishing held per user instruction.

## Follow-up 37: 2.3 compare CSV (not yet published)

2026-12-13. Pinned-orbit comparison CSV export. Unit tests: 87, all passing; build succeeded. Browser check: compare step passed including CSV download; TERRA legacy step timed out because sandbox access to celestrak.org was down again (curl 000), which also cut the run at the 240 s timeout before offline/PWA steps. Not a code failure; re-verify when network returns. Publishing held per user instruction.

## Follow-up 38: 2.4 catalog CSV (not yet published)

2026-12-13. Filtered catalog CSV export including orbit regime. Unit tests: 88, all passing; build succeeded; browser check 22/23 with the only failure the TERRA legacy step timing out while sandbox access to celestrak.org is down (curl 000). Publishing held per user instruction.

## Follow-up 39: 2.5 decay risk hint and 2.4.0 release

2026-12-13. 2.4.0 published to GitHub; CI built Windows exe (108.1 MB) and Android apk (7.0 MB) into Release v2.4.0 after fixing Node 24, icon directory, workflow indentation, and vector splash/launcher resources. 2.5 adds a rough decay-risk band beside perigee (high under 250 km, elevated 250-400 km; not a reentry prediction). Unit tests: 89, all passing; build succeeded; browser check 23/23. 2.5 not yet published.

## Follow-up 40: 2.6 liquid glass theme (not yet published)

2026-12-13. Frosted-glass panels (backdrop blur, highlight borders, rounded floating layout), capsule glass buttons, reference Liquid Glass UI. Unit tests: 89, all passing; build succeeded; browser check 22/23 (arrow-key step flaky, known). Screenshot verified visually. 2.6 not yet published.

## Follow-up 41: 2.7 theme toggle (not yet published)

2026-12-13. Glass/solid theme toggle, persisted and included in settings export/import; solid mode disables backdrop blur. Unit tests: 89, all passing; build succeeded; browser check 23/23 including theme toggle. 2.7 not yet published.

## Follow-up 42: 2.8 eight languages (not yet published)

2026-12-13. UI in zh/en/ja/ko/ru/es/pt/fr (168 keys each, key sets verified equal), language dropdown persisted; some dynamic panel strings remain zh/en. Unit tests: 90, all passing; build succeeded. Browser check: language switch to Japanese verified in the watchlist step; full run later crashed on a download wait timeout under slow software rendering (11 checks passed before the crash), so a clean full pass is still pending. 2.8 not yet published.

## Follow-up 43: 2.9 realtime IP and location (not yet published)

2026-12-13. Top bar shows current exit IP, place and lat/lon (ipwho.is, ipapi.co fallback), refreshes every 60 s and on click; proxy/VPN shows node location, not GPS. Unit tests: 92, all passing; build succeeded. Sandbox browser egress is tunnel-blocked, so the pill showed the unavailable state there; provider APIs verified reachable by curl. 2.9 not yet published.

## Follow-up 44: 2.10 IP location as observer (not yet published)

2026-12-13. Clicking the IP pill sets its lat/lon as the observer and refreshes pass prediction. Unit tests: 92, all passing; build succeeded. Live click unverified in sandbox (egress blocked). 2.10 not yet published.

## Follow-up 45: 2.11 realtime clock, IP verified by route mock (not yet published)

2026-12-13. Top bar local/UTC clock ticking every second. Verified in headless browser with the IP provider route mocked (sandbox egress blocked): IP pill showed the mocked address/place/coords, clock advanced, clicking the pill filled observer coordinates 23.0472/112.4653. Unit tests: 92, all passing; build succeeded. 2.11 not yet published.

## Follow-up 46: 2.12 clock date (not yet published)

2026-12-13. Clock shows localized date/weekday. Verified headless in en/zh/ja. Unit tests: 92, all passing; build succeeded. 2.12 not yet published.

## Follow-up 47: 2.13 earth + 2.14 all models (not yet published)

2026-12-13. Procedural drifting cloud layer, ocean sun glint, selected-satellite 3D model (gold bus, solar wings, dish), glowing markers, denser multicolour stars, additive orbit lines, larger station/nadir markers. Verified by headless screenshots. Unit tests: 92, all passing; build succeeded. 2.14 not yet published.

## Follow-up 48: 2.15 model detail (not yet published)

2026-12-13. Detailed satellite model (panel-cell and gold-foil canvas textures, truss braces, radiators, whip antennas, parabolic dish with feed, nozzle, blinking red beacon), warm terminator glow. Verified by headless screenshot crop. Unit tests: 92, all passing; build succeeded. 2.15 not yet published.

## Follow-up 49: 2.16 smoothness + moon/sun (not yet published)

2026-12-13. Moon with crater texture, sun glow sprite, RCS/docking rings, rotating panels. Smoothness: fewer cloud-noise octaves, lighter spheres, more responsive adaptive pixel ratio (floor 0.6), per-frame DOM write dedupe, cached model part refs, lighter glass blur. Headless software-render FPS 2.60 -> 2.80 (reference only, not real GPU). Unit tests: 92, all passing; build succeeded. 2.16 not yet published.

## Follow-up 50: 2.17 adaptive quality (not yet published)

2026-12-13. Quality tiers hide clouds then atmosphere under sustained slow frames and restore when fast; starting pixel-ratio cap 1.25. Headless software FPS stayed 2.80 (fill-rate bound there); real GPU expected to benefit. Unit tests: 92, all passing; build succeeded. 2.17 not yet published.

## Follow-up 51: 2.18 4K quality mode (not yet published)

2026-12-13. 4K toggle: full internal resolution (pixel ratio up to 2), adaptive downgrade off, 128-segment earth, max anisotropy; textures are 4096x2048. Verified headless at deviceScaleFactor 2: canvas 1522x1090 -> 2436x1744 after toggle, screenshot 3840x2160. Unit tests: 92, all passing; build succeeded. 2.18 not yet published.

## Follow-up 52: 2.19 FPS display (not yet published)

2026-12-13. Top-bar realtime FPS with colour bands; verified headless (2 FPS software rendering). Unit tests: 92, all passing; build succeeded. 2.19 not yet published.

## Follow-up 53: 2.20 persist 4K choice (not yet published)

2026-12-13. 4K toggle persisted; verified click then reload keeps 4K on. Unit tests: 92, all passing; build succeeded. 2.20 not yet published.

## Follow-up 54: 2.21 shortcuts (not yet published)

2026-12-13. T theme, Q 4K shortcuts, help entries in 8 languages; verified by keyboard in headless browser. Unit tests: 92, all passing; build succeeded. 2.21 not yet published.

## Follow-up 55: 2.22 decay risk i18n (not yet published)

2026-12-13. Decay-risk hint in all 8 languages. Unit tests: 92, all passing; build succeeded. 2.22 not yet published.

## Follow-up 56: 2.23 README refresh (not yet published)

2026-12-13. README feature list updated. Unit tests: 92, all passing; build succeeded. 2.23 not yet published.

## Follow-up 57: 2.24 model toggle (not yet published)

2026-12-13. M toggles the selected-satellite 3D model. Unit tests: 92, all passing; build succeeded. 2.24 not yet published.

## Follow-up 58: 2.25 cloud toggle (not yet published)

2026-12-13. C toggles the cloud layer. Unit tests: 92, all passing; build succeeded. 2.25 not yet published.

## Follow-up 59: 2.26 toggle persistence (not yet published)

2026-12-13. Model/cloud toggles persisted. Unit tests: 92, all passing; build succeeded. 2.26 not yet published.

## Follow-up 60: 2.27 graticule toggle (not yet published)

2026-12-13. G toggles graticule. Unit tests: 92, all passing; build succeeded. 2.27 not yet published.

## Follow-up 61: 2.28 stars toggle (not yet published)

2026-12-13. S toggles stars. Unit tests: 92, all passing; build succeeded. 2.28 not yet published.

## Follow-up 62: 2.29 help completion (not yet published)

2026-12-13. Help lists G/S shortcuts in 8 languages. Unit tests: 92, all passing; build succeeded. 2.29 not yet published.

## Follow-up 63: 2.30 milestone check (not yet published)

2026-12-13. All toggles T/Q/M/C/G/S, IP, clock, FPS verified headless. Unit tests: 92, all passing; build succeeded. 2.30 not yet published.

## Follow-up 64: 2.31 atmosphere toggle (not yet published)

2026-12-13. A toggles atmosphere glow. Unit tests: 92, all passing; build succeeded. 2.31 not yet published.

## Follow-up 65: 2.32 toggle persistence (not yet published)

2026-12-13. G/S/A persisted, help completed. Unit tests: 92, all passing; build succeeded. 2.32 not yet published.

## Follow-up 66: 2.33 moon toggle (not yet published)

2026-12-13. N toggles Moon. Unit tests: 92, all passing; build succeeded. 2.33 not yet published.

## Follow-up 67: 2.34 moon persistence (not yet published)

2026-12-13. Moon toggle persisted, help completed. Unit tests: 92, all passing; build succeeded. 2.34 not yet published.

## Follow-up 68: 2.35 reset view (not yet published)

2026-12-13. R resets camera. Unit tests: 92, all passing; build succeeded. 2.35 not yet published.

## Follow-up 69: 2.36 help R (not yet published)

2026-12-13. Help lists R in 8 languages. Unit tests: 92, all passing; build succeeded. 2.36 not yet published.

## Follow-up 70: 2.37 auto-rotate (not yet published)

2026-12-13. O toggles auto-rotate. Unit tests: 92, all passing; build succeeded. 2.37 not yet published.

## Follow-up 71: 2.38 rotate persistence (not yet published)

2026-12-13. Auto-rotate persisted, help completed. Unit tests: 92, all passing; build succeeded. 2.38 not yet published.

## Follow-up 72: 2.39 closing check (not yet published)

2026-12-13. Full check passed. Unit tests: 92, all passing; build succeeded. 2.39 not yet published.

## Follow-up 73: 2.40 README shortcuts (not yet published)

2026-12-13. README lists shortcuts. Unit tests: 92, all passing; build succeeded. 2.40 not yet published.

## Follow-up 74: 2.41 snapshot shortcut (not yet published)

2026-12-13. P saves globe PNG. Unit tests: 92, all passing; build succeeded. 2.41 not yet published.

## Follow-up 75: 2.42 help P (not yet published)

2026-12-13. Help lists P in 8 languages. Unit tests: 92, all passing; build succeeded. 2.42 not yet published.

## Follow-up 76: 2.43 model detail (not yet published)

2026-12-13. Seams, dish rim, star tracker, hinges, cables, nav lights; screenshot verified. Unit tests: 92, all passing; build succeeded. 2.43 not yet published.

## Follow-up 77: 2.44 model detail 2 (not yet published)

2026-12-13. Panel ribs, blanket patches, phased-array tiles. Unit tests: 92, all passing; build succeeded. 2.44 not yet published.

## Follow-up 78: 2.45 Earth-Moon system (not yet published)

2026-12-13. Moon phase/position from simulation date (synodic approximation), orbit line, sun-following light; screenshot verified. Unit tests: 94, all passing; build succeeded. 2.45 not yet published.

## Follow-up 79: 2.46 moon age display (not yet published)

2026-12-13. Moon age/illumination in legend, verified headless. Unit tests: 94, all passing; build succeeded. 2.46 not yet published.

## Follow-up 80: 2.47 moon label (not yet published)

2026-12-13. Moon label follows Moon. Unit tests: 94, all passing; build succeeded. 2.47 not yet published.

## Follow-up 81: 2.48 earthshine (not yet published)

2026-12-13. Earthshine point light, moon bump map. Unit tests: 94, all passing; build succeeded. 2.48 not yet published.

## Follow-up 82: 2.49 focus moon (not yet published)

2026-12-13. L focuses Moon. Unit tests: 94, all passing; build succeeded. 2.49 not yet published.

## Follow-up 83: 2.50 moon closeup check (not yet published)

2026-12-13. L moon closeup screenshot verified. Unit tests: 94, all passing; build succeeded. 2.50 not yet published.

## Follow-up 84: 2.51 moon texture (not yet published)

2026-12-13. 1024 moon texture with maria/speckle/soft craters; screenshot verified. Unit tests: 94, all passing; build succeeded. 2.51 not yet published.

## Follow-up 85: 2.52 real moon texture (not yet published)

2026-12-13. Real 1024x512 moon photo texture bundled with CDN fallback, 96-segment sphere; screenshot verified. Unit tests: 94, all passing; build succeeded. 2.52 not yet published.

## Follow-up 86: 2.53 2K moon (not yet published)

2026-12-13. 2048x1024 moon texture, 128-segment sphere; screenshot verified. Unit tests: 94, all passing; build succeeded. 2.53 not yet published.

## Follow-up 87: 2.54 geometric moon (not yet published)

2026-12-13. Photo texture removed per user; displaced-geometry moon with 260 craters and 14 maria; screenshot verified. Unit tests: 94, all passing; build succeeded. 2.54 not yet published.

## Follow-up 88: 2.55 Blender moon (not yet published)

2026-12-13. Blender 4.2.3 modelled moon GLB (40962 verts, 420 craters), loaded in app, screenshot verified. Unit tests: 94, all passing; build succeeded. 2.55 not yet published.

## Follow-up 89: 2.56 NASA-data Earth/Moon (not yet published)

2026-12-13. Moon from NASA LOLA elevation + LROC colour, Earth from Blue Marble + topology, Blender GLB; screenshots verified. Unit tests: 94, all passing; build succeeded. 2.56 not yet published.

## Follow-up 90: 2.57 NASA colour maps (not yet published)

2026-12-14. LROC 4K + Blue Marble 4K colour on displaced geometry; screenshots verified sharp. Unit tests: 94, all passing; build succeeded. 2.57 not yet published.

## Follow-up 92: 2.59 ISS real-dimension model (not yet published)

2026-12-14. Blender ISS GLB with real dimensions; screenshot verified. Unit tests: 94, all passing; build succeeded. 2.59 not yet published.

## Follow-up 93: 2.60 all-model detail (not yet published)

2026-12-14. ISS detail pass + cloud fbm detail; render verified. Unit tests: 94, all passing; build succeeded. 2.60 not yet published.

## Follow-up 94: 2.61 model detail 2 (not yet published)

2026-12-14. ISS extra hardware + Earth night lights; screenshot verified. Unit tests: 94, all passing; build succeeded. 2.61 not yet published.

## Follow-up 95: 2.62 all-model detail (not yet published)

2026-12-14. Atmosphere/sun/stars/graticule/ISS external hardware; screenshot verified. Unit tests: 94, all passing; build succeeded. 2.62 not yet published.

## Follow-up 96: 2.63 large-scale detail (not yet published)

2026-12-14. 512x320 Earth/Moon geometry, dual cloud layers, larger markers; screenshot verified. Unit tests: 94, all passing; build succeeded. 2.63 not yet published.

## Follow-up 97: 2.64 Earth surface modules (not yet published)

2026-12-14. Observer pin/rings, larger station markers. Unit tests: 94, all passing; build succeeded. 2.64 not yet published.

## Follow-up 98: 2.65 ocean specular (not yet published)

2026-12-14. Roughness map from Blue Marble; screenshot verified. Unit tests: 94, all passing; build succeeded. 2.65 not yet published.

## Follow-up 99: 2.66 solar-cell texture (not yet published)

2026-12-14. Procedural ISS solar-cell texture; render verified. Unit tests: 94, all passing; build succeeded. 2.66 not yet published.

## Follow-up 100: 2.67 normal maps (not yet published)

2026-12-14. Earth/Moon normal maps from elevation data; screenshot verified. Unit tests: 94, all passing; build succeeded. 2.67 not yet published.

## Follow-up 101: 2.68 exquisite modeling (not yet published)

2026-12-14. ISS bevels/greebles/cables + normal maps; render verified. Unit tests: 94, all passing; build succeeded. 2.68 not yet published.

## Follow-up 103: 2.70 aurora performance fix (not yet published)

2026-12-14. Cached aurora materials; screenshot verified (software-render FPS near 0 under headless, real GPU unverified). Unit tests: 94, all passing; build succeeded. 2.70 not yet published.

## Follow-up 104: 2.71 terminator band (not yet published)

2026-12-14. Sunset terminator shell. Unit tests: 94, all passing; build succeeded. 2.71 not yet published.

## Follow-up 105: 2.72 lighting detail (not yet published)

2026-12-14. Brighter city lights and earthshine. Unit tests: 94, all passing; build succeeded. 2.72 not yet published.

## Follow-up 106: 2.73 Milky Way band (not yet published)

2026-12-14. 11000 stars with galactic band. Unit tests: 94, all passing; build succeeded. 2.73 not yet published.

## Follow-up 107: 2.74 footprint fill (not yet published)

2026-12-14. Translucent footprint fill. Unit tests: 94, all passing; build succeeded. 2.74 not yet published.

## Follow-up 109: 2.76 meshopt compression (not yet published)

2026-12-14. GLBs compressed 11MB to ~1.2MB; screenshot verified. Unit tests: 94, all passing; build succeeded. 2.76 not yet published.

## Follow-up 110: 2.77 glass labels (not yet published)

2026-12-14. Liquid-glass map labels. Unit tests: 94, all passing; build succeeded. 2.77 not yet published.

## Follow-up 111: 2.78 ACES tone mapping (not yet published)

2026-12-14. ACES Filmic tone mapping; screenshot verified. Unit tests: 94, all passing; build succeeded. 2.78 not yet published.

## Follow-up 112: 2.79 hemisphere lighting (not yet published)

2026-12-14. Hemisphere ambient lighting. Unit tests: 94, all passing; build succeeded. 2.79 not yet published.

## Follow-up 113: 2.80 bloom (not yet published)

2026-12-14. UnrealBloom post-processing; screenshot verified. Unit tests: 94, all passing; build succeeded. 2.80 not yet published.

## Follow-up 114: 2.81 vignette+SMAA (not yet published)

2026-12-14. Vignette and SMAA passes. Unit tests: 94, all passing; build succeeded. 2.81 not yet published.

## Follow-up 115: 2.82 milestone check (not yet published)

2026-12-14. Full-scene screenshot verified. Unit tests: 94, all passing; build succeeded. 2.82 not yet published.

## Follow-up 116: 2.90 Tiangong model (not yet published)

2026-12-14. Tiangong GLB with ISS/CSS model switching. Unit tests: 94, all passing; build succeeded. 2.90 not yet published.

## Follow-up 117: 2.91 world satellite models (not yet published)

2026-12-14. Hubble/Starlink/navsat/comsat models with name-based switching. Unit tests: 94, all passing; build succeeded. 2.91 not yet published.

## Follow-up 118: 2.92 weather/EO/rocket models (not yet published)

2026-12-14. Weather, EO and rocket-body models. Unit tests: 94, all passing; build succeeded. 2.92 not yet published.

## Follow-up 119: 2.93 cubesat/relay models (not yet published)

2026-12-14. CubeSat and relay models, 11 model classes. Unit tests: 94, all passing; build succeeded. 2.93 not yet published.

## Follow-up 120: 2.94 solar texture all models (not yet published)

2026-12-14. Solar-cell texture on all satellite models. Unit tests: 94, all passing; build succeeded. 2.94 not yet published.

## Follow-up 121: 2.95 gold foil texture (not yet published)

2026-12-14. Gold foil texture on all models. Unit tests: 94, all passing; build succeeded. 2.95 not yet published.

## Follow-up 122: 2.96 white panel texture (not yet published)

2026-12-14. White panel seam texture on all models. Unit tests: 94, all passing; build succeeded. 2.96 not yet published.

## Follow-up 123: 2.97 texture milestone (not yet published)

2026-12-14. ISS textured render verified. Unit tests: 94, all passing; build succeeded. 2.97 not yet published.

## Follow-up 124: 2.98 station dishes (not yet published)

2026-12-14. Instanced 3D ground-station dishes. Unit tests: 94, all passing; build succeeded. 2.98 not yet published.

## Follow-up 125: 2.99 observer beam (not yet published)

2026-12-14. Observer light beam. Unit tests: 94, all passing; build succeeded. 2.99 not yet published.

## Follow-up 126: 3.0 milestone (not yet published)

2026-12-14. Full-scene screenshot verified. Unit tests: 94, all passing; build succeeded. 3.0 not yet published.

## Follow-up 128: 3.2 street-level tiles (not yet published)

2026-12-14. Local z13/z15/z17 tile patch near surface. Unit tests: 94, all passing; build succeeded. 3.2 not yet published.

## Follow-up 131: 3.5 street仰视 (not yet published)

2026-12-14. OSM building street-level仰视 screenshot verified. Unit tests: 94, all passing; build succeeded. 3.5 not yet published.

## Follow-up 132: 3.6 building facade (not yet published)

2026-12-14. Window facade texture, 1:1 footprint scale; OSM height coverage Guangzhou 66/363 real, rest estimated. Unit tests: 94, all passing; build succeeded. 3.6 not yet published.

## Follow-up 133: 3.7 remove city 3D buildings (not yet published)

2026-12-14. Street仰视 building scene, bundled OSM/ground assets and Canton Tower render removed per user; top-down Esri tile patch retained. Unit tests: 94, all passing; build succeeded. 3.7 not yet published.

## Follow-up 134: 3.8 top-down tile optimisation (not yet published)

2026-12-14. Centre-first tile loading, finer zoom steps z13-z18, mipmap filtering. Unit tests: 94, all passing; build succeeded. 3.8 not yet published.

## Follow-up 135: 3.9 top-down labels overlay (not yet published)

2026-12-14. Esri roads + boundaries/places reference tiles over street imagery. Unit tests: 94, all passing; build succeeded. 3.9 not yet published.

## Follow-up 136: 3.11 top-down info label (not yet published)

2026-12-14. Tile zoom, metres-per-pixel and centre coordinates label at street zoom. Unit tests: 94, all passing; build succeeded. 3.11 not yet published.

## Follow-up 137: 4.0 major upgrade (not yet published)

2026-12-14. Animated fly-to camera, city focus to street zoom, double-click globe to fly, B toggles labels overlay. Unit tests: 94, all passing; build succeeded. 4.0 not yet published.

## Follow-up 138: 5.0 major upgrade (not yet published)

2026-12-14. RainViewer radar overlay (V), view bookmarks Shift+1..9 / 1..9. Unit tests: 94, all passing; build succeeded. 5.0 not yet published.

## Follow-up 139: 6.0 major upgrade (not yet published)

2026-12-14. USGS earthquake layer (E). Unit tests: 94, all passing; build succeeded. 6.0 not yet published.

## Follow-up 140: 7.0 major upgrade (not yet published)

2026-12-14. OpenSky live flights layer (J). Unit tests: 94, all passing; build succeeded. 7.0 not yet published.

## Follow-up 141: 8.0 major upgrade (not yet published)

2026-12-14. NOAA aurora forecast layer (U). Unit tests: 94, all passing; build succeeded. 8.0 not yet published.

## Follow-up 142: 9.0 major upgrade (not yet published)

2026-12-14. NOAA Kp index in top bar. Unit tests: 94, all passing; build succeeded. 9.0 not yet published.

## Follow-up 143: 10.0 qualitative upgrade (not yet published)

2026-12-14. Layers panel UI, auto-refresh data layers, server listen address fix, mobile layers scroll. Screenshot verified. Unit tests: 94, all passing; build succeeded. 10.0 not yet published.
