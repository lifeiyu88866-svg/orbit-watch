# ORBIT WATCH 2.0 acceptance check

Date of measurement: 2026-12-12, about 16:52–16:56 UTC.

No product code was changed for this check.

Machine: 4-core Intel Xeon, 15 GiB RAM. Browser: Google Chrome 157.0.8103.50, headless, viewport 1440×900. WebGL renderer string: `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)`. This is software rendering, not a Windows GPU.

Frame time is the gap between `requestAnimationFrame` callbacks in the page. Percentiles use the nearest-rank method. `performance.memory` was `null` at every sample, so heap size is not reported.

## 1. Starlink load and stutter — qualified pass

The page showed an ISS altitude and a non-refreshing data pill 2461 ms after navigation.

Before Starlink, 3.07 s idle, 75 frames: mean 40.89 ms, p50 33.4 ms, p95 50.1 ms, p99 66.7 ms, max 66.7 ms (24.5 fps). 9 frames were over 50 ms. None were over 100 ms. A drag of the globe (44 frames, 1.81 s) was mean 41.29 ms, max 66.6 ms.

The first two browser requests to `GROUP=starlink` returned HTTP 403. The status line said the elements could not be loaded, and no constellation was drawn. The third request returned HTTP 200. The status line then read `Starlink 11156/11156 · live · epoch 2026-12-12 09:33:42 UTC`. The poll interval was 250 ms. On the successful attempt the note went from empty to `11156/11156` in 2905 ms, so intermediate counts were not observed. Wall time from the first click, including the two failures and the 8 s pause between them, was 104.9 s.

During the last 4.00 s before that full count (88 frames): mean 45.64 ms, p50 50.0 ms, p95 66.7 ms, p99 83.4 ms, max 83.4 ms (21.9 fps). 14 frames were over 50 ms. None were over 100 ms. There were 11 long tasks, the longest 76 ms.

After the counter reached 11156/11156, 4.43 s idle (88 frames): mean 50.38 ms, p50 50.0 ms, p95 66.7 ms, p99 100 ms, max 100.0 ms (19.9 fps). 24 frames were over 50 ms. None were over 100 ms. Longest long task in that window: 107 ms.

Drag with all 11,156 displayed (37 frames, 1.74 s): mean 46.85 ms, max 66.7 ms, 6 frames over 50 ms, none over 100 ms. Wheel zoom (23 frames, 1.14 s): mean 49.27 ms, max 66.7 ms, none over 100 ms.

Conclusion: on this SwiftShader Chrome the page is already about 25 fps before Starlink, so it is not a 60 fps session on this machine. Loading and showing 11,156 Starlink satellites did not freeze the tab and did not produce a frame gap over 100 ms during rotate or zoom. Idle frame rate fell from 24.5 fps to 19.9 fps. The UI stayed usable. Startup of the base catalog, before Starlink, did have longer tasks (159 ms, 447 ms, 277 ms, and 114 ms).

## 2. Starlink propagation and time updates — pass, with batch lag

Independent check: Python `sgp4` 2.27 `Satrec.twoline2rv` (WGS72) on the two TLE lines, against a separate `satellite.js` 7.2.0 `json2satrec` run on the OMM JSON, for NORAD 45054, 48881, 49132, and 54820. Each was evaluated at the five simulation times read from the page (real time, +1 h, −5 h after the +1 h step and the −6 h step, after about 1.2 s of play, and after Now).

Largest ECI position difference: 0.00075 km. Geodetic latitude and longitude from an independent GMST/ECEF conversion of the Python vector differed from `satellite.js` by at most 0.00001 degree. Altitude differed by less than 0.001 km. SGP4 error code was 0 for every case.

The page shows latitude and longitude to 0.001 degree, and the clock only to 1 second. Comparing the displayed numbers with `satellite.js` across that hidden fractional second, the largest residual was 0.0048 degree (NORAD 48881, back at real time). The other 19 samples were within 0.0017 degree. That is consistent with the one-second clock display plus the 3-decimal readout, not with a wrong propagator.

Displayed values did move with the clock. Example, STARLINK-3005 (48881):

| Clock | Mode | Latitude | Longitude |
| --- | --- | --- | --- |
| 2026-12-12 16:53:40 UTC | REAL-TIME | −51.203° | −60.782° |
| 2026-12-12 17:53:41 UTC | SIMULATED +00:59:59 | 75.079° | −38.192° |
| 2026-12-12 11:53:41 UTC | SIMULATED −05:00:02 | 25.835° | 26.838° |
| 2026-12-12 11:55:28 UTC | SIMULATED −04:58:17 | 18.920° | 25.357° |
| 2026-12-12 16:53:47 UTC | REAL-TIME | −51.625° | −60.950° |

The ISS label time matched the simulation clock on each of those steps. Now restored REAL-TIME. For 54820 the clock read `2026-12-12 16:54:03 UTC` while the wall clock was `2026-12-12T16:54:04.022Z`.

The other Starlink markers are not all rewritten in one frame. The GPU buffer holds 11,156 points and is filled 240 satellites per frame. At the measured ~20 fps a full pass takes a little over 2 seconds. For 45054, the first vertex of that buffer was unchanged between the +1 h sample and the −5 h sample 1.2 s later, while the selected satellite’s latitude and longitude changed by tens of degrees. Selected satellites and the ISS, which are propagated every frame, track the clock immediately. The rest of the shell catches up over about one batch cycle.

## 3. Ground stations — pass for positions; details cannot be inspected

The status line after clicking Stations was `SatNOGS Network · live · 4629 · 2026-12-12 16:55:41 UTC`.

The live response had 4,629 records. None lacked a finite latitude and longitude inside the valid ranges, so none were dropped. The WebGL buffer whose vertex count was 4,629 and whose mean radius was 1.008 (the radius the code uses for stations) contained 4,629 points. Index by index against that response, the largest absolute latitude error was 0.0000023 degree and the largest longitude error was 0.0000028 degree. Mismatches beyond 0.01 degree: 0.

The page does not show a station’s name, status, or altitude. Clicking the globe did not open a station panel. The text `Hackerspace` was not in the document. The only status encoding in the code is point color (`Online` versus any other status). That color buffer was not compared vertex by vertex in this run, because there is no control that reveals a station’s fields.

## Artifacts

- `/opt/cursor/artifacts/acceptance/measurements.json` — frame times, long tasks, and the on-screen samples
- `/opt/cursor/artifacts/acceptance/stations.json` — station buffer comparison
- `/opt/cursor/artifacts/acceptance/01-before-starlink.png`
- `/opt/cursor/artifacts/acceptance/02-starlink-full.png`
- `/opt/cursor/artifacts/acceptance/03-starlink-after-interact.png`
- `/opt/cursor/artifacts/acceptance/04-back-to-now.png`
- `/opt/cursor/artifacts/acceptance/05-stations.png`
- `/opt/cursor/artifacts/acceptance/07-stations-measured.png`
