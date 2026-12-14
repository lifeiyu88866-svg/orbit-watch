# Solar system atlas

The **Solar system** button in the globe toolbar opens a 3D view of the Sun and the eight major planets. The existing Earth–Moon view is separate and linked from the Earth close-up. The Atlas uses the same simulation time as the globe: stepping a day or 30 days updates the rest of the app, and returning to now restores its live clock. All models are local assets; there is no paid imagery/API dependency.

## Coordinate and scale conventions

- [Astronomy Engine](https://github.com/cosinekitty/astronomy) computes heliocentric positions with the Sun at the origin, rotated from equatorial J2000 into the fixed J2000 ecliptic. Scene +Y is ecliptic north. Line paths sample one approximate sidereal period and are recalculated after large date jumps. Neither paths nor positions represent live telemetry.
- **Easy-to-read spacing** compresses outward distances while preserving the direction from the Sun. **Linear distance (AU)** uses unmodified orbital distances. **Both modes enlarge the body markers** to keep the planets visible. The selected body's distance is the instantaneous heliocentric distance, not the semi-major axis.
- Close-ups use procedurally generated ellipsoids based on the [NASA/JPL planetary physical parameters](https://ssd.jpl.nasa.gov/planets/phys_par.html) and [NASA fact sheets](https://nssdc.gsfc.nasa.gov/planetary/factsheet/). Every object is framed separately. Axial tilt is shown against the global scene vertical for illustration, without ephemeris-calibrated texture longitudes or real-time weather. Limb tints and thicknesses improve legibility; they are not measurements. Saturn's rendered main ring disc spans approximate radii 66,900–140,220 km. It is not a rendering of the extended or very faint outer ring systems.
- Venus uses the cloud-top view; gaseous planets use cloud textures. The Sun view is the photosphere, not the solar interior. The built-in Earth–Moon view remains the one for their relative diameters, separations, and lunar orientation.
- The normalized GL geometries and limb shaders were made with GPT‑6.3 Astra coding assistance. Sources, physical dimensions and ephemerides are not AI-generated.

## Close-up lighting

- Drag to orbit, pinch or scroll to zoom, or use the large **+ / −** buttons. **Lighting angle** changes the illustrative Sun direction independently of the camera and the simulation clock.
- Earth uses separate day, cloud, night-light, surface-normal and roughness layers. Cloud and city-light patterns are static. The atmosphere fades around the terminator rather than forming an equally bright outline.
- Saturn's planet and main rings cast shadows on one another in the chosen lighting. The render uses an ellipsoid ray test for planet shadows and ring-opacity sampling for ring shadows. [Cassini observations](https://science.nasa.gov/mission/cassini/science/rings/) illustrate these effects; the atlas does not reproduce a particular observation.
- The Sun's modeled photosphere uses illustrative limb darkening. Neptune's texture is color-graded toward the softer blue in [modern Voyager reprocessing](https://www.ox.ac.uk/news/2024-01-05-new-images-reveal-what-neptune-and-uranus-really-look-0), not replaced with a scientific reconstruction. Smooth cloud decks are not embellished with invented craters or storms.

## Textures and rights

Planet textures (Sun, Mercury, Venus clouds, Mars, Jupiter, Saturn, its ring alpha strip, Uranus and Neptune) are by [Solar System Scope / INOVE](https://www.solarsystemscope.com/textures/), distributed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) and obtained from the same files mirrored on [Wikimedia Commons](https://commons.wikimedia.org/wiki/Category:Solar_System_Scope). The images were resized and converted to WebP for the app. Earth reuses Orbit Watch's credited Earth day map. Solar System Scope notes that the palette is tuned for display and that some missing coverage is filled artistically; these are illustrative maps, not raw scientific rasters. Runtime credits are visible in the atlas footer. Individual planetary maps are fetched only when a close-up opens.

The Sun, Mercury, Mars, Jupiter and Saturn use 3072 × 1536 derivatives of the source's 8K textures. The Earth day map is reduced to 4096 × 2048, and its separate [INOVE cloud layer](https://commons.wikimedia.org/wiki/File:Solarsystemscope_texture_8k_earth_clouds.jpg) is converted to a 3072 × 1536 grayscale density map. These assets are loaded on demand and do not add to the orbital view's initial fetches.
