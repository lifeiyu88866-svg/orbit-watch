# NASA spacecraft assets · 国际空间站与哈勃

**Credit: NASA Visualization Technology Applications and Development (VTAD).**
The two GLBs are adaptations of NASA's published, textured 3D visualizations. They are not engineering CAD, current configuration telemetry, or a claim that every component is reproduced at measured 1:1 scale. The source pages date the visualizations to April 2019 and list GLB downloads from September 2023.

| Asset | Source | Scale reference | Deployed bounding box (X × Y × Z, metres) | Triangles |
| --- | --- | --- | --- | ---: |
| `public/models/iss.glb` | [NASA VTAD · ISS](https://science.nasa.gov/resource/international-space-station-3d-model/) | [108.5 m across extended solar arrays](https://www.nasa.gov/international-space-station/integrated-truss-structure/) | 108.50 × 66.64 × 56.80 | 247,547 |
| `public/models/hubble.glb` | [NASA VTAD · HST](https://science.nasa.gov/resource/hubble-space-telescope-3d-model/) | [4.3 m widest body diameter](https://science.nasa.gov/mission/hubble/overview/about-hubble/) | 10.54 × 15.93 × 11.78 | 21,129 |

One model unit approximates one metre. The ISS source was uniformly scaled to its deployed X span; the solar wings are tilted, so its Y projection is not the same as the full distance along an array. This is a historical configuration that includes Pirs, not a model of today's docked vehicles or all later upgrades. Hubble was uniformly scaled using the outer cylindrical aft shroud (source diameter 4.5137366 units). Its open aperture door, antennae and solar arrays extend beyond the telescope body, so the full bounding box is not the nominal 13.2 m tube length. Both models are centered at the bounding-box midpoint, not at a measured center of mass. A scene may magnify spacecraft for legibility.

## Adaptation and checks

- Preserved the source triangle counts. Consolidated compatible meshes, deduplicated embedded maps, and used JPEG for opaque textures. Hubble retains its original texture resolution. Station color and normal maps are at most 768 px across; ambient occlusion maps are at most 400 px across. These trade some fine detail for browser download and GPU budgets.
- Geometry uses glTF Transform 4.5.1 with Meshoptimizer 1.3.0, `EXT_meshopt_compression` and `KHR_mesh_quantization`. Decode with Three.js GLTFLoader and MeshoptDecoder. No Draco or KTX2 dependency. The files contain their texture data.
- Rendered the final GLBs in Chromium with the project's own Three.js and Meshopt decoder. Measured the full transformed bounds, verified full source triangle counts, and visually inspected the two models. An isolated render used 28 draw calls for the ISS and 11 for Hubble.
- Original download SHA-256: [ISS_stationary.glb](https://assets.science.nasa.gov/content/dam/science/psd/solar/2023/09/i/ISS_stationary.glb) `26dba905b4b7555edbcb0c5f5a61b5c18659f5166076ab27dbb0e64025759fca`; [Hubble.glb](https://assets.science.nasa.gov/content/dam/science/psd/solar/2023/09/h/Hubble.glb) `e6a40640d6846e8f5d9438821ebe2d7de730c8dadba1cc9dfdbcc148ff1052cd`.

## Usage

For informational visualization, see the [NASA media usage guidelines](https://www.nasa.gov/nasa-brand-center/images-and-media/) and [NASA 3D Resources](https://science.nasa.gov/3d-resources/). The repository's software license does not grant rights to NASA insignia, logotypes or other protected identifiers. Markings on the hardware are part of the source depiction, not product branding. NASA does not endorse this project or validate its adaptations.
