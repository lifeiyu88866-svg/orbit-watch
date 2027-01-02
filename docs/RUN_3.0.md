# ORBIT WATCH 1.0 run instructions

## Windows

1. To run the current branch from source, install [Node.js 24 or later](https://nodejs.org/).
2. In this folder:

```bat
npm ci
npm test
npm run dev
```

3. Open Chrome or Edge at http://127.0.0.1:5173.

`npm start` serves the production build at http://127.0.0.1:4173.

Browser verification (needs a local Chrome/Chromium): start the production server, then run `CHROME_PATH=/path/to/chrome npm run browser-check`. It drives the real page and reports pass/fail per check. Keyboard: Space play/pause, Left/Right arrows step the clock 1 minute (Shift: 10 minutes), F fullscreen.

## What the new controls do

- Screen selected satellite: a close-approach screen for the satellite you selected, against the 40 non-Starlink objects that come closest during the window (ranked first on 10 min coarse samples). Read the notes in the panel. It is not a collision warning.
- Density: a map of how many loaded catalog satellites fall in each 10° cell. Stations are not included; Starlink counts only the satellites already positioned, and the title states both numbers.
- Pin selected: add up to four satellites to the orbit comparison. Their ground tracks are drawn on the globe.
- Build plan: upcoming geometric passes for the pinned satellites over the city you resolved.
- Load historical elements: for the ISS, and for other satellites that have a CelesTrak legacy zip, loads those archived two-line elements (generally through 2004). The panel shows the source, the epoch range, and the difference between the first and last archived sets. If this browser cannot download the zip, the ISS still uses the bundled copy of `zarya.zip`. A satellite with no public legacy archive is told that, and no substitute history is drawn.
- Console: show or hide panels. The choice remains after a reload.

## 中文

1. 从当前分支源码运行时，请安装 Node.js 24 或更高版本。
2. 在项目目录执行 `npm ci`，然后 `npm run dev`。
3. 用 Chrome 或 Edge 打开 http://127.0.0.1:5173。
4. “筛选当前卫星”是接近筛选，不是碰撞预警；比较的是窗口内最接近的 40 个非 Starlink 目标（先以 10 分钟粗采样排序）。密度图统计已经加载的目录卫星，观测站不计入，并写明数量。国际空间站的“加载历史根数”使用 CelesTrak 2004 年以前的公开历史根数，最早与最晚两套的位置差为 ECI 直算距离。没有公开历史档案的卫星会直接说明，不用当前根数冒充历史数据。
