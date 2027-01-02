# 太空监控中心 · ORBIT WATCH

在三维地球上追踪国际空间站（ISS）等卫星，查看它们下次何时飞过你的城市。

Track satellites on a 3D globe and find the next pass of the International Space Station (ISS) over your city.

## 稳定版下载 / Stable downloads

[Windows (.exe) · Android (.apk)](https://github.com/lifeiyu88866-svg/orbit-watch/releases/latest)

在发布页的 **Assets** 下选择 Windows 便携版或 Android 安装包。开发预览可能包含尚未发布的功能。

Under **Assets**, choose the portable Windows app or the Android installer. Some preview features may not be in the stable release.

## 本地开发预览 / Local development preview

[开发分支源码 / Preview source](https://github.com/lifeiyu88866-svg/orbit-watch/tree/cake/earth-moon-model-atlas) · [下载源码 ZIP / Download source ZIP](https://github.com/lifeiyu88866-svg/orbit-watch/archive/refs/heads/cake/earth-moon-model-atlas.zip)

从源码运行本分支，请安装 [Node.js 24 或更高版本](https://nodejs.org/) 和随附的 npm。最低版本由 `@capacitor/cli` 决定，即使只在浏览器中预览，`npm ci` 也会安装它。使用上方的 Windows 或 Android 安装包无需另装 Node.js。

To run this branch from source, install Node.js 24 or later with its bundled npm. The minimum comes from `@capacitor/cli`, which `npm ci` installs even for browser previews. The Windows and Android downloads above need no separate Node.js installation.

**开发环境实测 / Tested development environment** — Node.js 24.22.3 · npm 11.19.1

解压源码，在含有 `package.json` 的目录打开终端，依次运行以下命令。

Extract the source ZIP, open a terminal in the folder containing `package.json` and run both commands in order.

```sh
npm ci
npm start
```

终端显示本地地址后，保持终端开启，访问 <http://127.0.0.1:4173>。首次打开默认选中国际空间站（ISS，NORAD 25544）。**内置快照** 表示当前使用随应用提供的轨道数据。

When the local address appears, leave the terminal open and visit <http://127.0.0.1:4173>. The first visit opens with the ISS (NORAD 25544) selected. **BUNDLED** means the app is using the orbital data shipped with it.

## Solar system atlas / 太阳系

Open **Solar system** in the globe toolbar to explore the Sun and eight planets. Compare orbital distances in AU, open a textured close-up, or step the shared simulation clock by days. Both overview modes enlarge planet markers; the close-up fits each body separately. See the [solar atlas data, credits, and scale notes](docs/SOLAR_ATLAS.md).

在地球视图选择 **太阳系**，可查看太阳和八大行星的轨道、逐颗打开近景，并按天移动模拟时间。总览的标记会放大；近景单独取景，不用屏幕大小比较天体直径。

## Earth–Moon system / 地月系统

Open **Earth–Moon** in the globe view for the true-scale pair, the full sampled lunar orbit, or a tracking close-up of the Moon. Earth and Moon sizes and the centre-to-centre separation use the same scale. The view follows the simulation clock; the +/- one-day controls are useful for exploring phases. Astronomy Engine supplies the geocentric ephemerides, illumination and lunar orientation. The path is sampled in an Earth-fixed basis for the displayed instant. This is a visualization, not live telemetry; terrain relief is enhanced and eclipses are not simulated.

在地球视图点击 **地月系统**，可切换真实比例、完整轨道和月球近景。地球、月球和地月中心距离使用同一比例。距离、月相、月面朝向和日照按模拟时钟计算，不模拟日月食。

## 3D model gallery / 3D 模型图鉴

Open the gallery to rotate any of the 13 assets, choose front/top/side views, and inspect the mesh bounds in metric units. Spacecraft in the main globe are enlarged so they remain visible; the close-up gallery fits each asset independently. Named spacecraft are contemporary or historical exterior references, not certified reconstructions; type models are representative and are not exact renderings of every tracked object. See [model credits and limitations](docs/MODEL_ATLAS.md).

## What you can do

- Rotate, zoom, and pan a day/night Earth. The terminator follows the real sun direction.
- Watch the ISS (NORAD 25544). Its label shows the time the position belongs to and the age of the element set.
- Search the loaded catalog by name or NORAD number, and search CelesTrak for a catalog number or name that is not loaded yet.
- Read altitude, speed, inclination, and period for the selected satellite, plus latitude, longitude, mean apogee/perigee, eccentricity, and the TLE epoch.
- Show that satellite’s orbit, ground track, and visibility footprint.
- Play time forward or backward, change speed, scrub, or return to now.
- Predict when the ISS or any selected satellite crosses the sky at a city or at coordinates you type. Each pass lists rise, culmination, set, duration, max elevation, and a visibility estimate (sunlit satellite in Earth's cylindrical shadow model plus observer sun elevation) in the city’s local time and in UTC.
- Screen close approaches against the closest 40 non-Starlink objects (with presets and a separation timeline chart), build an observation plan for up to four pinned satellites, and export screening/plan/history results as text. Heavy computation runs in a Web Worker.
- See the first shown pass as a polar sky chart (azimuth/elevation, rise/culmination/set), filter passes to likely-visible ones, set the observer from browser geolocation, and export passes as an .ics calendar.
- Switch to a ground-track map (past 45 min to next 90 min), a distribution map, or a density map with a colour scale.
- Filter the catalog by mean altitude and inclination ranges; observer, pins, and the visible-only filter persist across reloads. Share links carry satellite and simulation time.
- Load CelesTrak legacy element archives (through 2004) for 196 satellites, compare first/middle/last sets with an ECI separation, and see inclination/mean-motion evolution charted over the archive.
- Switch to a ground-region search and set a radius in kilometres.
- Fullscreen. Eight languages: 中文, English, 日本語, 한국어, Русский, Español, Português, Français.
- Liquid-glass or solid theme (T), 4K quality mode (Q, remembered), realtime FPS, local/UTC clock, and current exit IP with approximate location (click to use it as the observer). Shortcuts T/Q/M/C/G/S/A/N/R/O toggle theme, quality, model, clouds, graticule, stars, atmosphere, moon, view reset, and auto-rotate; toggles persist.
- Procedural clouds, ocean sun glint, Moon and sun glow, and a detailed 3D model for the selected satellite. Adaptive quality protects frame rate on weaker GPUs.
- **Starlink:** the Starlink button loads CelesTrak `GROUP=starlink` and draws the shells by inclination. Positions update in batches.
- **Distribution:** a flat map of the loaded catalog at the current simulation time.
- **Countdown:** time until the next rise over the chosen city, or until set if the pass has started. The element source and epoch stay on that line.
- **History:** Play history runs the clock backward from now, then forward, and draws the propagated track.
- **Ground stations:** SatNOGS Network stations (`https://network.satnogs.org/api/stations/`). Live data is proxied at `/api/satnogs`. If that fails, the bundled snapshot in `public/data/stations.json` is used and labeled. The UI names the source and the retrieval time.
- **Library:** OMM fields from the element set, plus CelesTrak SATCAT fields when that request succeeds. Empty fields say unknown. Launch-site names are the CelesTrak launch-site table (`public/data/launch-sites.json`).

## Data

Positions are SGP4/SDP4 propagations of [CelesTrak](https://celestrak.org/) GP data (`satellite.js` 7.2.0). The app does not invent latitudes, longitudes, pass times, station coordinates, or catalog facts.

| Input | Source |
| --- | --- |
| Orbital elements | CelesTrak GP, `https://celestrak.org/NORAD/elements/gp.php`, OMM JSON |
| Cities | [GeoNames `cities15000`](https://download.geonames.org/export/dump/cities15000.zip) (CC BY 4.0), including 北京, 上海, and 新加坡 |
| Cities not in that list | OpenStreetMap Nominatim, labeled as OSM |
| Earth imagery | NASA Blue Marble and Earth at Night |

On startup the app shows the bundled snapshot immediately and says so, then replaces it when the live fetch succeeds. The header pill and the pass banner use one of these words:

- **LIVE** — fetched from CelesTrak during this session.
- **CACHED** — the last successful fetch stored in this browser. Not a new download.
- **BUNDLED** — the snapshot shipped in `public/data/fallback-omm.json`. Not a live download.

Each line includes the TLE epoch and how old it is. If the epoch is older than 72 hours, the banner says the elements are stale. Pass times are still computed from those elements. If a city cannot be resolved, or SGP4 cannot propagate the satellite, the panel says so and does not show times.

A browser run on 12 December 2026 loaded live ISS elements with epoch `2026-12-12 10:05:20 UTC` and resolved 北京 to GeoNames 1816670 (39.90750 N, 116.39723 E, `Asia/Shanghai`). The pass list then showed upcoming ISS passes with local and UTC times. Those clock times change whenever the elements or the simulation clock change.

## How to use it

- Drag the Earth to rotate it. Scroll to zoom. **Auto-rotate view** spins the camera only; the map stays Earth-fixed so cities do not slide off the continents.
- The amber marker is the ISS. Cyan markers are the rest of the loaded catalog. Click a marker or a row to select it.
- **Play** runs the simulation clock at the selected speed, including negative speeds. **Now** locks the clock back to your computer’s current UTC. While you have not scrubbed or pressed play, the clock stays on real time even if the page sits open.
- City passes: type `北京`, `上海`, `新加坡`, or another city, then **Resolve**. Chips under the box do the same thing. If several cities match, pick one. The gold marker is that place.
- **Nearby sky** uses the minimum elevation (default 10°). **Ground region** uses the radius. Times are geometric elevation from SGP4; they do not include atmospheric refraction or buildings.
- **Use coordinates** takes the latitude and longitude you type. The timezone, if shown, is the nearest GeoNames city within 400 km and is labeled that way.
- **Load group** can add larger sets such as Starlink. Markers then update in batches so the page keeps responding. Orbit lines are drawn only for the selected satellite.

## Tests

```sh
npm test
```

Vitest checks:

- GeoNames resolution of 北京 (1816670), 上海 (1796236), and 新加坡 (1880252), and a miss for an unknown name.
- Globe axis mapping, dateline track splitting, and footprint radius.
- ISS propagation from the bundled snapshot: altitude, speed, inclination, period, and a position that matches the mean-motion semi-major axis.
- Synthetic rise / culmination / set, a window that must not invent a rise and set, and real ISS passes over the Beijing record.
- Live versus bundled versus missing element wording.

`npm run prepare-data` rebuilds the city list and downloads a CelesTrak snapshot into `public/data/`. It reuses a cached GeoNames extract if available. You do not need to run it to use the app.

## Limits

- SGP4 is a propagation of a TLE, not a GPS feed from the spacecraft. Accuracy falls off after a few days, which is why the epoch age is always shown.
- [GeoNames defines `cities15000`](https://download.geonames.org/export/dump/readme.txt) as cities with more than 15,000 residents or capitals of any size. If a name is missing from the offline index, lookup can fall back to Nominatim, which needs a network and can be rate-limited.
- CelesTrak rejected the group name `noaa` when this snapshot was built. Weather satellites are in the `weather` group instead.
- Starlink and the active catalog are large. The globe stays interactive, but background markers update a few times a second rather than every frame.
- Fullscreen uses the browser Fullscreen API. The window fills the screen only when the browser is allowed to do that.
- This is not for flight safety or operational collision avoidance.

## Licenses and credits

- Application code: use and modify it with this repository.
- Orbital elements: CelesTrak.
- The offline city list is adapted from [GeoNames](https://www.geonames.org/) `cities15000` under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Orbit Watch [selects fields, rounds coordinates and filters alternate names](docs/TECHNICAL_PLAN.md#cities).
- Online geocoding: © OpenStreetMap contributors, via Nominatim.
- Earth images: NASA Visible Earth (Blue Marble, Earth at Night).
- Propagation: `satellite.js` (MIT), Vallado SGP4.

## 使用提示

- 在右侧输入 `北京`、`上海` 或 `新加坡`，点“解析”。过境列表给出升起、最高点、落下、时长和最大仰角，同时显示当地时间和 UTC。倒计时旁边写明根数是实时、缓存还是内置快照，以及 TLE 历元。查不到的城市会明确提示，不会编造时间。
- “星链”从 CelesTrak 加载真实星链根数并分批绘制。“分布图”显示已加载卫星的经纬度。“地面站”使用 SatNOGS 站点；加载失败会写明状态，并在有快照时标明快照时间。“回放”沿 SGP4 历史轨迹播放。“卫星资料库”只显示轨道根数和 CelesTrak SATCAT 里实际有的字段，没有的字段标为未知。

## 开发说明 / Development notes

- `npm start` 会构建并启动本地服务（默认 `http://127.0.0.1:4173`），并转发 Nominatim 城市查询、SatNOGS 地面站与历史根数归档接口。请通过本地地址访问，勿直接打开 `index.html`。
- `npm start` builds and serves the app locally (`http://127.0.0.1:4173` by default) and proxies Nominatim city lookups, SatNOGS ground stations, and legacy TLE archive requests. Open the local URL instead of double-clicking `index.html`.
- `npm run dev` — 开发时自动刷新 / Hot reload at `http://127.0.0.1:5173` by default.
- `npm run typecheck` · `npm test` · `npm run build` — 类型检查、单元测试与生产构建 / Type-check, unit tests, and production build.
- `npm run dist:win` — 本地构建 Windows 便携版 / Build the portable Windows app locally.

### 运维与发版提示 / Operations & release notes

- **多语言与回退（`src/i18n.ts`）**：`en`/`zh` 内置首屏包，`ja`/`ko`/`ru`/`es`/`pt`/`fr` 按需懒加载（`src/i18n-locales/`，共 186 个 key）；次级弹窗（今晚观测、实地指南、离线卡、太阳系、模型图鉴、街道影像）目前提供中英双语文案，其余 6 个语种统一回退为英文。
- **离线壳缓存（`src/sw.js`）**：生产构建预缓存 42 个核心静态资源（`dist/sw.js` `ASSETS`）以及 `/index.html`、`/data/fallback-omm.json` 和 `/data/cities.json`；带 `?retry=` 参数的重试请求绕过缓存，避免污染离线缓存。
- **CSP 开关（`server/http-utils.mjs`）**：默认下发 `content-security-policy-report-only`；启动服务时设置 `CSP_ENFORCE=1`（或 `true` / `yes` / `on`）切换为强制 `content-security-policy`，设置 `CSP_ENFORCE=0`、`false`、`off` 或取消该环境变量即可即时回滚至 `Report-Only`。
- **Android 发版核对**：当前 `android/app/build.gradle` 为 `versionCode 1` / `versionName "1.0"`，与 `package.json`（`2.5.0`）不一致；正式发版前需同步版本号，并复核 `android/app/src/main/AndroidManifest.xml` 中的 `android:allowBackup="true"` 是否符合目标发布策略。
- **Localization & fallback (`src/i18n.ts`)**: `en` and `zh` are built into the boot bundle, while `ja`/`ko`/`ru`/`es`/`pt`/`fr` lazy-load on demand from `src/i18n-locales/` (186 keys each). Secondary dialogs (tonight’s sky, field guide, offline card, solar system, model gallery, and street imagery) currently ship Chinese/English copy and fall back cleanly to English for those 6 locales.
- **Offline shell (`src/sw.js`)**: Production builds precache 42 generated build assets (`dist/sw.js` `ASSETS`) plus `/index.html`, `/data/fallback-omm.json`, and `/data/cities.json`. Asset retry requests with `?retry=` bypass the cache so failed lazy chunks can recover without polluting cached entries.
- **CSP toggle (`server/http-utils.mjs`)**: The server defaults to `content-security-policy-report-only`. Set `CSP_ENFORCE=1` (`true` / `yes` / `on`) to enforce `content-security-policy`, and set `CSP_ENFORCE=0`, `false`, `off`, or unset it to roll back immediately to `Report-Only`.
- **Android release checklist**: `android/app/build.gradle` currently declares `versionCode 1` / `versionName "1.0"` while `package.json` is `2.5.0`; sync the version before releasing and review `android:allowBackup="true"` in `android/app/src/main/AndroidManifest.xml`.

[Design notes](docs/TECHNICAL_PLAN.md) · [Earlier run notes](docs/RUN_3.0.md) · [Changelog](CHANGELOG.md)
