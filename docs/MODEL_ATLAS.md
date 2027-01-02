# Orbit Watch model atlas

The browser ships 25 local GLB models (plus `iss-preview.glb` for lightweight first load). It lazy-loads the selected spacecraft or gallery item; the low-detail orbit marker remains as a fallback if an asset fails. The gallery reports glTF mesh bounds (X × Y × Z) in metric units, not blueprints or specifications. Different objects are framed separately to show detail. The live-orbit viewport deliberately magnifies spacecraft icons for legibility, while the dedicated Earth–Moon view shares a single spatial scale for both bodies and their separation.

| Assets | Scope and source |
| --- | --- |
| ISS, Hubble | NASA Visualization Technology Applications and Development assets. See [NASA spacecraft](models-nasa-spacecraft.md) for the individual credits, metric normalization, and dates/configuration limitations. |
| Tiangong, Starlink | Public appearances/dimensions. Tiangong is a three-module reference configuration; Starlink is one representative V2 Mini exterior. See [Tiangong and Starlink](models-tiangong-starlink.md). |
| Earth, Moon | Earth ellipsoid and public elevation; lunar relief from NASA LOLA. See [planet surfaces](models-earth-moon.md) for radii, texture orientation, relief and credits. |
| Navigation, communications, data relay and 3U CubeSat | Original representative civil exterior meshes; see [communications and navigation models](models-comms.md). |
| Weather, Earth observation, inert civil stage | Representative exteriors; see [observation and inert stage models](models-observation.md). |
| James Webb Space Telescope (`jwst.glb`), Voyager 1 (`voyager1.glb`), Cassini-Huygens (`cassini.glb`), Parker Solar Probe (`parker.glb`), Juno (`juno.glb`), OSIRIS-REx (`osirisrex.glb`), Perseverance Mars Rover (`perseverance.glb`), Ingenuity Mars Helicopter (`ingenuity.glb`), Rosetta (`rosetta.glb`), InSight Mars Lander (`insight.glb`), Chandra X-ray Observatory (`chandra.glb`), Dawn (`dawn.glb`) | Official public-domain NASA 3D Resources models (`nasa/NASA-3D-Resources`), transcoded to `EXT_meshopt_compression` + `KHR_mesh_quantization` with 1:1 metre dimensions, universal JPEG/PNG textures (zero Draco/WebP runtime extensions), and procedural PBR normal/roughness/albedo maps. Deep-space & planetary assets: `jwst.glb` (`1,438,024 B raw / 829,209 B gz9`, 99,239 tris, 26 mats, 6 JPEG), `voyager1.glb` (`468,112 B raw / 338,851 B gz9`, 20,390 tris, 3 mats, 2 JPEG incl. Golden Record), `cassini.glb` (`664,104 B raw / 574,102 B gz9`, 25,736 tris, 8 mats, 5 JPEG), `parker.glb` (`589,184 B raw / 448,864 B gz9`, 39,257 tris, 6 mats, 4 JPEG), `juno.glb` from NASA `Juno (A).glb` (`2,160,288 B raw / 2,053,470 B gz9`, 17,124 tris, 8 mats, 8 JPEG + 1 PNG `Juno_Texture`), `osirisrex.glb` (`2,520,568 B raw / 1,248,037 B gz9`, 175,648 tris, 12 mats, 7 JPEG, box-projected UVs across all 41 primitives), PR #104 Mars 2020 pair `perseverance.glb` (`2,462,232 B raw / 1,599,027 B gz9`, 199,521 tris, 43 mats, 20 JPEG, static meshes with skins/animations stripped) and `ingenuity.glb` (`342,272 B raw / 275,457 B gz9`, 9,124 tris, 10 mats, 8 JPEG), PR #105 pair `rosetta.glb` (`370,560 B raw / 253,129 B gz9`, 17,432 tris, 7 mats, 5 JPEG, 31.96 m twin solar arrays with bidirectional Comet 67P link) and `insight.glb` (`2,756,588 B raw / 1,972,096 B gz9`, 146,826 tris, 11 mats, 11 JPEG, unlit foil converted to PBR metallic), plus PR #106 pair `chandra.glb` (`340,488 B raw / 167,932 B gz9`, 30,132 tris, 4 mats, 3 JPEG, golden octagonal bus & optical bench) and `dawn.glb` (`328,652 B raw / 224,921 B gz9`, 32,096 tris, 4 mats, 3 JPEG, 19.7 m twin dark solar arrays). See [NASA spacecraft](models-nasa-spacecraft.md) for source URLs, SHA-256 digests, reconciled tight-vertex vs runtime `Box3` bounds, JPL Horizons J2000/ICRF vectors (`Voyager 1/2`, `New Horizons`, `JWST`), and why `New Horizons` only ships untextured `.stl` parts in NASA's repository. Stored in `public/models/` and fetched on demand into `orbit-watch-runtime-*` without enlarging `SW_ASSETS: 35`. |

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
