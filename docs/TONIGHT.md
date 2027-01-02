# Tonight’s sky

On the globe toolbar, open **Tonight’s sky**. Choose an observing city, then look at the popular targets (ISS, Tiangong and Hubble when loaded) or search names and full NORAD IDs in the loaded catalog. The existing pass panel also has a shortcut for the selected satellite. “Preview on globe” positions the simulation at the predicted highest point, not real time. Use the existing **Now** button to return to real time.

The planner searches the remainder of the selected city's 18:00–06:00 civil-time interval with a 10° minimum elevation. City time zones include DST and fractional offsets; the planner asks for a city if no time zone is known. Cards show the peak local time, compass direction and elevation. The default lighting filter tests whether the satellite is sunlit at its highest point while the observer is in civil twilight or darker. It does not consider clouds, obstacles, light pollution or the brightness of the spacecraft, and is not a prediction of naked-eye visibility. Element epochs older than 72 hours are flagged. Calendar export is available only for passes with a known start and end that have not started.

The local city file resolves city presets and names without sending location to a third-party geocoder. The last chosen city is stored in browser storage for this guide; no location prompt is needed. The catalog and prediction support the existing bundled-data fallback.

Run the production smoke test with `CHROME_PATH=/path/to/chromium BASE_URL=http://127.0.0.1:4173/ node scripts/tonight-check.mjs`. Browser checks use the repository’s archived elements and a fixed UTC clock, not a real-time observing recommendation.

## Sky path for a pass

Open **Sky path** under an individual pass. The polar plot keeps north up and east right, with the horizon at the rim and zenith at the center. The dot, amber peak and square mark the plotted beginning, highest point and end; the arrow points in time order. Each row below the plot includes the observing city's local time, direction and elevation. The dashed reference ring is the 10° cutoff.

The guide samples each pass on demand, with the same orbital elements used to forecast it. The route starts no earlier than the current time or the selected observing window, so dates already elapsed are not presented as instructions. The sampled route may be clipped, and a clipped chart endpoint is not described as a 10° crossing. Solid segments require both adjacent calculated samples to be sunlit while the site is dark; dashed segments do not pass that test. They do not encode weather or obstacles, and missing samples are not joined across gaps. The chart does not read the device compass.

## Field guide and rehearsal

Choose **Field guide** on a pass. It opens a dedicated view over the observing list. **Follow now** uses the device clock. Before the pass it shows the starting direction and countdown; during the pass it calculates the current predicted bearing and elevation from the same elements used for the forecast; after the pass it clears the live pointer. This is a prediction for the selected city, not a live sky measurement. If the elements are over 72 hours old, it warns that timing and angles are approximate.

**Rehearse** uses its own timeline and optional 60× playback while leaving the globe’s timeline and the real-time guide unchanged. **Dim night view** changes only the guide palette; it does not change device brightness. An observer who already knows their facing direction can choose N/E/S/W to see how far to turn. This is manual, does not track turns or read orientation sensors, and does not request device location or camera access. Under the hood the guide removes its timer on close and returns keyboard focus to the originating pass.

For production checks, use the same server and Chromium as above with `node scripts/field-guide-check.mjs`.

## Optional cloud estimates

Choose a named city, then select **Check cloud forecast** to request hourly total cloud cover from [Open-Meteo](https://open-meteo.com/). No forecast is sent or requested on app startup, city selection or opening a guide. This sends the selected city centre rounded to two decimal places, not GPS, a street address, a satellite ID, or a user identifier. If the main app is using coordinates or device location rather than a named city, the cloud button is unavailable. The browser omits credentials and the referrer. Data are cached in memory per city for 30 minutes; changing city never silently fetches the next forecast.

Pass cards use the nearest model hour to culmination within ±30 minutes and show that hour in the selected city's time zone. Field guide cards use their live or rehearsal clock. Null values and coverage gaps are never treated as clear skies. **Least cloud first** sorts after a forecast is loaded and places unknowns last. Cloud cover is an hourly estimate for the location's model grid. It does not describe clouds in a particular direction, current conditions, or the spacecraft's visibility. Without a response, predictions, charts and the field guide still work.

Weather data by [Open-Meteo](https://open-meteo.com/en/docs) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The public API option uses the provider's [non-commercial free service](https://open-meteo.com/en/terms); no paid endpoint or API key is used by this feature.

## Save a pass and recheck it before observing

Choose **Save pass** from a result. Open **Observing list** from the globe toolbar or at the top of Tonight’s sky. The toolbar shortcut opens saved passes without choosing the city or searching for the satellite again. When the list has no upcoming passes, **Find passes in Tonight’s sky** takes you to the planner. Entries include the satellite, selected site and original timing estimate. They are kept only in the current browser’s local storage (up to 40); there is no cross-device sync, automatic notification, or external service call for saving. Saving the same target, site and nearby predicted pass again opens the existing list instead of duplicating it.

**Recheck & open guide** runs a new prediction for the stored site and NORAD ID using the best elements currently available in the app. It only considers passes near the original time, requires model estimates for both threshold crossings, and does not choose a later unrelated orbit. The guide shows the saved peak and the updated estimate separately; rechecking never changes a calendar file or the saved snapshot. If no updated prediction matches, the original record remains visible without opening a misleading guide. For entries whose pass has started, you can record **Saw it** or **Did not see it**; clearing an outcome leaves the original estimate intact. Removal is confirmed in the list.

For browser coverage of storage/reopening, rechecks and history, see `scripts/observing-list-check.mjs`.

## Offline observing card

From **Field guide → Offline card**, download a 1080 × 1440 PNG or, on supported browsers, invoke the device share sheet to save or share it. The PNG includes the computed sky path, local date and timezone, and the start/peak/end viewing direction and elevation. It labels older element data and identifies itself as a prediction snapshot. It does not contain precise observer coordinates: a locally matched public city name may be printed, while custom and address-based positions are labeled generically. The file is generated in the browser and can be opened without the app or Internet access. It does not update later.

The card opens before preparing the image, with a rendering status and a back button. While the card stays open, returning to a previously rendered palette reuses the exact same PNG rather than regenerating it. Closing clears that session’s image cache and cancels any draw that has not started. The file is prepared before the share button is enabled. Where the browser cannot share an image file, use **Download PNG**. The optional native action uses the [Web Share API](https://w3c.github.io/web-share/) and the device’s own destination picker. Canceling the share sheet does not send the image or start a download.

## Run the full browser check

Run `npm run check:observing` from the repository. Set `CHROME_PATH` to an existing Chromium executable, or install Chromium once with `npx playwright-core install chromium`. The command builds the production app, starts a temporary server on an available loopback port, and checks Tonight’s sky, mocked weather, field guidance, the saved-list shortcut, and offline PNG export. It reports the failing script and stops with a nonzero exit code; it shuts down the server on both success and failure. It does not push code, upload a release, or use live forecasts. Phone-size tests use Chromium’s touch emulation; they do not exercise the native iOS share sheet.
