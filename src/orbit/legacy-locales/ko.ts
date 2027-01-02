import type { LegacyLocale } from '../legacy';

const locale: LegacyLocale = {
  meta: (n, u, o) => `이름: ${n}. 출처: ${u}. 상태: ${o}.`,
  count: (n, a, b) => `총 ${n}개 궤도요소 세트. 역기점 ${a} ~ ${b}.`,
  archiveEnd: '공개 레거시 아카이브는 2004년경에 끝나며 현재 궤도요소는 포함되지 않습니다.',
  first: (ep, i, e, m) => `첫 번째 세트 ${ep}: 경사각 ${i}°, 이심률 ${e}, 평균 운동 ${m} rev/day.`,
  middle: (ep, i, m) => `중간 세트 ${ep}: 경사각 ${i}°, 평균 운동 ${m} rev/day.`,
  last: (ep, i, e, m) => `마지막 세트 ${ep}: 경사각 ${i}°, 이심률 ${e}, 평균 운동 ${m} rev/day.`,
  change: (di, de, dm) => `변화(마지막 − 처음): 경사각 ${di}°, 이심률 ${de}, 평균 운동 ${dm} rev/day.`,
  ranges: (n, i0, i1, m0, m1, e0, e1) => `전체 아카이브 ${n}개 범위: 경사각 ${i0}°–${i1}°, 평균 운동 ${m0}–${m1} rev/day, 이심률 ${e0}–${e1}.`,
  yearlyHead: '연도별 첫 세트(경사각 / 평균 운동):',
  noSep: 'SGP4로 두 세트를 나중 역기점까지 전파할 수 없어 위치 차이를 표시하지 않습니다.',
  sep: (at, km) => `나중 역기점 ${at}에서의 SGP4 ECI 위치 차이: ${km} km. 이전 세트를 해당 역기점으로 전파하고 새 세트는 자체 역기점을 사용합니다. 이는 두 과거 궤도요소 간 거리이며 충돌 최근접 거리가 아닙니다.`,
  current: (o, ep, i) => `현재 ${o} 세트 역기점 ${ep}, 경사각 ${i}°. 이 세트는 레거시 아카이브 밖이므로 과거 이력 대신 사용하지 않습니다.`,
};

export default locale;
