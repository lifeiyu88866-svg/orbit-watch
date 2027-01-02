# NASA spacecraft assets · 国际空间站与哈勃

**Credit: NASA Visualization Technology Applications and Development (VTAD).**
The two GLBs are adaptations of NASA's published, textured 3D visualizations. They are not engineering CAD, current configuration telemetry, or a claim that every component is reproduced at measured 1:1 scale. The source pages date the visualizations to April 2019 and list GLB downloads from September 2023.

| Asset | Source | Scale reference | Deployed bounding box (X × Y × Z, metres) | Triangles |
| --- | --- | --- | --- | ---: |
| `public/models/iss.glb` | [NASA VTAD · ISS](https://science.nasa.gov/resource/international-space-station-3d-model/) | [108.5 m across extended solar arrays](https://www.nasa.gov/international-space-station/integrated-truss-structure/) | 108.50 × 66.64 × 56.80 | 247,547 |
| `public/models/hubble.glb` | [NASA VTAD · HST](https://science.nasa.gov/resource/hubble-space-telescope-3d-model/) | [4.3 m widest body diameter](https://science.nasa.gov/mission/hubble/overview/about-hubble/) | 10.54 × 15.93 × 11.78 | 21,129 |
| `public/models/jwst.glb` | [NASA-3D-Resources · James Webb Space Telescope (B)](https://github.com/nasa/NASA-3D-Resources/tree/master/3D%20Models/James%20Webb%20Space%20Telescope%20(B)) | 1:1 source metres (~21.0 m sunshield length) | 12.87 × 11.26 × 21.00 | 99,239 |
| `public/models/voyager1.glb` | [NASA-3D-Resources · Voyager Probe (B)](https://github.com/nasa/NASA-3D-Resources/tree/master/3D%20Models/Voyager%20Probe%20(B)) | 1:1 source metres (~3.7 m HGA dish, lattice boom) | 7.75 × 11.04 × 16.91 | 20,390 |
| `public/models/cassini.glb` | [NASA-3D-Resources · Cassini-Huygens (A)](https://github.com/nasa/NASA-3D-Resources/tree/master/3D%20Models/Cassini-Huygens%20(A)) | Normalized max axis 13.0 m (magnetometer boom + HGA/RPWS envelope) | 13.00 × 8.43 × 9.48 | 25,736 |
| `public/models/parker.glb` | [NASA-3D-Resources · Parker Solar Probe](https://github.com/nasa/NASA-3D-Resources/tree/master/3D%20Models/Parker%20Solar%20Probe) | 1:1 source metres (~2.3 m heat shield, ~6.6 m FIELDS whips) | 5.75 × 5.26 × 6.61 | 39,257 |

One model unit approximates one metre. The ISS source was uniformly scaled to its deployed X span; the solar wings are tilted, so its Y projection is not the same as the full distance along an array. This is a historical configuration that includes Pirs, not a model of today's docked vehicles or all later upgrades. Hubble was uniformly scaled using the outer cylindrical aft shroud (source diameter 4.5137366 units). Its open aperture door, antennae and solar arrays extend beyond the telescope body, so the full bounding box is not the nominal 13.2 m tube length. Both models are centered at the bounding-box midpoint, not at a measured center of mass. A scene may magnify spacecraft for legibility.

## Adaptation and checks

- Preserved the source triangle counts. Consolidated compatible meshes, deduplicated embedded maps, and used JPEG for opaque textures. Hubble retains its original texture resolution. Station color and normal maps are at most 768 px across; ambient occlusion maps are at most 400 px across. These trade some fine detail for browser download and GPU budgets.
- Geometry uses glTF Transform 4.5.1 with Meshoptimizer 1.3.0, `EXT_meshopt_compression` and `KHR_mesh_quantization`. Decode with Three.js GLTFLoader and MeshoptDecoder. No Draco or KTX2 dependency. The files contain their texture data.
- Rendered the final GLBs in Chromium with the project's own Three.js and Meshopt decoder. Measured the full transformed bounds, verified full source triangle counts, and visually inspected the two models. An isolated render used 28 draw calls for the ISS and 11 for Hubble.
- Original download SHA-256: [ISS_stationary.glb](https://assets.science.nasa.gov/content/dam/science/psd/solar/2023/09/i/ISS_stationary.glb) `26dba905b4b7555edbcb0c5f5a61b5c18659f5166076ab27dbb0e64025759fca`; [Hubble.glb](https://assets.science.nasa.gov/content/dam/science/psd/solar/2023/09/h/Hubble.glb) `e6a40640d6846e8f5d9438821ebe2d7de730c8dadba1cc9dfdbcc148ff1052cd`.
- PR #101 deep-space transcodes (`@gltf-transform`, `draco3dgltf`, `meshoptimizer`, `sharp`; `EXT_meshopt_compression` + `KHR_mesh_quantization`, zero Draco/WebP runtime extensions):
  - `jwst.glb`: source `James Webb Space Telescope (B).glb` (`1,004,248 B` Draco, SHA-256 `4958e61e5a564f2efcc32cd516b9d36ea0b9bc644f64dbcfe182ce8a422ae526`), output `1,026,536 B raw | 586,449 B gz9`, 25 upgraded PBR materials (gold-beryllium `m:0.96 r:0.15`, silicon-doped aluminum Kapton layer 5, aluminum layers 1–4, specular secondary mirror).
  - `voyager1.glb`: source `Voyager Probe (B).glb` (`1,720,864 B` Draco+WebP, SHA-256 `bd86ded828dd3f459293aee4ffc3cd0998d8db67439317c8299650a1174c3289`), output `419,136 B raw | 294,848 B gz9`, 3 materials, both 1024×1024 textures re-encoded as JPEG (`Voyager_tex_01.ps` `142,661 B` + `tex_02_AO.png` `55,135 B`, preserving the Golden Record plaque detail).
- Outer solar system 3D ephemeris coordinates (PR #101): **NASA/JPL Horizons** (`REF_PLANE='ECLIPTIC'`, `REF_SYSTEM='ICRF'`, `CENTER='500@10'`, epoch `2027-01-02 00:00:00 UTC`): Voyager 1 (`-31`) `172.8238 AU` (`lon 256.796°`, `lat +35.160°`), JWST (`-170`) `0.9939 AU` (`lon 100.776°`, `lat -0.117°`), Earth (`399`) `0.9833 AU` (`lon 100.964°`, `lat -0.003°`).
- PR #102 deep-space transcodes (`EXT_meshopt_compression` + `KHR_mesh_quantization`, zero Draco/WebP runtime extensions):
  - `cassini.glb`: source `Cassini-Huygens (A).glb` (`1,660,492 B`, SHA-256 `f8bc110e23821021e99b88634843449cc8e98d86d0d8561c612c1cf0404e64e7`), output `417,336 B raw | 338,224 B gz9`, 25,736 tris, 8 PBR materials (metallic gold foil `m>=0.85, r<=0.30`, AO dish `r=0.45`), 3 embedded JPEG textures (`dish_AO.png`, `tex_01_`, `foil_gold_ramp`). Note: `nasa/NASA-3D-Resources` has only untextured multi-part 3D-printing STLs for `New Horizons` (no textured GLB), so `Cassini-Huygens (A)` and `Parker Solar Probe` were selected for PBR fidelity.
  - `parker.glb`: source `Parker Solar Probe.glb` (`443,572 B`, SHA-256 `4d26e84efd29a78c5d07e474f6272bb111668b58da5a7555e305a65c72ddb1c5`), output `413,948 B raw | 279,191 B gz9`, 39,257 tris, 6 PBR materials (carbon heat shield `r=0.55`, metallic foil `m>=0.82, r<=0.30`), 2 embedded JPEG textures (`foil_silver_ramp`, `PSP_Spec`).
- Outer solar system 3D ephemeris coordinates (PR #101 + PR #102): **NASA/JPL Horizons** (`REF_PLANE='ECLIPTIC'`, `REF_SYSTEM='ICRF'`, `CENTER='500@10'`, epoch `2027-01-02 00:00:00 UTC`):
  - Voyager 1 (`-31`): `X=-32.274175, Y=-137.555692, Z=99.523302 AU` (`R=172.8238 AU`, `lon 256.796°`, `lat +35.160°`)
  - Voyager 2 (`-32`): `X=40.116047, Y=-105.966028, Z=-90.311122 AU` (`R=144.8937 AU`, `lon 290.735°`, `lat -38.557°`)
  - New Horizons (`-98`): `X=21.132187, Y=-62.946438, Z=2.316910 AU` (`R=66.4394 AU`, `lon 288.558°`, `lat +1.998°`)
  - JWST (`-170`): `X=-0.185822, Y=0.976374, Z=-0.002037 AU` (`R=0.9939 AU`, `lon 100.776°`, `lat -0.117°`)
  - Earth (`399`): `X=-0.187031, Y=0.965386, Z=-0.000057 AU` (`R=0.9833 AU`, `lon 100.964°`, `lat -0.003°`)
  - Note: Cassini (`-82`) ephemeris ended `2017-09-15 11:58 TDB` (Saturn Grand Finale); Parker Solar Probe operates in the inner heliosphere (`< 1 AU`).
- Verified `nasa/NASA-3D-Resources` candidates for PR #103: `Juno (B).glb` (`262,360 B`, SHA-256 `8a410b5eaf99660a339cf86398d61534a89bc84a2c43e3c103ad22fb31d7ef93`, 29,856 tris, 24 mats), `Juno (A)`, `Cassini Assembly`, `Perseverance`/`Curiosity` rovers, or optional ultra-detail `James Webb Space Telescope (A)` (`493,785` tris).

## Usage

For informational visualization, see the [NASA media usage guidelines](https://www.nasa.gov/nasa-brand-center/images-and-media/) and [NASA 3D Resources](https://science.nasa.gov/3d-resources/). The repository's software license does not grant rights to NASA insignia, logotypes or other protected identifiers. Markings on the hardware are part of the source depiction, not product branding. NASA does not endorse this project or validate its adaptations.
