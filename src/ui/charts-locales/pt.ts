import type { ChartLocale } from '../charts';

const pt: ChartLocale = {
  rise: 'nascer',
  set: 'pôr',
  skyLegend: (v, el) => `Carta celeste (primeira passagem exibida): zênite no centro, horizonte na borda, norte acima, leste à direita; ${v ? 'verde = provavelmente visível' : 'azul = passagem geométrica'}, ponto rosa culminação ${el}°.`,
  compareLegend: (a0, a1, i0, i1) => `Gráfico comparativo: barras azuis altitude atual (${a0}–${a1} km), pontos laranjas inclinação (${i0}°–${i1}°), normalizados separadamente.`,
  screenLegend: (b, cap, m) => `Linha de separação frente ao objeto mais próximo ${b}: distância ECI limitada a ${cap} km, linha vermelha tracejada é o limite, ponto rosa é a aproximação máxima ${m} km.`,
  noSat: 'Nenhum satélite selecionado.',
  trackTitle: (n) => `${n}: traço no solo (últimos 45 min → próximos 90 min, ponto amarelo é o ponto subsatélite)`,
  inc: 'inclinação',
  mm: 'movimento médio',
  historyLegend: (c, i0, i1, m0, m1) => `Gráfico de evolução (${c} amostras): azul inclinação ${i0}°–${i1}°, laranja movimento médio ${m0}–${m1} rev/day, cada um normalizado à sua faixa do arquivo. Passe o cursor para valores ou clique para ir a essa época.`,
};

export default pt;
