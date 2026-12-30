# Solar system atlas

The **Solar system** button in the globe toolbar opens a 3D view of the Sun and the eight major planets. The existing Earth–Moon view is separate and linked from the Earth close-up. The Atlas uses the same simulation time as the globe: stepping a day or 30 days updates the rest of the app, and returning to now restores its live clock. All models are local assets; there is no paid imagery/API dependency.

## Coordinate and scale conventions

- [Astronomy Engine](https://github.com/cosinekitty/astronomy) computes heliocentric positions with the Sun at the origin, rotated from equatorial J2000 into the fixed J2000 ecliptic. Scene +Y is ecliptic north. Line paths sample one approximate sidereal period and are recalculated after large date jumps. Neither paths nor positions represent live telemetry.
- **Easy-to-read spacing** compresses outward distances while preserving the direction from the Sun. **Linear distance (AU)** uses unmodified orbital distances. **Both modes enlarge the body markers** to keep the planets visible. The selected body's distance is the instantaneous heliocentric distance, not the semi-major axis.
- Close-ups use procedurally generated ellipsoids based on the [NASA/JPL planetary physical parameters](https://ssd.jpl.nasa.gov/planets/phys_par.html) and [NASA fact sheets](https://nssdc.gsfc.nasa.gov/planetary/factsheet/). Every object is framed separately. Axial tilt is shown against the global scene vertical for illustration, without ephemeris-calibrated texture longitudes or real-time weather. Limb tints and thicknesses improve legibility; they are not measurements. Saturn's ring mesh spans approximate radii 66,900–140,220 km, including transparent margins. It is not a rendering of the extended or very faint outer ring systems.
- Venus uses the cloud-top view; gaseous planets use cloud textures. The Sun view is the photosphere, not the solar interior. The built-in Earth–Moon view remains the one for their relative diameters, separations, and lunar orientation.
- The normalized GL geometries and limb shaders were made with GPT‑6.3 Astra coding assistance. Sources, physical dimensions and ephemerides are not AI-generated.

## Pluto–Charon barycenter

Select Pluto and expand the diagram in either mode. [NASA](https://science.nasa.gov/resource/charon-discovery-image/) describes the common center and ~6.387-day period. The schematic looks along the fitted orbit normal toward Pluto system barycenter (9). Right points toward Charon at 2026-01-01 00:00 UTC, up a quarter turn later. Both tracks share 200 km per SVG unit. Only markers are enlarged. The 3D center separation is the norm of Charon minus Pluto, nearly 19,596 km and constant in this circular approximation. No change to the Sun-centered overview.

[JPL Horizons](https://ssd-api.jpl.nasa.gov/doc/horizons.html) plu060_merged, COMMAND=999 and 901 separately, CENTER=500@9, EPHEM_TYPE=VECTORS, VEC_TABLE=1, VEC_CORR=NONE, REF_PLANE=FRAME, REF_SYSTEM=ICRF, OUT_UNITS=KM-S, TIME_TYPE=UT, CSV_FORMAT=YES. UT labels here are UTC. Horizons handles conversion from TDB. Use START_TIME=2026-01-01, STOP_TIME=2027-01-01, STEP_SIZE='1 d', excluding both endpoints.

Fit Charon minus Pluto XYZ by least squares on cos and sin of 2π times elapsed UTC days divided by 6.387222 (Horizons 901 period). Normalize the cosine vector, remove its component from the sine vector and normalize the remainder. Average each body's signed projection on this rotating unit vector. Round axes to eight decimals and radii to 0.01 km for storage.

Verify separately with STEP_SIZE='6 h' at 06, 12 and 18 UTC each day, plus Jan 1 midnight and a separate start at Dec 31 23:59:59.999. Across 1,097 withheld epochs, maximum absolute differences rounded up in km were 0.897 for Pluto XYZ, 5.801 for Charon XYZ (vector norms), and 3.163 for separation. These are sampled residuals. See `tests/charon.test.ts` for fixed vectors. The diagram is unavailable outside 2026 UTC.

## Europa orbit inset

Select Jupiter and expand Europa above the shared UTC controls. [NASA Science](https://science.nasa.gov/jupiter/jupiter-moons/europa/europa-facts/) gives roughly 671,000 km orbital distance, 3,100 km diameter and 3.5 days per orbit. The inset uses Astronomy Engine 2.1.19 `JupiterMoons` (L1 model), relative to Jupiter's center. EQJ is Earth-equatorial J2000. Convert AU with `KM_PER_AU`. Supply TT as UTC + 69.184 s for 2020–2035, holding TAI−UTC at 37 s into the future like Horizons UT~. Later leap seconds could change this.

Looking from +Z, +X points right and +Y up. Both axes use 8,000 km per SVG unit, independent of solar spacing. The path samples 3.55 days within the tested interval. Only marker sizes are exaggerated. The numeric distance includes Z. No light-time, sky visibility or event prediction.

[Horizons](https://ssd-api.jpl.nasa.gov/doc/horizons.html) check using jup365_merged, COMMAND=502, CENTER=500@599, EPHEM_TYPE=VECTORS, VEC_TABLE=1, VEC_CORR=NONE, REF_PLANE=FRAME, REF_SYSTEM=ICRF, OUT_UNITS=KM-S, TIME_TYPE=UT, CSV_FORMAT=YES, START_TIME=2020-01-01, STOP_TIME=2036-01-01, STEP_SIZE='6 h'. ICRF closely aligns with EQJ. Horizons handles UTC to TDB. Across 23,376 in-range samples, largest 3D vector difference 223.18 km and largest radial difference 89.76 km (rounded up). These are checkpoint differences, not uncertainty bounds. Expected XYZ in `tests/europa.test.ts` includes a separate query starting at 2035-12-31 23:59:59.999 UTC.

## Comet 67P/Churyumov-Gerasimenko

[NASA Science](https://science.nasa.gov/solar-system/comets/67p-churyumov-gerasimenko/) describes ESA's Rosetta and Philae visit. [JPL SBDB](https://ssd-api.jpl.nasa.gov/sbdb.api?sstr=67P&phys-par=true&full-prec=true) gives a 3.4 km effective diameter and a 2353.076 day osculating period at JD 2457305.5 TDB. The pink line samples 2024–2030 UTC every two days plus the final millisecond. It stays open even where successive passes nearly overlap. No extrapolation, fixed repeat or live tracking.

Reproduce the 53 rows in `src/orbit/comet67p.ts` with the [Horizons API](https://ssd-api.jpl.nasa.gov/doc/horizons.html). Check record 90000703, solution K284/1 (2026-09-04), Sun center DE441. Use format=text, COMMAND=90000703, CENTER=500@10, EPHEM_TYPE=VECTORS, REF_PLANE=ECLIPTIC, REF_SYSTEM=ICRF, VEC_CORR=NONE, OUT_UNITS=AU-D, CSV_FORMAT=YES, VEC_TABLE=2, TIME_TYPE=TDB, START_TIME=2023-01-01, STOP_TIME=2032-01-01, STEP_SIZE='1 d'. SHA-256 of the CSV rows between the SOE/EOE lines including final LF is `e57fff21dad63197246da49c04cdac3ac63adcc47aa1d4b97f145d32a20e6dc1`. For each first-column day offset, take that zero-based CSV row and round its geometric XYZ to six decimals. Extra dates pad the interpolator. UTC + 69.184 seconds approximates TDB, assuming unchanged leap seconds per Horizons UT~.

A separate TIME_TYPE=UT query every 6 h from 2024-01-01 to 2031-01-01 (exclusive), plus 15-minute checks for 2028-03-20 to 05-01 and 2030-05-13 to 05-24, gave a largest sampled 3D difference of 0.000009774 AU rounded up. This compares interpolation to the same solution. Future outgassing and orbit revisions can change predictions.

## Close-up lighting

- Drag to orbit, pinch or scroll to zoom, or use the large **+ / −** buttons. **Lighting angle** changes the illustrative Sun direction independently of the camera and the simulation clock.
- Earth uses separate day, cloud, night-light, surface-normal and roughness layers. Cloud and city-light patterns are static. The atmosphere fades around the terminator rather than forming an equally bright outline.
- Saturn's planet and main rings cast shadows on one another in the chosen lighting. The render uses an ellipsoid ray test for planet shadows and ring-opacity sampling for ring shadows. [Cassini observations](https://science.nasa.gov/mission/cassini/science/rings/) illustrate these effects; the atlas does not reproduce a particular observation.
- The Sun's modeled photosphere uses illustrative limb darkening. Neptune's texture is color-graded toward the softer blue in [modern Voyager reprocessing](https://www.ox.ac.uk/news/2024-01-05-new-images-reveal-what-neptune-and-uranus-really-look-0), not replaced with a scientific reconstruction. Smooth cloud decks are not embellished with invented craters or storms.

## Textures and rights

Planet textures (Sun, Mercury, Venus clouds, Mars, Jupiter, Saturn, its fallback ring strip, Uranus and Neptune) are by [Solar System Scope / INOVE](https://www.solarsystemscope.com/textures/), distributed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) and obtained from the same files mirrored on [Wikimedia Commons](https://commons.wikimedia.org/wiki/Category:Solar_System_Scope). The images were resized and converted to WebP for the app. Earth reuses Orbit Watch's credited Earth day map. Solar System Scope notes that the palette is tuned for display and that some missing coverage is filled artistically; these are illustrative maps, not raw scientific rasters. Runtime credits are visible in the atlas footer. Individual planetary maps are fetched only when a close-up opens.

The Sun, Mercury, Mars and Jupiter use 3072 × 1536 derivatives of the source's 8K textures. Saturn retains its 3072 × 1536 cloud map. The [credited Saturn JPEG](https://commons.wikimedia.org/wiki/File:Solarsystemscope_texture_8k_saturn.jpg) measures 4096 × 2048 despite the 8K filename. The Earth day map is reduced to 4096 × 2048, and its separate [INOVE cloud layer](https://commons.wikimedia.org/wiki/File:Solarsystemscope_texture_8k_earth_clouds.jpg) is converted to a 3072 × 1536 grayscale density map. These assets are loaded on demand and do not add to the orbital view's initial fetches.

## Callisto surface

Jupiter → Moon close-ups → Callisto loads a local historical grayscale mosaic on a sphere of [JPL mean radius](https://ssd.jpl.nasa.gov/sats/phys_par/) 2,410.30 km. The lighting is baked in. Detail and exposure vary. Smooth angular patches near the poles, especially in the south, are gaps in surface detail retained from the sheet. No gap filling, sharpening, relief or live imagery.

Source — IAU Working Group for Planetary System Nomenclature, [Gazetteer of Planetary Nomenclature](https://planetarynames.wr.usgs.gov/Page/Images), USGS Astrogeology, [public domain](https://planetarynames.wr.usgs.gov/Page/FAQ). The Controlled Photomosaic Map of Callisto separates labels and grid from the JPEGs. Object 44 is the north-up 5961 × 2309 Mercator strip (±57°, 0° centered, west longitude decreasing rightwards). The 1956 × 1956 polar stereographic caps reach 55°. Object 43 is north with 0° down, 42 south with 0° up. Both put 90°W left.

At ±56° the strip and cap intensities correlate at 0.970 north and 0.985 south after averaging four samples per output longitude. Blend the overlapping images linearly from 55.5° to 56.5° in each hemisphere to reduce the exposure step. Use 4 × 4 bilinear samples per equirectangular pixel, east right, 180° seam. [Valhalla](https://planetarynames.wr.usgs.gov/Feature/6284) (14.70°N, 56.00°W) lies near (2053,908) on the strip and (705,428) on the WebP from top left. Reset centers the bright multi-ring basin.

Use the offline environment listed under Ganymede. The script checks the 946,928-byte PDF against SHA-256 `19be1e73f153c8eb11c8f03a3a77f1bce4101a69fb3325fd1f8a210e8d4fff91`.

```sh
curl -fsSL https://asc-planetarynames-data.s3.us-west-2.amazonaws.com/callisto_comp.pdf -o callisto_comp.pdf
python3 scripts/build-ganymede.py callisto_comp.pdf
# public/textures/solar/callisto.webp, 2048 × 1024, 500380 bytes
# SHA-256 4e9b78fade25e29038b41b2e307e8fb4ce949a63572881e91d37f0a107277ae4
```

## Io surface

Choose Jupiter → Io close-up to load the local color mosaic. The sphere uses the [JPL mean radius](https://ssd.jpl.nasa.gov/sats/phys_par/) of 1,821.49 km. The historical colors and lighting belong to the source. Detail varies by region, with no uniform resolution or natural-color claim, modeled relief or live illumination.

Source — IAU Working Group for Planetary System Nomenclature, [Gazetteer of Planetary Nomenclature, Io](https://planetarynames.wr.usgs.gov/Page/Images), USGS Astrogeology, [public domain](https://planetarynames.wr.usgs.gov/Page/FAQ). Only the RGB JPEGs in objects 36–38 are sampled. The grid and names are separate. The converter below checks the 1,163,041-byte PDF (SHA-256 `4e4e77074e944608713c276f3ca3dedb9d1d081364261ef91090d16687e8ea3f`).

The printed west longitudes decrease to the right. The north-up 4506 × 1745 Mercator strip spans ±57° with 0° at center. The 1480 × 1480 stereographic caps reach 55°, with 0° down in the north and up in the south, 90°W left in both. At the ±56° joins, mean RGB intensity sampled every 0.25° correlates at 0.998 north and 0.992 south. As for Ganymede, average 4 × 4 bilinear samples per equirectangular pixel, east right, seam at 180°, no gap filling. [Loki Patera](https://planetarynames.wr.usgs.gov/Feature/3459) at 12.97°N, 308.80°W (51.20°E) matches the light island inside the dark horseshoe near pixel (1315,438) from top left, above right of the 45°E reset center.

Use the same offline environment as Ganymede below. The PDF digest selects the output.

```sh
curl -fsSL https://asc-planetarynames-data.s3.us-west-2.amazonaws.com/io_comp_color.pdf -o io_comp_color.pdf
python3 scripts/build-ganymede.py io_comp_color.pdf
# public/textures/solar/io.webp, 2048 × 1024, 360762 bytes
# SHA-256 9f7fe9e9e48bbc3ca1a695e3c904d5cd4e46d1824783217702dd805161a345f8
```

## Ganymede surface

Choose Jupiter → Ganymede close-up in the details panel. Only that action loads the local WebP. The reference sphere uses the [NASA/JPL mean radius](https://ssd.jpl.nasa.gov/sats/phys_par/) of 2,631.2 km. The map retains its original lighting, varying detail and black polar gaps. UTC only dates the export. The view has no relief, simulated orbital position or independent share hash.

Source — International Astronomical Union Working Group for Planetary System Nomenclature, [Gazetteer of Planetary Nomenclature, Ganymede](https://planetarynames.wr.usgs.gov/Page/Images), hosted by USGS Astrogeology. The [Gazetteer FAQ](https://planetarynames.wr.usgs.gov/Page/FAQ) explicitly places the imagery in the public domain. Only the three unlabeled grayscale JPEG streams (objects 32–34) of the 2016 sheet are used. The PDF does not identify individual camera frames. No equivalence to the separate 1 km GeoTIFF or uniform ground resolution is assumed.

The sheet's graticule runs 180°W → 0° → 180°E, north up. The 3257 × 1261 strip spans ±57° in spherical Mercator. Both 1070 × 1070 caps use polar stereographic with a 55° rim, 0° down at north and up at south. Independent samples every 0.25° at 56° latitude correlate with the strip at 0.988 north and 0.990 south. Switch there, averaging 4 × 4 bilinear samples in each equirectangular output pixel. Keep the ±180° seam, increasing east to the right. [Tros](https://planetarynames.wr.usgs.gov/Feature/6091) (11.14°N, 27.26°W) lies at approximately (868,448) from the top left, above right on the 45°W reset view. This is a visual reference for the mosaic.

Rebuild on Linux x86-64 with Python 3.12.14, NumPy 2.3.5, Pillow 13.0.0, libjpeg-turbo 3.2.0 and libwebp 1.6.0. These are offline tools only. The script checks the 1,791,838-byte PDF against SHA-256 `240fdb41e32b8be10f82886b910af4ae80fd393052080c2cfd092c3b869e6b52`.

```sh
curl -fsSL https://asc-planetarynames-data.s3.us-west-2.amazonaws.com/gany_15ppi.pdf -o gany_15ppi.pdf
python3 scripts/build-ganymede.py gany_15ppi.pdf
# public/textures/solar/ganymede.webp, 2048 × 1024, 460528 bytes
# SHA-256 02a8a4e2c27a3ef0871c5a4d25ff0726516afa7c3c3e17848b69f2bf7b361e49
```

## Europa surface

Choose Jupiter → Europa’s orbit → Explore Europa’s surface. The moon has no heliocentric chip or share hash. UTC moves the inset marker while the map stays fixed. Back returns to the originating Jupiter mode.

Source: USGS Astrogeology Science Center, Europa, [IAU WGPSN Gazetteer of Planetary Nomenclature](https://planetarynames.wr.usgs.gov/Page/Images), [public domain](https://planetarynames.wr.usgs.gov/Page/FAQ). Only the three grayscale image streams from the 2007 PDF are used. [NASA](https://science.nasa.gov/missions/europa-clipper/europa-clipper-resources/europa-hemispherical-globes/) describes the Galileo/Voyager mapping and variable detail. The Gazetteer sheet lacks frame-level provenance. No equivalence to the 500 m GeoTIFF is assumed.

The graticule runs 360°W to 0°W left to right. Output runs 0–360°E, north up, centered at 180°. Use spherical Mercator (±57°) through ±56° and polar stereographic beyond (rim at 55°, 0°W down north and up south). Sample pixel centers bilinearly, retaining the flat gray polar gaps. No sharpening, terrain or relighting. Across 55.15–56.85° the strips correlate at 0.96 north and 0.95 south. [Pwyll](https://planetarynames.wr.usgs.gov/Feature/Pwyll), 271.4°W, 25.2°S, maps near (630,819), below left on reset.

Once the map loads, choose Pwyll to see a dark center surrounded by bright rays, or [Cilix](https://planetarynames.wr.usgs.gov/Feature/Cilix) (181.9°W, 2.6°N) for a small bright center near (1266,621). Both buttons center the Gazetteer coordinates at the same zoom. The map resolves only a few pixels across Cilix. Home restores the initial framing.

Rebuild from the repository root with Linux x86-64, Python 3.12.14, NumPy 2.3.5, Pillow 13.0.0, libjpeg-turbo 3.2.0 and libwebp 1.6.0. The pinned PDF is 1,656,849 bytes. Output is 1,012,604 bytes, SHA-256 `3232b78eaab666dc3d247e7412672881aabb63fe635eb94f719c96327c08c091`.

```python
import io, hashlib, subprocess, pathlib
import numpy as np
from PIL import Image
pdf = subprocess.check_output(['curl','-fsSL','https://asc-planetarynames-data.s3.us-west-2.amazonaws.com/europa_comp.pdf'])
assert hashlib.sha256(pdf).hexdigest() == '30660bceb4c1c958f28b552354f0f0f10df44a9aa97039edb2d7054e0a1b60fe'
def read(start, size):
    return np.asarray(Image.open(io.BytesIO(pdf[start:start+size])), dtype=float)
n, s, m = read(2484,71743), read(74454,85123), read(159806,307873)
def sample(a, x, y):
    i, j = np.floor(x).astype(int), np.floor(y).astype(int)
    t, u = x-i, y-j
    def row(k):
        return a[k,i]*(1-t) + a[k,(i+1)%a.shape[1]]*t
    return row(j)*(1-u) + row(j+1)*u
w = 2560
lon = (np.arange(w)+.5)*2*np.pi/w
def project(lat, polar):
    if not polar:
        return sample(m, lon*2576/(2*np.pi)-.5, 498.5-np.arcsinh(np.tan(lat))*2576/(2*np.pi))
    a = n if lat > 0 else s
    r = np.tan(np.pi/4-abs(lat)/2)/np.tan(np.deg2rad(17.5))
    return sample(a, 422.5+423*r*np.sin(lon), (len(a)*(1+np.sign(lat)*r*np.cos(lon))-1)/2)
latitudes = np.pi/2-(np.arange(w//2)+.5)*2*np.pi/w
pixels = [project(b, abs(b)>np.deg2rad(56)) for b in latitudes]
out = pathlib.Path('public/textures/solar/europa.webp')
Image.fromarray(np.rint(pixels).astype('uint8')).save(out, quality=94, method=6)
print(out.stat().st_size, hashlib.sha256(out.read_bytes()).hexdigest())
```

## Miranda

Uranus → Miranda close-up. Voyager 2, NASA/JPL, USGS I-1920, *The Southern Hemisphere of Miranda*, left controlled photomosaic only. [Gazetteer index](https://planetarynames.wr.usgs.gov/Page/Images) and [public domain terms](https://planetarynames.wr.usgs.gov/Page/FAQ). The right-hand drawing serves only to identify features. [JPL](https://ssd.jpl.nasa.gov/sats/phys_par/) gives a 235.8 km mean radius for our sphere.

Image scale varies. Match sheet frames 1577, 1581, 1699, 1702, 1705, 1708, 1714 and 1717 (U2-001) to the [PDS index](https://pds-imaging.jpl.nasa.gov/data/voyager/vg_0003/index/imgindex.tab). On 1986-01-24 at 15:01:33 to 16:53:33 UTC, JPL Horizons geometric ranges (-32 from 500@705) span 146,937 to 30,375 km. The [narrow camera](https://naif.jpl.nasa.gov/pub/naif/VOYAGER/kernels/ik/vg2_issna_v02.ti) samples 0.424° across 800 pixels, roughly 0.28–1.36 km/pixel at those ranges. Foreshortening, print and scanning limit actual detail.

South polar stereographic on the sheet's 482 km diameter sphere. Relative to the equator, radii at 30°S and 60°S are 0.57735 and 0.26795. Fit the scanned grid about pixel (1563.7,1693.1) with east increasing clockwise from 0° up to 90° right. Output texel centers run west to east from −180° and north to south from +90°. Clip inside the photo edge. Exclude lines, ticks and numerals before averaging 5×5 scan pixels (9×9 if fewer than eight survive). Blue-gray marks excluded coverage and empty footprints including printed labels. No height or lighting model.

Visual checks in the 6166×3668 scan, zero-based from upper left. [Alonso](https://planetarynames.wr.usgs.gov/Feature/200) (44°S 352.6°E) near (1477,1099) maps to 41.3°S 351.8°E. [Stephano](https://planetarynames.wr.usgs.gov/Feature/5699) (41.1°S 234.1°E) near (1043,2043) maps to 39.5°S 236.0°E. Preserve the historical offsets. Reset looks toward 55°S 300°E, with Alonso on the right and Stephano on the left. The PNG test samples their lit and shadowed sides.

Rebuild from the repo root using Linux x86-64, Poppler 25.03.0, Python 3.12.14, NumPy 2.3.5, Pillow 13.0.0, libjpeg-turbo 3.2.0 and libwebp 1.6.0.

```sh
d=$(mktemp -d)
curl -fsSL https://asc-planetarynames-data.s3.us-west-2.amazonaws.com/miranda_I-1920_300dpi.pdf -o "$d/map.pdf"
echo "7b50f3ed3e50c6b9647f26023621efecba691744b2b019c0c22c7a50307cd5a8  $d/map.pdf" | sha256sum -c -
pdfimages -j "$d/map.pdf" "$d/map"
python3 scripts/prepare-miranda.py "$d/map-000.jpg"
echo '72f2f192609e4ec94620b7884d85dbb80bff5d686e3bfcedf70fb8876881e375  public/textures/solar/miranda.webp' | sha256sum -c -
```

## Triton

Neptune → Triton close-up. [PIA18668](https://science.nasa.gov/photojournal/map-of-triton/), NASA/JPL-Caltech/Lunar & Planetary Institute, Paul Schenk (2014). The orange, green and blue Voyager 2 data from 1989 have enhanced contrast. The source grid samples 600 m/pixel, with variable regional detail. [JPL image policy](https://www.jpl.nasa.gov/jpl-image-use-policy/) applies to this [JPL release](https://www.jpl.nasa.gov/images/pia18668-map-of-triton/). Credit the source without implying endorsement.

The TIFF lacks georeferencing and a mask. Its evenly spaced 30° graticule and [IAU/USGS named features](https://asc-planetarynames-data.s3.us-west-2.amazonaws.com/Triton_Nomenclature.pdf) establish a simple cylindrical map, north up, east right. For pixel centers use E = 360(x+0.5)/14138 − 180, N = 90 − 180(y+0.5)/7069, directly matching the sphere UVs. Use a [1352.6 km sphere](https://ssd.jpl.nasa.gov/sats/phys_par/). This is visual registration, with no claim of a precise datum.

Check against the labeled orthographic reference (15°E, 18°N per its legend). [Namazu](https://planetarynames.wr.usgs.gov/Feature/4125) (25.5°S 14°E, initial sight line) is near (7619,4536), [Doro](https://planetarynames.wr.usgs.gov/Feature/1583) (27.5°S 31.7°E) and [Viviane](https://planetarynames.wr.usgs.gov/Feature/6418) (31°S 36.5°E) lie progressively southeast. Local patterns differ in registration by roughly 1° between mosaics. Do not shift the map.

Rebuild at repo root on Linux x86-64, Python 3.12.14, NumPy 2.3.5, Pillow 13.0.0, libwebp 1.6.0. Average RGB samples whose centers fall in each texel, excluding measured grid lines and frame. Blank northern pixels have luma up to 2 away from the grid. Conservatively mark a texel blue-gray if any non-grid sample has luma ≤4. No inpainting or relief.

```python
import subprocess, tempfile
from pathlib import Path
from hashlib import sha256
import numpy as np
from PIL import Image
tmp = tempfile.TemporaryDirectory()
p = Path(tmp.name) / 'PIA18668.tif'
url = 'https://assets.science.nasa.gov/content/dam/science/psd/photojournal/pia/pia18/pia18668/PIA18668.tif'
subprocess.run(['curl', '-fsSL', url, '-o', str(p)], check=True)
assert p.stat().st_size == 299881342 and sha256(p.read_bytes()).hexdigest() == 'b250869205530596a996b233821b403b2a44dd5c0c1432f7a0c2144a9b84aa68'
Image.MAX_IMAGE_PIXELS = 100000000
im = Image.open(p)
assert im.mode == 'RGB' and im.size == (14138, 7069)
grid = np.zeros((7069, 14138), bool)
grid[:, [0,1178,2357,3535,4713,5891,7069,8247,9425,10603,11781,12959,14137]] = True
grid[[0,1178,2356,3535,4713,5891,7068]] = True
grid[:5179,14136] = True
def starts(n, k):
    return np.ceil(np.arange(k) * n / k - .5).astype(int)
x, y = starts(im.width, 4096), starts(im.height, 2048)
def total(a):
    rows = np.add.reduceat(a, y, axis=0, dtype=np.uint16)
    return np.add.reduceat(rows, x, axis=1, dtype=np.uint16)
missing = total((np.array(im.convert('L')) <= 4) & ~grid) > 0
count = total(~grid)
assert count.min() > 0
out = np.empty((2048, 4096, 3), np.uint8)
for j in range(3):
    a = np.array(im.getchannel(j))
    a[grid] = 0
    out[:,:,j] = (total(a) + count//2) // count
out[missing] = (40, 56, 72)
f = Path('public/textures/solar/triton.webp')
Image.fromarray(out).save(f, quality=89, method=6)
assert f.stat().st_size == 526128 and sha256(f.read_bytes()).hexdigest() == 'c3732d9dc651a52da8d08ad424783b393a1948d87105fb207edbff5c553745f5'
```

## Charon

Select Pluto and expand **Pluto–Charon barycenter** in either mode. The surface is independent of the orbit fit's date range. Mean radius 606 km ([JPL](https://ssd.jpl.nasa.gov/sats/phys_par/)). Credit NASA / Johns Hopkins University Applied Physics Laboratory / Southwest Research Institute. See [NASA usage](https://www.nasa.gov/nasa-brand-center/images-and-media/) and [mission policy](https://pluto.jhuapl.edu/Galleries/Usage-Policy.php) for credited educational/informational use without endorsement.

Use only the grayscale Charon Basemap, full Figure 1 of [PIA21860](https://science.nasa.gov/photojournal/charons-surface-in-detail/) (2017 release, July 2015 New Horizons LORRI/MVIC data). The [mission grid](https://pluto.jhuapl.edu/Galleries/Featured-Images/pics/Charon_Basemap_DEM_Grid.jpg) establishes the simple cylindrical registration. North up, east right, 180° at both edges, 0° in the middle. Use the existing sphere UVs directly. [Kubrick Mons](https://planetarynames.wr.usgs.gov/Feature/15736) (3.60°N 30.80°E, reset) and [Revati](https://planetarynames.wr.usgs.gov/Feature/15741) (20.70°N 35.40°E) fall near source pixels (7432,3046) and (7594,2443) from top left. The latter crater is above right. No elevation overlay or relief.

The ~300 m equatorial grid spacing does not imply uniform resolution. The far side is coarser. NASA identifies the black south as unilluminated. The JPEG has no mask band. Mark only the blank first row and the contiguous southern margin blue-gray, allowing for JPEG noise at the edge (last row above 8 per column ranges from 3855 to 4478). Preserve interior shadows.

Rebuild from the repository root on Linux x86-64 with Python 3.12.14, Pillow 13.0.0 (libjpeg-turbo 3.2.0, libwebp 1.6.0).

```python
import hashlib, io, pathlib, subprocess
from PIL import Image, ImageDraw
url = 'https://assets.science.nasa.gov/content/dam/science/psd/photojournal/pia/pia21/pia21860/figures/PIA21860_fig1_full.jpg'
src = subprocess.check_output(['curl', '-fsSL', url])
assert len(src) == 13971504 and hashlib.sha256(src).hexdigest() == '45880a94d2787a408fb461e16059f843155d57db9f0fbca4c3cebd5f7669151d'
im = Image.open(io.BytesIO(src))
assert im.mode == 'L' and im.size == (12693, 6347)
edge = im.crop((0, 3800, im.width, 4500)).point(lambda v: 255 if v > 8 else 0)
rgb = im.convert('RGB')
pen = ImageDraw.Draw(rgb)
gap = (40, 56, 72)
pen.line((0, 0, im.width - 1, 0), fill=gap)
for x in range(im.width):
    y = 3800 + edge.crop((x, 0, x + 1, 700)).getbbox()[3]
    pen.line((x, y, x, im.height - 1), fill=gap)
tex = rgb.resize((4096, 2048), Image.Resampling.LANCZOS)
out = pathlib.Path('public/textures/solar/charon.webp')
tex.save(out, quality=88, method=6)
assert out.stat().st_size == 531656 and hashlib.sha256(out.read_bytes()).hexdigest() == '56966a00279e0e99c46bad49d49ef148f840da21c132c7bbfe77b86210721616'
```

## Pluto

**Pluto → Close-up** uses the grayscale **Pluto Basemap**, full-size Figure 1 of [NASA PIA21861](https://science.nasa.gov/photojournal/plutos-surface-in-detail/). Credit NASA / Johns Hopkins University Applied Physics Laboratory / Southwest Research Institute / Lunar and Planetary Institute. See [NASA imagery guidelines](https://www.nasa.gov/nasa-brand-center/images-and-media/) for informational use and attribution. The [mission release](https://pluto.jhuapl.edu/Galleries/Featured-Images/image.php?gallery_id=2&image_id=507) documents the July 2017 LORRI/MVIC mosaic from the 2015 flyby. The JPEG is separate from the color elevation overlay. No relief or simulated lighting. The 300 m equatorial sampling on a 1,188.3 km sphere is not uniform image resolution. Detail decreases away from the encounter hemisphere.

The JPEG has no embedded geotransform. The release grid shows equirectangular, north up, 0–360° east centered at 180°E. For width W, pixel centers in degrees are ((x+0.5)×360/W, 90−(y+0.5)×360/W). Resize the entire 2:1 extent without a roll. Wrap horizontally. [Sputnik Planitia](https://planetarynames.wr.usgs.gov/Feature/Sputnik%20Planitia) at 178.69°E, 19.51°N lands near (2033,802) in the 4096 map. Check [Elliot](https://planetarynames.wr.usgs.gov/Feature/Elliot) west at (1579,887) and [Kiladze](https://planetarynames.wr.usgs.gov/Feature/Kiladze) east at (2422,700).

The mission shows the unilluminated south in black. Mask only the bottom margin below the last sample above 8/255 per column (JPEG fringe tolerance, same edge at 3 and 20). It ends between 28.5°S and 38.4°S. Interior shadows stay grayscale. Blue-gray denotes missing imagery.

Rebuild from the repo root on Linux x86-64 with Python 3.12.14, Pillow 13.0.0, libjpeg-turbo 3.2.0 and libwebp 1.6.0. Input 62,731,862 bytes. Output 1,146,228 bytes, SHA-256 `4cf9c80b1f1840a9b2ffece31a940c115102da9b3f79fb7aa1de97997180517c`.

```python
import hashlib, io, pathlib, subprocess
from PIL import Image, ImageDraw
url = 'https://assets.science.nasa.gov/content/dam/science/psd/photojournal/pia/pia21/pia21861/figures/PIA21861_fig1_full.jpg'
src = subprocess.check_output(['curl', '-fsSL', url])
assert hashlib.sha256(src).hexdigest() == '0337c24794c6932b930a05f7e539412067abcd62539443e52395b963d421d7db'
Image.MAX_IMAGE_PIXELS = None
im = Image.open(io.BytesIO(src))
assert im.mode == 'L' and im.size == (24888, 12444)
edge = im.crop((0, 8100, im.width, 9000)).point(lambda v: 255 if v > 8 else 0)
rgb = im.convert('RGB')
pen = ImageDraw.Draw(rgb)
for x in range(im.width):
    y = 8100 + edge.crop((x, 0, x + 1, 900)).getbbox()[3]
    pen.line((x, y, x, im.height - 1), fill=(40, 56, 72))
out = pathlib.Path('public/textures/solar/pluto.webp')
rgb.resize((4096, 2048), Image.Resampling.LANCZOS).save(out, quality=93, method=6)
print(out.stat().st_size, hashlib.sha256(out.read_bytes()).hexdigest())
```

## Ceres

Select **Ceres → Close-up** in the main belt. Credit Roatsch et al. (2016), DLR, NASA PDS [DAWN-A-FC2-5-CERESMOSAIC-V1.0](https://data.nasa.gov/dataset/dawn-fc2-derived-ceres-mosaics-v1-0) (US public domain). Use the [DWNCHCFC2_2 IMG](https://sbnarchive.psi.edu/pds3/dawn/fc/DWNCHCFC2_2/DATA/CE_HAMO_G_00N_180E_EQU_CLR.IMG) with attached PDS3 label.

Dawn FC2 HAMO clear filter, 2015. The label specifies a 470 km sphere, simple cylindrical, north up, planetocentric Kait 0–360° east. Roll half a turn for the mesh's ±180° seam. Check Occator near 239°E, 20°N and Haulani near 11°E, 6°N. Zero denotes missing data (including the south polar gap). Map it to charcoal before area averaging. Shadows and mosaic joins remain. UTC changes the orbit only.

The guide centers [Occator](https://planetarynames.wr.usgs.gov/Feature/15341) and [Haulani](https://planetarynames.wr.usgs.gov/Feature/15338) using IAU planetocentric latitudes and east longitudes. Check the bright deposits against the [labeled Dawn map](https://asc-planetarynames-data.s3.us-west-2.amazonaws.com/ceres.pdf).

Rebuild from the repo root with ImageMagick 7.1.1-43 Q16 and libwebp 1.5.0 on Linux x86-64. Record 4 starts after three 21093-byte records.

```sh
src=CE_HAMO_G_00N_180E_EQU_CLR.IMG
echo "e8f5fee4350d85fded008410f4b3140ed375ba1d451556d9dd38e3b884b71f1f  $src" | sha256sum -c - || exit 1
tail -c +63280 "$src" | magick -limit memory 3GiB -size 21093x10546 -depth 8 gray:- \
  -fill '#282828' -opaque black -scale '4096x2048!' -roll +2048+0 \
  -strip -quality 84 -define webp:method=6 public/textures/solar/ceres.webp
```

### Occator · 2D detail

The optional still shows Cerealia Facula (about 19.7°N, 239.6°E) inside Occator. [NASA PIA21924](https://science.nasa.gov/photojournal/mosaic-of-cerealia-facula-in-occator-crater/), [JPL release, 16 July 2018](https://www.jpl.nasa.gov/images/pia21924-mosaic-of-cerealia-facula-in-occator-crater/). Dawn Framing Camera, NASA/JPL-Caltech/UCLA/MPS/DLR/IDA/PSI. [JPL use policy](https://www.jpl.nasa.gov/jpl-image-use-policy/). Credit required, no endorsement implied.

The released mosaic overlays extended-mission imagery from as low as 34 km above Ceres on coarser LAMO imagery from about 385 km. Softer patches are part of the source. These are altitudes. The release gives no uniform ground resolution, geographic transform or per-frame mask. Keep the original orientation and tones. The central deposit, detached bright patch below left and fractures below agree visually with the center of [PIA21906](https://science.nasa.gov/photojournal/high-resolution-ceres-view/), a separate orthographic view. No geographic overlay, terrain or simulated illumination. Return to 3D for the original HAMO globe and PNG.

Reproduce on Linux x86-64, Python 3.12.14, Pillow 13.0.0, libtiff 4.7.2, libwebp 1.6.0. Use the middle 7500 rows of the grayscale TIFF, dropping 586 above and 587 below. Average to 2048 square without sharpening.

```sh
curl -fsSL https://assets.science.nasa.gov/content/dam/science/psd/photojournal/pia/pia21/pia21924/PIA21924.tif -o PIA21924.tif
python3 - <<'PY'
from pathlib import Path
from hashlib import sha256
from PIL import Image
src = Path('PIA21924.tif')
assert src.stat().st_size == 24542154 and sha256(src.read_bytes()).hexdigest() == '78bd17b9c172abedb08e7de7f7410db666aa977af7bfd5c8a65027158167536a'
im = Image.open(src)
assert im.mode == 'L' and im.size == (7500, 8673)
out = Path('public/textures/solar/occator.webp')
im.crop((0, 586, 7500, 8086)).resize((2048, 2048), Image.Resampling.BOX).save(out, quality=92, method=6)
assert out.stat().st_size == 273396 and sha256(out.read_bytes()).hexdigest() == '09d3554ebc2566df17f218bb5d39f6048faf8ba5e2386ad7556fd04781d6ea57'
PY
```

### Cerealia Facula · Bright deposit detail

From the Occator overview, **Bright deposit detail** opens a 900×900 window
just below and left of center. Look for fine dark lines between bright streaks
and the transition to darker material on the left. The same area spans about
246×246 pixels in the reduced overview. These are raster dimensions only.
The mixed coverage and attribution of PIA21924 above apply to both views.

Use the same TIFF and toolchain as above. Bounds are zero-based from the top
left, excluding right and bottom. Preserve all sample values and orientation
without resizing or sharpening. The decoded grayscale SHA-256 is
`6713febd4a98cb67152039e3f98a6954af5a71744ae9dc7bceed71fb7787a723`.

```sh
python3 - <<'PY'
from pathlib import Path
from hashlib import sha256
from PIL import Image
src = Path('PIA21924.tif')
assert src.stat().st_size == 24542154 and sha256(src.read_bytes()).hexdigest() == '78bd17b9c172abedb08e7de7f7410db666aa977af7bfd5c8a65027158167536a'
im = Image.open(src)
assert im.mode == 'L' and im.size == (7500, 8673)
crop = im.crop((3066, 4355, 3966, 5255))
out = Path('public/textures/solar/facula.webp')
crop.save(out, lossless=True, method=6)
assert Image.open(out).convert('RGB').tobytes() == crop.convert('RGB').tobytes()
assert out.stat().st_size == 427330 and sha256(out.read_bytes()).hexdigest() == 'db1a6b4df8ee8b266585e4ad21d6f5e2257c800a2fd37a345f648662cf78ad2d'
PY
```

## Vesta

**Vesta → Close-up** uses Roatsch et al. (2015), DLR, NASA PDS [DAWN-A-FC2-5-MOSAIC-V1.0](https://data.nasa.gov/dataset/dawn-fc2-derived-vesta-global-mosaics-v1-0-53c09) (US public domain). [DWNVFC2_2 original](https://sbnarchive.psi.edu/pds3/dawn/fc/DWNVFC2_2/DATA/HAMO_CLEAR/VE_HAMO_00N_330E_CYL_CLEAR.IMG), FC2 clear, 2011–12, 60 m/pixel before reduction. Lighting and mosaic joins are fixed.

Both attached PDS3 and VICAR headers give a 255 km map sphere, simple cylindrical, north up, planetocentric, east positive, −210° to 150° (center 330°E). These override the collection summary's 30° center. [Claudia double-prime](https://sbnarchive.psi.edu/pds3/dawn/fc/DWNVFC2_2/DOCUMENT/VESTA_COORDINATES/VESTA_COORDINATES_131018.HTM) places Claudia at 146°E. [USGS](https://planetarynames.wr.usgs.gov/SearchResults?Target=144_Vesta) checks in the 4096-wide map include Marcia (339.55°E, 8.98°N) near (2157,922) and Calpurnia (349.10°E, 16.72°N) near (2265,834).

[JPL SBDB](https://ssd-api.jpl.nasa.gov/sbdb.api?sstr=4&phys-par=true&full-prec=true) gives 569.24 × 554.48 × 452.66 km (Park et al. 2025). We average the equatorial axes for an oblate display, sampling by radial latitude. No relief or real-time orientation.

[Marcia](https://planetarynames.wr.usgs.gov/Feature/14882) and [Rheasilvia](https://planetarynames.wr.usgs.gov/Feature/14886) use the same east-positive frame as the [labeled HAMO map](https://asc-planetarynames-data.s3.us-west-2.amazonaws.com/vesta.pdf). The mesh UVs already correct the seam and latitude. The wider view aims at the catalog center of the basin, which spans the south pole.

Run at repo root with Python 3.12, GDAL 3.10.3, ImageMagick 7.1.1-43 Q16 and libwebp 1.5.0 on Linux x86-64. The label gives no missing constant. Only in the three outer columns on each side, exclude floor values (1) from area averages as possible edge padding using GDAL's PDS null (0). Interior shadows stay dark. No inpainting.

```sh
src=VE_HAMO_00N_330E_CYL_CLEAR.IMG
echo "0f3311ed248de9915918544c9c76165edd696add90050331bc7fee0178190d60  $src" | sha256sum -c - || exit 1
tmp=$(mktemp -d)
python3 - "$src" "$tmp/wrap.img" <<'PY'
import sys
with open(sys.argv[1], 'rb') as src, open(sys.argv[2], 'wb') as dst:
    dst.write(src.read(80109))
    for _ in range(13351):
        row = src.read(26703)
        dst.write(row[:3].replace(b'\1', b'\0') + row[3:-3] + row[-3:].replace(b'\1', b'\0'))
PY
gdal_translate -q -of PNM -r average -outsize 4096 2048 "$tmp/wrap.img" "$tmp/map.pgm"
magick "$tmp/map.pgm" -strip -quality 94 -define webp:method=6 public/textures/solar/vesta.webp
```

### Octavia · 2D detail

[PIA15866, original pair](https://science.nasa.gov/photojournal/hamo-and-lamo-images-of-octavia-crater/) · Dawn Framing Camera, clear filter · NASA/JPL-Caltech/UCLA/MPS/DLR/IDA. [JPL release](https://www.jpl.nasa.gov/images/pia15866-hamo-and-lamo-images-of-octavia-crater/) and [use policy](https://www.jpl.nasa.gov/jpl-image-use-policy/). Credit required, no endorsement implied.

The left HAMO exposure (2011-10-14, about 63 m/source pixel) outlines the right LAMO view (2011-12-29, about 19 m/source pixel) in Vesta’s Marcia quadrangle. The crop sits inside the tilted right panel, clear of borders, connector lines and scales. The rounded toe of the slump is on the left and the head is on the right. Preserve the published orientation and samples. Screen zoom changes display size only. No globe registration, terrain model or simulated lighting.

Reproduce from NASA’s original JPEG on Linux x86-64 with Python 3.12.14, Pillow 13.0.0, libjpeg-turbo 3.2.0 and libwebp 1.6.0. The [JPL original JPEG](https://d2pn8kiwq2w21t.cloudfront.net/original_images/jpegPIA15866.jpg) decodes to the same grayscale pixels. Run `node scripts/solar-occator-check.mjs --octavia` against the production server for Vesta.

```sh
curl -fsSL https://images-assets.nasa.gov/image/PIA15866/PIA15866~orig.jpg -o PIA15866.jpg
python3 - <<'PY'
from pathlib import Path
from hashlib import sha256
from PIL import Image
src = Path('PIA15866.jpg')
assert src.stat().st_size == 284931 and sha256(src.read_bytes()).hexdigest() == '63c077311b0b373273f7037e1f71cc781291299445c7243e5f222d37af265cbe'
im = Image.open(src)
assert im.mode == 'L' and im.size == (2230, 1200)
crop = im.crop((1188, 144, 2108, 1064))
out = Path('public/textures/solar/octavia.webp')
crop.save(out, lossless=True, method=6)
assert Image.open(out).convert('L').tobytes() == crop.tobytes()
assert out.stat().st_size == 414336 and sha256(out.read_bytes()).hexdigest() == '09ca0c1c36e60f533e04be6d8d97d6da5add2b47352391a54d511d43410b4fc6'
PY
```

## Saturn ring opacity

The close-up uses the [NASA PDS Rings Node Voyager 2 PPS profile](https://pds-rings.seti.org/voyager/pps/profiles.html) of the August 1981 Delta Scorpii stellar occultation (VG_2801, KM005, [data label](https://pds-rings.seti.org/holdings/volumes/VG_28xx/VG_2801/EASYDATA/KM005/PS1P01.LBL)). The rings and their shadow sample the same radial strip. Compare the [PDS ring tables](https://pds-rings.seti.org/saturn/saturn_tables.html) for the Cassini Division between B and A (roughly 117,500–122,050 km from Saturn's center) and the narrow Encke Gap within A. The division contains material and the B edge varies.

- The strip averages normal opacity `1 − exp(−τ)` from 5 km samples into 2,048 radial bins (about 36 km each). Only the C through A region is shown. Faint D and F rings are omitted. Narrow gaps can disappear with viewing angle or display resolution.
- This repeats a single ultraviolet scan around the planet. It ignores azimuthal variation, viewing path length and scattering. The fixed illustrative tint comes from the bright B ring in Solar System Scope / INOVE's CC BY 4.0 strip. Optical depth supplies only transparency. No cloud detail or live observations are inferred.
- Only opening Saturn's close-up loads the bundled 2,228-byte PNG. If unavailable, the original WebP supplies both rings and shadow.
- To regenerate, download [PS1P01.TAB](https://pds-rings.seti.org/holdings/volumes/VG_28xx/VG_2801/EASYDATA/KM005/PS1P01.TAB) unchanged. After installing the locked dependencies with `npm ci` on Node.js 24+, run `node scripts/build-saturn-rings.mjs PS1P01.TAB`. The script checks the source SHA-256 before writing.

## Venus · Magellan 2D radar

[NASA/JPL PIA00213](https://science.nasa.gov/photojournal/venus-ushas-mons/),
[released 1996-02-01](https://www.jpl.nasa.gov/images/pia00213-venus-ushas-mons/).
Credit NASA/JPL per the [JPL image policy](https://www.jpl.nasa.gov/jpl-image-use-policy/).
No endorsement implied. The date is the archive release date.

North is up. The ≈40 × 112 km scene northeast of Ushas Mons shows radar
backscatter from the surface. The bright deposit spreading from a ≈1 km
crater may indicate explosive volcanism. The ≈120 m figure describes the
smallest visible objects. It gives neither pixel spacing nor elevation.
This independent view leaves the illustrative globe unchanged.

The TIFF and companion JPEG both show a slanted strip on a square plate.
Keep every pixel. Center and limit pan to the nonzero bounding box
(x = 321…926 inclusive, full height) without straightening or stretching it.
Rebuild from the repository root on Linux x86-64 with Python 3.12.14,
Pillow 13.0.0, libtiff 4.7.2 and libwebp 1.6.0.

```sh
curl -fLsS https://assets.science.nasa.gov/content/dam/science/psd/photojournal/pia/pia00/pia00213/PIA00213.tif -o PIA00213.tif
python3 - <<'PY'
from hashlib import sha256
from pathlib import Path
from PIL import Image

src = Path('PIA00213.tif')
assert src.stat().st_size == 792911 and sha256(src.read_bytes()).hexdigest() == '7eba2aedd70d90e529adb3474244a07bfec3b022193e4d1debdf836e33311046'
im = Image.open(src)
assert im.mode == 'L' and im.size == (1500, 1500) and im.getbbox() == (321, 0, 927, 1500)
out = Path('public/textures/solar/ushas.webp')
im.save(out, lossless=True, method=6)
assert Image.open(out).convert('L').tobytes() == im.tobytes()
assert out.stat().st_size == 592954 and sha256(out.read_bytes()).hexdigest() == '31d22095b3f495a573c85812d2378ffcdf8409bc6973ab1341ceb93f32f470a0'
PY
```

## Mercury · Hollows 2D detail

[NASA PIA18117](https://science.nasa.gov/photojournal/high-resolution-hollows/) and
[MESSENGER image 5891638](https://messenger.jhuapl.edu/Explore/Science-Images-Database/gallery-image-1349.html)
show hollows on the wall of Sholem Aleichem crater. MDIS Narrow Angle Camera,
acquired 2014-03-07, released 2014-03-12. Center 51.90° N, 267.53° E.
The 7.9 m/source pixel and ≈8 km span apply only to this photograph.
Keep the published orientation (north direction unspecified) and full grayscale frame.
No crop, resize, sharpening or mapping onto the globe.

Credit NASA/Johns Hopkins University Applied Physics Laboratory/Carnegie Institution of Washington.
The [mission policy](https://messenger.jhuapl.edu/Explore/Usage-Statement.html) allows
credited non-commercial educational and public information use without endorsement.

Rebuild from the repository root on Linux x86-64, Python 3.12.14, Pillow 13.0.0,
libtiff 4.7.2, libwebp 1.6.0.

```sh
curl -fLsS https://assets.science.nasa.gov/content/dam/science/psd/photojournal/pia/pia18/pia18117/PIA18117.tif -o PIA18117.tif
python3 - <<'PY'
from hashlib import sha256
from pathlib import Path
from PIL import Image

src = Path('PIA18117.tif')
assert src.stat().st_size == 1045722 and sha256(src.read_bytes()).hexdigest() == '9df9f00843bd1920b9d4babfda6b8458f0bf6e69293847be46fd2aaeeabc35fb'
im = Image.open(src)
assert im.mode == 'L' and im.size == (1020, 1024)
out = Path('public/textures/solar/hollows.webp')
im.save(out, lossless=True, method=6)
assert Image.open(out).convert('L').tobytes() == im.tobytes()
assert out.stat().st_size == 734360 and sha256(out.read_bytes()).hexdigest() == 'fd757358f584c7664fa6bc67f523e0d87108adaa9f78be7d96803ebed4bbe484'
PY
```

## Mars · HiRISE 2D detail

[A Crater on a Crater Wall, PIA21758](https://science.nasa.gov/photojournal/a-crater-on-a-crater-wall/)
(MRO HiRISE, [released 2017-06-13](https://www.jpl.nasa.gov/images/pia21758-a-crater-on-a-crater-wall/)).
Credit NASA/JPL-Caltech/Univ. of Arizona. [JPL image policy](https://www.jpl.nasa.gov/jpl-image-use-policy/)
allows credited educational use. No endorsement implied.

Both crops are north up. The color TIFF cuts through the small crater on its left edge.
The separate, coarser grayscale browse shows the whole crater and dark ejecta flowing
west (left) down the larger crater wall. The reported 24.8 cm/source pixel, 25 cm/map
pixel and ≈49.6 cm resolved objects describe the observation and projection.
They do not specify the browse or screen scale. Neither image is draped on the globe.

Rebuild from the repository root on Linux x86-64 with Python 3.12.14, Pillow 13.0.0,
libtiff 4.7.2, libjpeg-turbo 3.2.0 and libwebp 1.6.0. Boxes start at the top left
and exclude right/bottom. No resizing, sharpening or rotation. Color uses lossy WebP
Q90. The overview preserves decoded JPEG gray levels losslessly.

```sh
base=https://assets.science.nasa.gov/content/dam/science/psd/photojournal/pia/pia21/pia21758
curl -fLsS "$base/PIA21758.tif" -o PIA21758.tif
curl -fLsS "$base/figures/PIA21758_fig1.jpg" -o fig1.jpg
python3 - <<'PY'
from hashlib import sha256
from pathlib import Path
from PIL import Image

def crop(src, size, digest, box, name, **options):
    data = Path(src).read_bytes()
    assert len(data) == size and sha256(data).hexdigest() == digest
    Image.open(src).crop(box).save('public/textures/solar/' + name, method=6, **options)

crop('PIA21758.tif', 15559424, '4e27addaac2c3ce87278044b6689ab2c0fd1d6c896537e54a6cb35deb4b46b1c',
     (0, 64, 1200, 1264), 'hirise.webp', quality=90)
crop('fig1.jpg', 2858970, 'eef8a5f323c0d8003fd0b9b307397deee3fc8c1ff89d3fea911fc4801b86d185',
     (252, 1270, 956, 1974), 'hirise-wide.webp', lossless=True)
PY
sha256sum public/textures/solar/hirise*.webp
# 5d7b59a01753990778e7e4ccd88d12bf0646f6e38d86370599008d7ed57086c9  public/textures/solar/hirise-wide.webp
# 0572b61cb0c5cb0331681423e425909aa236096fc67e0938dd1847b8c1a87d8b  public/textures/solar/hirise.webp
```

## Mars elevation colors

**MOLA elevation** loads one local map on request. It temporarily replaces surface lighting and displacement with unlit colors on the reference ellipsoid. The legend uses 24 color steps per interval, with finer spacing near zero. Return with **Surface image**.

NASA MGS MOLA Team, D. E. Smith, GSFC. [MEGT90N000CB v2.0 label](https://pds-geosciences.wustl.edu/mgs/urn-nasa-pds-mgs_mola_topography_derived/meg004/megt90n000cb.lbl), [MEGDR specification](https://pds-geosciences.wustl.edu/mgs/urn-nasa-pds-mgs_mola_topography_derived/document/egdrsis.pdf#page=17). Median radius minus local areoid (GMM3 mgm1025, degree/order 50), signed big-endian metres. PDS interpolated empty cells. IAU2000 simple cylindrical, planetocentric, 1440 × 720, first center 89.875°N 0.125°E. Roll 720 columns to the ±180° seam, retaining north up and east right.

USGS name centers in the source grid (zero-based column, row): [Olympus Mons](https://planetarynames.wr.usgs.gov/Feature/4453) (904,286) +20242 m. [Valles Marineris](https://planetarynames.wr.usgs.gov/Feature/6288) (1203,414) −4431 m, rising to +3140 and +3743 m three degrees north and south. Existing shortcuts frame the features at slightly different points.

From the project root (Python 3.13.5, zlib 1.3.1, standard library only, input SHA-256 checked by the script):

```sh
curl -fLO https://pds-geosciences.wustl.edu/mgs/urn-nasa-pds-mgs_mola_topography_derived/meg004/megt90n000cb.img
python3 scripts/build-mars-mola.py megt90n000cb.img
# 274295 bytes, SHA-256 ed431a9a0f8d83503b998feff0a316b6e6705f2edcf3a76f90ce52fb4c60ad0c
```

## Measured terrain: Mars and Mercury

- In close-up, **Terrain relief** offers Off, Actual height (1×), and the clearly labeled default Enhanced relief (4×). Only the display is exaggerated. Rigid ellipsoid scale, orbit data and indicated diameters are unchanged. The global terrain is not street-level detail, and computed terrain normals do not simulate terrain cast shadows.
- Mars uses the [NASA MGS / MOLA 16-pixel-per-degree global topography grid](https://pds-geosciences.wustl.edu/missions/mgs/megdr.html). Mercury uses the [MESSENGER / USGS global DEM](https://astrogeology.usgs.gov/search/map/mercury_messenger_global_dem_665m) via the [Generic Mapping Tools 05m pixel-registered tiles](https://www.generic-mapping-tools.org/remote-datasets/mercury-relief.html). The browser loads 768 × 384 losslessly packed signed-height derivatives for geometry and 2048 × 1024 tangent-space slope maps for lighting. These are downsampled derivatives, not the native survey resolution.
- The Mars 0–360° archive was rolled to a −180° seam. Mercury's existing albedo is offset half a turn relative to the GMT DEM; its longitude alignment was checked by correlation of local crater features. No changes to the measurements were made to force matches. Use the landmark buttons to center the camera on Olympus Mons, Valles Marineris, or [Caloris Basin](https://planetarynames.wr.usgs.gov/Feature/979).
- Reproduce the derivatives with `scripts/build-solar-terrain.py`. Input files: PDS `megt90n000eb.img` (big-endian signed metres, 5760 × 2880); GMT's `S90W180.mercury_relief_05m_p.jp2` and `S90E000.mercury_relief_05m_p.jp2` from `/server/mercury/mercury_relief/mercury_relief_05m_p/`, converted to signed Int16 GeoTIFF with `gdal_translate -of GTiff -ot Int16`. GMT samples use a 0.5-metre scale. The data only loads when the corresponding planet's close-up opens.

## Sun: 3D model and NASA/SDO observation archive

- Open **Solar system → Close-up → Sun**. The rotatable globe depicts a photosphere with illustrative limb darkening and a soft envelope, not a mapped 360° observation, forecast, or live rendering of sunspots. No emission loops or flares are invented on the far side.
- **Photosphere & spots** is NASA/SDO's [HMI continuum + AIA 1600 Å composite](https://svs.gsfc.nasa.gov/14588/). HMI shows the sunspots; the ultraviolet overlay highlights bright activity. It is not a pure white-light exposure.
- **Atmosphere 304 Å** and **Corona 171 Å** are [NASA SVS published AIA frames of the May 10, 2024 X3.9 flare](https://svs.gsfc.nasa.gov/5286/). They are false-color extreme-ultraviolet observations near the same event, not a literal visible-light palette. The AIA frame times are retained in TAI as published, not relabeled as UTC. The composite and AIA frames need not have identical observation times or framing.
- Credit: NASA/SDO and the AIA, EVE, and HMI science teams; AIA frames by NASA's Scientific Visualization Studio. See [SDO image usage and citation guidance](https://sdo.gsfc.nasa.gov/data/rules.php). Local WebP derivatives preserve the source framing and timestamps. The archived disk is geocentric-facing, not a 3D texture; changing the atlas clock does not change the image. Images load only when their observation tab is selected. They support touch pinch, drag, mouse wheel, and button zoom, with no runtime service dependency.

### Replay the May 10 X3.9 flare

In the 304 Å or 171 Å archive view, choose **Flare replay**. Play, pause, or drag the timeline. **Focus on flare** jumps to the published highlighted frame near 06:59 TAI and magnifies AR 13664 in the lower-right quadrant. Switching wavelengths preserves the corresponding replay frame; the two instruments' timestamp strings differ by four seconds as captured. Closing the atlas pauses the replay, and choosing the 3D or HMI view unloads it. The player is independent of the simulation clock.

The two silent, 21-second H.264 MP4s are derived from [NASA SVS item 5286](https://svs.gsfc.nasa.gov/5286/), the 1024p timestamped videos `20240510_AR13664X39_AIA.0304A_PSF_stamped_1024p30.mp4` and `20240510_AR13664X39_AIA.0171A_PSF_stamped_1024p30.mp4`. Start at source second 5 and retain every other 30 fps frame, producing 315 frames at 15 fps with no synthesized intermediate frames. Rescale to 768 × 768, preserve the original TAI stamps, and encode H.264/yuv420p with a 15-frame GOP and `+faststart`. They show about 06:23–08:29 TAI at 360× observation time. Credit: NASA's Scientific Visualization Studio, NASA/SDO and the AIA, EVE, and HMI science teams.

The clips are not fetched for stills or for any non-Sun view. The built-in HTTP server streams video and supports single byte ranges (including the small probes used by iOS); the service worker leaves media and range requests to the browser. There is no third-party video runtime or paid data service.
