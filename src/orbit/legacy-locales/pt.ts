import type { LegacyLocale } from '../legacy';

const locale: LegacyLocale = {
  meta: (n, u, o) => `Nome: ${n}. Fonte: ${u}. Estado: ${o}.`,
  count: (n, a, b) => `${n} conjuntos de elementos. Épocas de ${a} a ${b}.`,
  archiveEnd: 'O arquivo histórico público termina por volta de 2004. O conjunto atual não faz parte deste arquivo.',
  first: (ep, i, e, m) => `Primeiro conjunto ${ep}: inclinação ${i}°, excentricidade ${e}, movimento médio ${m} rev/day.`,
  middle: (ep, i, m) => `Conjunto intermediário ${ep}: inclinação ${i}°, movimento médio ${m} rev/day.`,
  last: (ep, i, e, m) => `Último conjunto ${ep}: inclinação ${i}°, excentricidade ${e}, movimento médio ${m} rev/day.`,
  change: (di, de, dm) => `Variação (último menos primeiro): inclinação ${di}°, excentricidade ${de}, movimento médio ${dm} rev/day.`,
  ranges: (n, i0, i1, m0, m1, e0, e1) => `Faixas de todo o arquivo em ${n} conjuntos: inclinação ${i0}°–${i1}°, movimento médio ${m0}–${m1} rev/day, excentricidade ${e0}–${e1}.`,
  yearlyHead: 'Primeiro conjunto de cada ano (inclinação / movimento médio):',
  noSep: 'O SGP4 não conseguiu propagar ambos os conjuntos até a época posterior, então nenhuma separação é exibida.',
  sep: (at, km) => `Separação SGP4 ECI na época posterior ${at}: ${km} km. O conjunto mais antigo é propagado até essa época; o mais recente permanece na sua própria época. Trata-se da distância entre dois conjuntos históricos, não de uma distância mínima de colisão.`,
  current: (o, ep, i) => `Conjunto ${o} atual: época ${ep}, inclinação ${i}°. Está fora do arquivo histórico e não substitui o histórico.`,
};

export default locale;
