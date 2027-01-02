import type { LegacyLocale } from '../legacy';

const locale: LegacyLocale = {
  meta: (n, u, o) => `Nombre: ${n}. Fuente: ${u}. Estado: ${o}.`,
  count: (n, a, b) => `${n} conjuntos de elementos. Épocas de ${a} a ${b}.`,
  archiveEnd: 'El archivo histórico público termina alrededor de 2004. El conjunto actual no forma parte de este archivo.',
  first: (ep, i, e, m) => `Primer conjunto ${ep}: inclinación ${i}°, excentricidad ${e}, movimiento medio ${m} rev/day.`,
  middle: (ep, i, m) => `Conjunto intermedio ${ep}: inclinación ${i}°, movimiento medio ${m} rev/day.`,
  last: (ep, i, e, m) => `Último conjunto ${ep}: inclinación ${i}°, excentricidad ${e}, movimiento medio ${m} rev/day.`,
  change: (di, de, dm) => `Cambio (último menos primero): inclinación ${di}°, excentricidad ${de}, movimiento medio ${dm} rev/day.`,
  ranges: (n, i0, i1, m0, m1, e0, e1) => `Rangos de todo el archivo en ${n} conjuntos: inclinación ${i0}°–${i1}°, movimiento medio ${m0}–${m1} rev/day, excentricidad ${e0}–${e1}.`,
  yearlyHead: 'Primer conjunto de cada año (inclinación / movimiento medio):',
  noSep: 'SGP4 no pudo propagar ambos conjuntos hasta la época posterior, por lo que no se muestra la separación.',
  sep: (at, km) => `Separación SGP4 ECI en la época posterior ${at}: ${km} km. El conjunto anterior se propaga hasta esa época; el más reciente usa su propia época. Es la distancia entre dos conjuntos históricos, no una distancia de colisión.`,
  current: (o, ep, i) => `Conjunto ${o} actual: época ${ep}, inclinación ${i}°. Está fuera del archivo histórico y no sustituye la historia.`,
};

export default locale;
