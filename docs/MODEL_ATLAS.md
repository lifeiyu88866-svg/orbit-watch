# Orbit Watch model atlas

The browser ships 15 local GLB models (plus `iss-preview.glb` for lightweight first load). It lazy-loads the selected spacecraft or gallery item; the low-detail orbit marker remains as a fallback if an asset fails. The gallery reports glTF mesh bounds (X × Y × Z) in metric units, not blueprints or specifications. Different objects are framed separately to show detail. The live-orbit viewport deliberately magnifies spacecraft icons for legibility, while the dedicated Earth–Moon view shares a single spatial scale for both bodies and their separation.

| Assets | Scope and source |
| --- | --- |
| ISS, Hubble | NASA Visualization Technology Applications and Development assets. See [NASA spacecraft](models-nasa-spacecraft.md) for the individual credits, metric normalization, and dates/configuration limitations. |
| Tiangong, Starlink | Public appearances/dimensions. Tiangong is a three-module reference configuration; Starlink is one representative V2 Mini exterior. See [Tiangong and Starlink](models-tiangong-starlink.md). |
| Earth, Moon | Earth ellipsoid and public elevation; lunar relief from NASA LOLA. See [planet surfaces](models-earth-moon.md) for radii, texture orientation, relief and credits. |
| Navigation, communications, data relay and 3U CubeSat | Original representative civil exterior meshes; see [communications and navigation models](models-comms.md). |
| Weather, Earth observation, inert civil stage | Representative exteriors; see [observation and inert stage models](models-observation.md). |
| James Webb Space Telescope (`jwst.glb`), Voyager 1 (`voyager1.glb`) | Original procedural PBR glTF 2.0 reference meshes generated deterministically by `scripts/build-deep-space-models.mjs` from published NASA public-domain dimensions (`jwst.glb`: 14.38 × 10.50 × 20.78 m, 111,152 B raw / 19,589 B gz9 — 18 gold hexagonal primary mirror segments, secondary mirror + 3 struts, ISIM bay, 5-layer diamond Kapton sunshield, bus, solar array, HGA, trim flap; `voyager1.glb`: 12.74 × 3.58 × 14.70 m, 78,320 B raw / 20,680 B gz9 — 3.7 m white parabolic HGA dish + tripod, decagonal bus, Golden Record plaque, 3 RTGs on boom, scan platform cameras, 13 m magnetometer boom, dual 10 m plasma-wave whip antennas). Stored in `public/models/` and fetched on demand into `orbit-watch-runtime-*` without enlarging `SW_ASSETS`. |

## Timing and frames

[Astronomy Engine](https://github.com/cosinekitty/astronomy) computes the geocentric Moon and Sun, lunar orientation, and illuminated fraction. Coordinates are converted to the globe’s Earth-fixed frame: +X on the prime meridian, +Y at the north pole, and −Z at 90° east. The sketched orbit is one modelled sidereal-month track centred on the selected date, in the displayed instant’s frame, rather than a fixed ellipse or a surface ground track. The Moon model is rotated by the computed pole and prime-meridian directions. No eclipse/contact predictions are made. Neither this view nor the asset bounds should be used for engineering, collision avoidance, or navigation.

## First-load quality tiers

The globe starts with smaller WebP Earth maps and the NASA-derived lightweight ISS model (`iss-preview.glb`), keeping the craft’s shape without the full close-up mesh and textures. Zooming into Earth (or turning on 4K mode) loads the detailed terrain and Earth maps. The full ISS asset is retained for the gallery and 4K orbit view. The Moon’s detailed terrain and full texture load only in the lunar close-up or gallery, not in the first globe frame. All positions and relative scales remain unchanged.

On phone-width displays the lunar control panel is placed below the canvas rather than covering it. The wider layout keeps the controls over the view.

## Earth street imagery

The **Street imagery** button opens a flat, interactive imagery close-up without changing the orbit or simulation clock. It starts at a selected observing city (or a Singapore example) and supports drag/arrow panning, zoom 13–19 worldwide or up to 21 in selected open aerial layers and optional roads and place labels. The scale reads nominal metres per displayed Web Mercator pixel, not the guaranteed resolution of the input imagery. Esri tiles may be missing or older than the current scene; they are not live photographs or geometric buildings. Missing high-zoom tiles fall back to the matching crop from up to two lower zoom levels when available, explicitly identified in the viewer. Native coverage varies by location. The z19 option is not a guarantee of detail at the nominal map scale.

The 3D globe’s nearby imagery is requested centre-first with bounded concurrency. Tiles that have not arrived leave the globe beneath them visible; the last usable patch is kept while a nearby replacement begins to load.

### Free regional detail

The global base remains Esri World Imagery. The street viewer tries the following free sources within approximate service masks, without accounts or tokens. A blank or unavailable regional tile falls back to Esri; attribution follows whichever images are actually displayed. Place names and roads are a separate optional Esri overlay.

| Region | Aerial imagery | Maximum display level | Reuse |
| --- | --- | --- | --- |
| Netherlands | [PDOK Luchtfoto RGB](https://www.pdok.nl/introductie/-/article/pdok-luchtfoto-rgb-open-), current high-resolution aerials (5/8 cm in the provider’s 2026 release) | 21 | Samenwerkingsverband Beeldmateriaal / PDOK, CC BY 4.0 |
| Switzerland | [SWISSIMAGE](https://www.swisstopo.admin.ch/en/orthoimage-swissimage-10), 10 cm in the plains and major valleys, 25 cm in the Alps | 20 | © swisstopo, [open geodata terms](https://www.swisstopo.admin.ch/en/terms-of-use-free-geodata-and-geoservices) |
| Spain | [PNOA Máxima Actualidad](https://pnoa.ign.es/pnoa-imagen/visualizadores-y-servicios-web), coverage and capture resolution vary | 20 in the published Web Mercator matrix | PNOA cedido por © Instituto Geográfico Nacional de España, [CNIG reuse conditions](https://centrodedescargas.cnig.es/CentroDescargas/ortofoto-pnoa-maxima-actualidad) |

These are existing photographs, not terrain meshes or live feeds. The regional masks are only request filters, not borders or a guarantee of coverage.
