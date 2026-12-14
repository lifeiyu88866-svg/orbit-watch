# Tonight’s sky

On the globe toolbar, open **Tonight’s sky**. Choose an observing city, then look at the popular targets (ISS, Tiangong and Hubble when loaded) or search names and full NORAD IDs in the loaded catalog. The existing pass panel also has a shortcut for the selected satellite. “Preview on globe” positions the simulation at the predicted highest point, not real time. Use the existing **Now** button to return to real time.

The planner searches the remainder of the selected city's 18:00–06:00 civil-time interval with a 10° minimum elevation. City time zones include DST and fractional offsets; the planner asks for a city if no time zone is known. Cards show the peak local time, compass direction and elevation. The default lighting filter tests whether the satellite is sunlit at its highest point while the observer is in civil twilight or darker. It does not consider clouds, obstacles, light pollution or the brightness of the spacecraft, and is not a prediction of naked-eye visibility. Element epochs older than 72 hours are flagged. Calendar export is available only for passes with a known start and end that have not started.

The local city file resolves city presets and names without sending location to a third-party geocoder. The last chosen city is stored in browser storage for this guide; no location prompt is needed. The catalog and prediction support the existing bundled-data fallback.

Run the production smoke test with `CHROME_PATH=/path/to/chromium BASE_URL=http://127.0.0.1:4173/ node scripts/tonight-check.mjs`. Browser checks use the repository’s archived elements and a fixed UTC clock, not a real-time observing recommendation.
