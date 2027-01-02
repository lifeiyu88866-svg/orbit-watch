import type { ChartLocale } from '../charts';

const ja: ChartLocale = {
  rise: '出',
  set: '入り',
  skyLegend: (v, el) => `全天図（最初の通過）：中心が天頂、外周が地平線、上が北、右が東。${v ? '緑線=可視の可能性あり' : '青線=幾何通過'}、ピンク点は最高高度 ${el}°。`,
  compareLegend: (a0, a1, i0, i1) => `比較図：青棒は現在高度（${a0}–${a1} km）、橙点は軌道傾斜角（${i0}°–${i1}°）、それぞれ正規化表示。`,
  screenLegend: (b, cap, m) => `距離タイムライン：最近接対象 ${b} との ECI 距離（上限 ${cap} km、赤破線はしきい値、ピンク点は最接近 ${m} km）。`,
  noSat: '衛星が選択されていません。',
  trackTitle: (n) => `${n} 地上軌跡（過去45分 → 今後90分、黄点は直下点）`,
  inc: '傾斜角',
  mm: '平均運動',
  historyLegend: (c, i0, i1, m0, m1) => `推移図（${c} サンプル）：青線は傾斜角 ${i0}°–${i1}°、橙線は平均運動 ${m0}–${m1} rev/day（各アーカイブ範囲で正規化）。ホバーで値表示、クリックでその元期へ移動。`,
};

export default ja;
