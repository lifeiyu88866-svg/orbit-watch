import type { LegacyLocale } from '../legacy';

const locale: LegacyLocale = {
  meta: (n, u, o) => `名称：${n}。出典：${u}。状態：${o}。`,
  count: (n, a, b) => `計 ${n} 組の軌道要素。元期 ${a} ～ ${b}。`,
  archiveEnd: '公開レガシーアーカイブは 2004 年頃で終了しており、現在の軌道要素は含まれません。',
  first: (ep, i, e, m) => `最初の組 ${ep}：軌道傾斜角 ${i}°、離心率 ${e}、平均運動 ${m} rev/day。`,
  middle: (ep, i, m) => `中間の組 ${ep}：軌道傾斜角 ${i}°、平均運動 ${m} rev/day。`,
  last: (ep, i, e, m) => `最後の組 ${ep}：軌道傾斜角 ${i}°、離心率 ${e}、平均運動 ${m} rev/day。`,
  change: (di, de, dm) => `変化（最後 − 最初）：軌道傾斜角 ${di}°、離心率 ${de}、平均運動 ${dm} rev/day。`,
  ranges: (n, i0, i1, m0, m1, e0, e1) => `全アーカイブ ${n} 組の範囲：軌道傾斜角 ${i0}°–${i1}°、平均運動 ${m0}–${m1} rev/day、離心率 ${e0}–${e1}。`,
  yearlyHead: '各年最初の組（軌道傾斜角 / 平均運動）：',
  noSep: 'SGP4 で両方を後の元期へ伝播できなかったため、位置差は表示されません。',
  sep: (at, km) => `SGP4 ECI 位置差（後の元期 ${at}）：${km} km。古い組をその元期へ進め、新しい組は自身の元期で評価します。これは 2 つの履歴要素間の距離であり、衝突最近接距離ではありません。`,
  current: (o, ep, i) => `現在の ${o} 軌道要素の元期は ${ep}、軌道傾斜角 ${i}°。この組はレガシーアーカイブ外のため履歴の代替にはしません。`,
};

export default locale;
