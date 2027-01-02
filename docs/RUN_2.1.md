# ORBIT WATCH 2.1 run instructions

## Windows

1. To run the current branch from source, install [Node.js 24 or later](https://nodejs.org/).
2. Open Command Prompt or PowerShell in this folder.
3. Run:

```bat
npm ci
npm test
npm run dev
```

4. Open Chrome or Edge at http://127.0.0.1:5173.

`npm start` builds the production files and serves them at http://127.0.0.1:4173. Do not open `index.html` from the file explorer.

## What to try

- Starlink loads CelesTrak `GROUP=starlink`. If CelesTrak returns HTTP 403 because the file has not changed, and this browser already stored a successful download, the status says cached and the previous elements stay. A timeout or a dropped connection is retried with increasing waits. Offline waits until the browser is online again.
- Stations opens the SatNOGS layer. Click a green or dim marker, or a row in the station list. The card shows the name, id, coordinates, status, source, and retrieval time. Close hides the card.
- The ISS and the satellite you select still update on every frame. The rest of the Starlink shell updates when the worker finishes a pass.

## 中文

1. 从当前分支源码运行时，请安装 Node.js 24 或更高版本。
2. 在项目目录执行 `npm ci`，然后 `npm run dev`。
3. 用 Chrome 或 Edge 打开 http://127.0.0.1:5173。
4. “星链”加载失败时会说明原因。若浏览器里已经有一份成功下载的数据，403（数据未更新）会继续显示那一份，并标明 cached。点击地面站可看到名称、编号、经纬度、在线状态、数据来源和更新时间。列表中的站点会把地球转到该站。
