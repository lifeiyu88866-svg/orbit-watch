import type { ChartLocale } from '../charts';

const fr: ChartLocale = {
  rise: 'lever',
  set: 'coucher',
  skyLegend: (v, el) => `Carte du ciel (premier passage affiché) : zénith au centre, horizon au bord, nord en haut, est à droite ; ${v ? 'vert = probablement visible' : 'bleu = passage géométrique'}, point rose culmination ${el}°.`,
  compareLegend: (a0, a1, i0, i1) => `Graphique comparatif : barres bleues altitude actuelle (${a0}–${a1} km), points orange inclinaison (${i0}°–${i1}°), chacun normalisé.`,
  screenLegend: (b, cap, m) => `Chronologie de séparation face à l’objet le plus proche ${b} : distance ECI plafonnée à ${cap} km, ligne rouge pointillée = seuil, point rose = rapprochement maximal ${m} km.`,
  noSat: 'Aucun satellite sélectionné.',
  trackTitle: (n) => `${n} : trace au sol (45 min passées → 90 min suivantes, point jaune = point sous-satellite)`,
  inc: 'inclinaison',
  mm: 'moyen mouvement',
  historyLegend: (c, i0, i1, m0, m1) => `Graphique d’évolution (${c} échantillons) : bleu inclinaison ${i0}°–${i1}°, orange moyen mouvement ${m0}–${m1} rev/day, chacun normalisé sur sa plage d’archive. Survolez pour les valeurs, cliquez pour aller à cette époque.`,
};

export default fr;
