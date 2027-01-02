# Tiangong and Starlink · exterior illustrations

Generated specifically for Orbit Watch using original geometry, procedural cell textures and PBR materials. No third-party mesh or photograph is embedded. Rebuild from the repository root using Blender 4.3.2:

```sh
blender -b --factory-startup -P scripts/blender-tiangong-starlink.py
```

**Scale.** One unscaled glTF unit is one metre. The glTF +Y axis faces the active side of the blankets. Bounding boxes include rails, end caps and illustrative fittings and are listed in glTF X × Y × Z order. The globe may magnify the objects for visibility. These illustrations do not represent operational attitude, pose, current configuration, engineering drawings or a verified digital twin.

## Tiangong · three-module T configuration

- Model extent: **44.40 × 5.734 × 55.32 m**; 13 named meshes, 24,140 triangles. Three pressure-module assemblies, docking interfaces, a posed external arm, six flexible blankets and ancillary exterior surfaces. The Tianhe wings are shown in their initial positions; visiting spacecraft are omitted.
- [China Manned Space Agency: Tianhe](https://www.cmse.gov.cn/xwzx/zhxw/202105/t20210507_47814.html): 16.6 m axial length and 4.2 m maximum nominal shell diameter. The model measures Tianhe between its two axial port faces, including the node.
- [China National Space Administration: station design](https://www.cnsa.gov.cn/n6758823/n6758838/c10087703/content.html) and [Mengtian](https://www.cnsa.gov.cn/n6758823/n6758838/c6841284/content.html): Wentian 17.90 m, Mengtian 17.88 m, both 4.2 m nominal maximum shell diameter. Laboratory lengths run outward from the node interface to the resource-section end. Added insulation seams, arm and exterior fittings are not part of the nominal shell diameter.
- [CMSA: laboratory wings](https://www.cmse.gov.cn/fxrw/mengtian/mtjj/202211/t20221106_51275.html) and [deployed span](https://www.cmse.gov.cn/fxrw/wtfx/mtjj/202207/t20220728_50417.html): the two laboratories each have two nominal 23 × 6 m blanket envelopes (~138 m² each), plus an illustrated deployment structure to reach a total span just over 55 m. [CMSA: Tianhe wings](https://www.cmse.gov.cn/xwzx/202211/t20221107_51357.html) gives 67 m² per blanket; the 13.4 × 5 m aspect ratio here is an approximation. These are envelope areas, not sums of individual active-cell areas.
- Section transitions, surface seams, thermal finishes, handrails, arm pose, support geometry and cell patterns are visual approximations. The wing pose is static, not a reconstruction of any particular overflight.

## Starlink · representative V2 Mini (F9-2)

- Model extent: **4.107 × 0.372 × 28.644 m**; 4 named meshes, 2,516 triangles. The nominal bus is 4.1 × 2.7 × 0.32 m; each of two opposing arrays is nominally 12.8 × 4.1 m. The model includes illustrative hinge spacing, edge rails, surface subdivisions and a dark photovoltaic texture. Those fittings and the resulting overall bounds are not measured flight dimensions.
- Dimensions: [NASA Technical Reports Server, SCAF 2026, “LC Physical Characteristics”](https://ntrs.nasa.gov/api/citations/20260002029/downloads/SCAF_2026.pdf#page=27); see also the [Naval Postgraduate School-hosted NGSO SATCOM study, p. 8](https://dair.nps.edu/bitstream/123456789/5198/1/SYM-AM-24-180.pdf#page=8). Appearance informed by [SpaceX, brightness mitigation best practices](https://starlink.com/public-files/BrightnessMitigationBestPracticesSatelliteOperators.pdf). The colors and finishes are artistic approximations, not calibrated reflectance.
- This single illustrative variant is **not** an exact match for each catalog ID, earlier generations, newer variants or a specific satellite. Equipment placement is generalized. No dimensions should be inferred from small surface details.
