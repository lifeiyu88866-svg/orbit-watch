import type { ChartLocale } from '../charts';

const es: ChartLocale = {
  rise: 'salida',
  set: 'puesta',
  skyLegend: (v, el) => `Carta celeste (primer paso mostrado): cenit en el centro, horizonte en el borde, norte arriba, este a la derecha; ${v ? 'verde = probablemente visible' : 'azul = paso geométrico'}, punto rosa culminación ${el}°.`,
  compareLegend: (a0, a1, i0, i1) => `Gráfico comparativo: barras azules altitud actual (${a0}–${a1} km), puntos naranjas inclinación (${i0}°–${i1}°), normalizados por separado.`,
  screenLegend: (b, cap, m) => `Línea de separación frente al objeto más cercano ${b}: distancia ECI limitada a ${cap} km, línea roja discontinua es el umbral, punto rosa es el acercamiento máximo ${m} km.`,
  noSat: 'Ningún satélite seleccionado.',
  trackTitle: (n) => `${n}: traza terrestre (últimos 45 min → próximos 90 min, punto amarillo es el punto subsatelital)`,
  inc: 'inclinación',
  mm: 'movimiento medio',
  historyLegend: (c, i0, i1, m0, m1) => `Gráfico de evolución (${c} muestras): azul inclinación ${i0}°–${i1}°, naranja movimiento medio ${m0}–${m1} rev/day, cada uno normalizado a su rango del archivo. Pase el cursor para ver valores o haga clic para saltar a esa época.`,
};

export default es;
