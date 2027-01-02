# Earth and Moon surface assets

The two GLBs are **normalized scene geometry**, not metre-scale CAD files. One scene unit is the WGS 84 equatorial radius (6,378,137 m). Both use the same distance scale for the bodies and their relief. This is not a claim about orbital distances, time-dependent surface appearance, or map accuracy in the application.

- **Earth:** WGS 84 reference ellipsoid (inverse flattening 298.257223563), with positive [NOAA/NGDC ETOPO5](https://www.ngdc.noaa.gov/mgg/global/etopo5.HTML) land elevation along the geodetic normal. Negative elevations are clamped to sea level; the data are not a current survey or a geoid correction. No vertical exaggeration. The central meridian on the equator is +X, east 90° is −Z and north is +Y. The surrounding orbit/marker code still uses a spherical approximation.
- **Moon:** [NASA Scientific Visualization Studio, CGI Moon Kit](https://svs.gsfc.nasa.gov/4720/), Lunar Reconnaissance Orbiter Lunar Orbiter Laser Altimeter (LOLA) 16 pixels/degree elevation, prepared by Ernie Wright. Values are unsigned half-metres above a 1,727,400 m radius, with mean reference radius 1,737,400 m. No vertical exaggeration. Local +Z is the center of the lunar near side for the viewer's Earth-facing orientation. This does not simulate libration.
- The GLBs use one mesh each, no node transform, 384 × 192 longitudinal/latitudinal divisions, 146,688 outward-facing triangles, seam-matched normals, and separate UVs at either side of the date line. A low-pass filter suppresses aliasing during terrain resampling. Small craters and individual mountain peaks are not resolved by this mesh. Colors are sampled from the project's existing day/Moon images as a low-resolution fallback when the external textures are not used.
- Surface images in the app stay in their original files, not duplicated inside the GLBs. Their UV convention expects Three.js TextureLoader's default vertical flip (north at v=1). The GLBs require EXT_meshopt_compression, supported by the bundled loader. The appearance is illustrative, not a photometric measurement.

## Apollo landing sites

Solar Atlas → Earth → Open Earth–Moon → Moon close-up → Apollo sites. The guide needs the bundled Moon mesh and photo. The [NASA NSSDCA table](https://nssdc.gsfc.nasa.gov/planetary/lunar/lunar_sites.html) gives LRO-derived **Lunar Module** positions for Apollo 11, 12, 14, 15, 16 and 17 in planetocentric degrees north and east, Mean Earth/Polar Axis, DE421 (Wagner et al., 2017). Negative longitudes are west.

The 8192 × 4096 image runs from 180°W to 180°E, north at the top. Mare Crisium lies northeast and Tycho southwest of the map centre, consistent with [NASA’s landing map](https://nssdc.gsfc.nasa.gov/planetary/lunar/moon_landing_map.jpg). The mesh maps east, north and the prime meridian to local +X, +Y and +Z. The guide uses the current lunar rotation and intersects the radial direction with the mesh. The ring marks a coordinate, not a resolved lander. The map samples about 1.3 km per pixel at the equator. The mesh is coarser and registration is approximate. Lighting and time are unchanged.

## Reproduction

Run from the repository root after installing the project dependencies. The generator uses Python 3 with NumPy, SciPy and Pillow, and Node with meshoptimizer 1.1.1 (available in the project's lockfile). Download the two original public datasets into a separate, untracked directory. The generator uses only these and the two existing color textures.

```sh
mkdir -p .cache/planet-data
curl -fL https://www.ngdc.noaa.gov/mgg/global/relief/ETOPO5/TOPO/ETOPO5/ETOPO5.DAT -o .cache/planet-data/ETOPO5.DAT
curl -fL https://svs.gsfc.nasa.gov/vis/a000000/a004700/a004720/ldem_16_uint.tif -o .cache/planet-data/ldem_16_uint.tif
python3 scripts/planet-surfaces.py .cache/planet-data
```

Input checksums (SHA-256):

- ETOPO5.DAT: `471d3dd534144aa9a6551fe3e76320a06a45dade6fd8d45f7d6ad981d59f93c3`
- ldem_16_uint.tif: `45a2b32d56e81ed30db07fead8abc842b249b6511219d9ca2c53f81bc2dc5d62`

Data citation: National Geophysical Data Center, 1993. *5-minute Gridded Global Relief Data (ETOPO5)*. National Geophysical Data Center, NOAA. [doi:10.7289/V5D798BF](https://doi.org/10.7289/V5D798BF). [NOAA file layout and geographic registration](https://www.ngdc.noaa.gov/mgg/global/relief/ETOPO5/TOPO/ETOPO5/ETOPO5.txt). Source data and imagery are credited to their respective creators; no endorsement is implied.
