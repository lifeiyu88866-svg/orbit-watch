import type { ChartLocale } from '../charts';

const ko: ChartLocale = {
  rise: '뜨기',
  set: '지기',
  skyLegend: (v, el) => `하늘 차트(첫 통과): 중심은 천정, 테두리는 지평선, 위는 북쪽, 오른쪽은 동쪽. ${v ? '초록선=관측 가능' : '파란선=기하 통과'}, 분홍 점은 최고 고도 ${el}°.`,
  compareLegend: (a0, a1, i0, i1) => `비교 차트: 파란 막대는 현재 고도(${a0}–${a1} km), 주황 점은 경사각(${i0}°–${i1}°), 각각 정규화됨.`,
  screenLegend: (b, cap, m) => `거리 타임라인: 최근접 대상 ${b}와의 ECI 거리(상한 ${cap} km, 빨간 점선은 임계값, 분홍 점은 최근접 ${m} km).`,
  noSat: '선택된 위성이 없습니다.',
  trackTitle: (n) => `${n} 지상 궤적(지난 45분 → 다음 90분, 노란 점은 위성 직하점)`,
  inc: '경사각',
  mm: '평균 운동',
  historyLegend: (c, i0, i1, m0, m1) => `변화 차트(${c}개 샘플): 파란선은 경사각 ${i0}°–${i1}°, 주황선은 평균 운동 ${m0}–${m1} rev/day(각 아카이브 범위로 정규화). 마우스를 올리면 값 표시, 클릭하면 해당 역기점으로 이동.`,
};

export default ko;
