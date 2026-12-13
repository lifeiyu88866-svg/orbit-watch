# ORBIT WATCH 2.1 test report

Measured 2026-12-12 on a 4-core Intel Xeon with 15 GiB RAM. Browser: Google Chrome 157.0.8103.50, headless, 1440×900. WebGL: `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)`. `performance.memory` was not a usable heap figure (the object was empty), so memory is not reported.

## Automated tests

`npx vitest run`: 8 files, 37 tests, all passed. The original 29 tests are included. New coverage is in `tests/retry.test.ts` and `tests/station-detail.test.ts`.

The retry tests check:

- backoff of 1000, 2000, 4000, then 8000 ms
- classification of HTTP 403, timeout, and offline
- a 403 that then succeeds, with the successful list kept
- no network call while offline, then a successful call after the connection returns
- a timeout message and a single wait before the last attempt
- cached failure text versus a hard failure
- a 403 whose body says the GP file has not updated: one request, no extra waits, and the previously stored list returned as cached

Station 1 in `public/data/stations.json` matches the detail fields: Hackerspace.gr 1, id 1, 38.01697 N, 23.73140 E, status from that record, source SatNOGS Network.

## Production build

`npm run build` (`tsc --noEmit` and `vite build`) completed. The Starlink worker is emitted as its own chunk (`dist/assets/shell.worker-*.js`).

## Browser

Live `GROUP=starlink` from this Chrome returned HTTP 403: “GP data has not updated since your last successful download.” The page showed the loading attempt and did not draw a fake constellation. With a previously stored real CelesTrak response (epoch `2026-12-12 09:33:42 UTC`, 11,156 objects) the status became `Starlink 11156/11156 · cached · epoch 2026-12-12 09:33:42 UTC · update 23 ms`.

The worker’s own timer for that full SGP4 pass was 23 ms. A separate Node run of the same `satellite.js` on those 11,156 elements took 118 ms to build the records and 77 ms to propagate them once. Both are the same propagator. The 23 ms figure is the browser worker’s timer, not the Node timer.

Frame times, same method as the 2.0 check (animation-frame gaps, nearest-rank percentiles):

| Window | 2.0 | 2.1 |
| --- | --- | --- |
| Idle before Starlink | mean 40.89 ms, 24.5 fps, max 66.7 ms | mean 39.17 ms, 25.5 fps, max 66.7 ms |
| Drag before Starlink | mean 41.29 ms, 24.2 fps, max 66.6 ms | mean 39.53 ms, 25.3 fps, max 50.1 ms |
| Idle with 11,156 shown | mean 50.38 ms, 19.9 fps, max 100 ms | mean 48.59 ms, 20.6 fps, max 66.8 ms |
| Drag with 11,156 shown | mean 46.85 ms, 21.3 fps, max 66.7 ms | mean 50.95 ms, 19.6 fps, max 83.4 ms |
| Time for one full constellation pass | about 2.3 s (11,156 / 240 per frame / 19.9 fps) | 23 ms reported by the worker |

No frame gap over 100 ms was recorded in the 2.1 windows above. Frame rate on this software renderer stays near 20 fps with the constellation up. The gain is that one accurate pass finishes in the worker instead of being spread across about two seconds of main-thread batches. Drag was not smoother than 2.0 on this machine (mean 50.95 ms versus 46.85 ms).

InstancedMesh was not adopted. The markers stay one `THREE.Points` draw. Replacing that with 11,156 instance matrices would move more work back onto the main thread.

The station card opened from the list showed Hackerspace.gr 1, id 1, latitude 38.01697, longitude 23.73140, status Offline, source SatNOGS Network, retrieval time 2026-12-12 17:10:01 UTC, and the stations API URL. That click also calls the globe focus for that latitude and longitude.

## Limits

This Chrome profile could not download a fresh Starlink file during the run, because CelesTrak answered 403 that the group had not changed. A browser with an empty cache shows the failure text and draws no Starlink until a download succeeds or a stored copy exists. SwiftShader at this resolution does not reach 60 fps either before or after the change.
