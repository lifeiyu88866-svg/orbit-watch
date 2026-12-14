# Weather, Earth-observation and inert-remnant illustrations

These are original, self-contained glTF 2.0 exterior illustrations for **categories**, not identifications of individual catalog objects. They carry no flight configuration or attitude telemetry. Texture patterns are newly drawn, not photographs. NASA and NOAA reference images and geometry are **not** embedded.

| Asset | Visual reference | Authored X × Y × Z bounding box (m) | Triangles |
| --- | --- | --- | ---: |
| `weather.glb` | NOAA/NASA GOES-R series, deployed | 15.318 × 12.051 × 7.850 | 5,654 |
| `eo.glb` | NASA/USGS Landsat 9, deployed | 14.118 × 4.596 × 2.980 | 3,264 |
| `rocket.glb` | Generic inert orbital remnant | 2.128 × 6.040 × 2.128 | 2,640 |

Coordinates are Y-up; spacecraft wings extend toward +X. These bounds measure the illustrations, including deployed appendages, not certified dimensions of real spacecraft. Viewers can center and fit each asset independently.

- **Weather:** the asymmetric five-panel wing, instrument deck, side deck and lattice silhouette follow [NOAA’s GOES-R Series Data Book, figure 2-1](https://www.goes-r.gov/downloads/resources/documents/GOES-RSeriesDataBook.pdf#page=23) and [NASA’s interactive GOES-R reference and labeled illustrations](https://science.nasa.gov/mission/goes-spacecraft-3d-model/). Proportions are based on that public visual reference; thermal blankets, optical housings, panel tilt, mounts and surface patterns are stylized. This is not a model of the GOES-U-specific configuration or of every weather satellite.
- **Earth observation:** [NASA’s Landsat 9 fast facts](https://www.nasa.gov/wp-content/uploads/2015/04/landsat_9_fast_facts.pdf#page=1) gives an approximately 4.6 m tall observatory, a 9.8 m deployable solar panel and a 1.2 m Earth shield. The illustration uses those nominal dimensions as anchors, not a uniform rescale of a generic box. The wing and faceted body are informed by [NASA’s mission imagery](https://science.nasa.gov/mission/landsat-9/) and [Landsat 9 visualization gallery](https://science.nasa.gov/svs/landsat-9-3d-visualizations-and-asset-library/). Instrument shapes, colors and panel patterns are illustrative.
- **Orbital remnant:** a fictional, closed, passive shell with paint bands and surface wear. Its size is a display convention only; it does not represent any particular launch vehicle.

## Regenerate

Run `python3 scripts/build-models-observation.py` from the checkout with Python 3.10+, NumPy and Pillow. The generator needs no network access, checks all vertex data for finite values, verifies normal lengths and index bounds, and prints the dimensions, triangle count and byte length for each output. Materials use embedded procedural textures. No external image files, extensions or decoders are required.
