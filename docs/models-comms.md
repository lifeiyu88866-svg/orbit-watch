# Navigation, communications, relay and CubeSat exteriors

These are **category illustrations**, not digital twins of individual catalog entries.
Each mesh and embedded texture was made for Orbit Watch. The source links below
establish the major dimensions and external appearance; no third-party model,
photograph or external texture was bundled. The assets share the repository's
code license. They do not imply endorsement by NASA, ESA or a manufacturer.

| GLB | Exterior reference | Dimensions anchored to public figures | Rendered bounds, X × Y × Z (m) |
| --- | --- | --- | --- |
| `cubesat` | [ESA 3U CubeSat format](https://www.esa.int/ga/articles/esa-technology-cubesats) | 10 × 10 × 34 cm rail envelope. This example uses body-mounted cells. | 0.100 × 0.340 × 0.1003, including raised fasteners |
| `navsat` | [ESA Galileo first generation](https://www.esa.int/articles/about-us/directorates/resilience-navigation-and-connectivity/navigation/galileo/galileo-satellites) | 13 m array span; 2.7 × 1.1 × 1.2 m nominal bus. | 13 × 2.70 × 1.354, including front fittings |
| `comsat` | [ESA Alphasat](https://www.esa.int/Applications/Connectivity_and_Secure_Communications/Alphasat/Alphasat_roundtable_at_Le_Bourget) and [deployable reflector](https://resilience.esa.int/archives/projects/alphasat-first-alphabus-satellite) | 40 m array span, 11 m reflector aperture. Bus inspired by the roughly 7 × 3 m full-scale exhibit. | 40 × 19.441 × 4.491 |
| `relay` | [NASA TDRS K/L/M spacecraft description](https://ntrs.nasa.gov/citations/20180003337) and [TDRS generations](https://www.nasa.gov/missions/tdrs/tracking-and-data-relay-satellite-tdrs-generations-of-spacecraft/) | 21 × 13.6 m deployed envelope; 2.5 m cubic bus. | 21 × 13.600 × 4.254 |

One glTF unit is one metre. Y is up; the long arrays span X; the presentation
face is +Z. Positions are relative to the platform, **not** the bounding-box
centre, especially on the asymmetrical Alphasat illustration. Frame the
whole model from its measured bounds. Do not infer orbital attitude, exact
shape, panel layout, hinge position, reflector curvature, brightness or
in-service configuration from these meshes. Fittings, material hues, the
pattern of cells, and the radiator and blanket details are artist interpretations.
The globe may enlarge the representations so they remain visible.

## Regeneration and checks

From the project root, run `python3 scripts/build-models-comms.py` with
Python 3.10+, NumPy and Pillow installed. The script writes these four
standalone GLB 2.0 files, generates its own panel/blanket/mesh textures and
prints extents, triangle counts and sizes. The textured surfaces use standard
metallic-roughness materials; the mesh reflector uses alpha masking.
Geometry is batched by assembly and material instead of one object per cell.

All four files were independently loaded into Blender 4.3 and the project's
Three.js GLTFLoader. The latter rendered 1,324 / 3,496 / 6,900 / 10,100
triangles respectively in an isolated scene.
