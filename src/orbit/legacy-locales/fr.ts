import type { LegacyLocale } from '../legacy';

const locale: LegacyLocale = {
  meta: (n, u, o) => `Nom : ${n}. Source : ${u}. Statut : ${o}.`,
  count: (n, a, b) => `${n} jeux d’éléments. Époques de ${a} à ${b}.`,
  archiveEnd: 'L’archive historique publique s’arrête vers 2004. Le jeu actuel ne fait pas partie de cette archive.',
  first: (ep, i, e, m) => `Premier jeu ${ep} : inclinaison ${i}°, excentricité ${e}, mouvement moyen ${m} rev/day.`,
  middle: (ep, i, m) => `Jeu intermédiaire ${ep} : inclinaison ${i}°, mouvement moyen ${m} rev/day.`,
  last: (ep, i, e, m) => `Dernier jeu ${ep} : inclinaison ${i}°, excentricité ${e}, mouvement moyen ${m} rev/day.`,
  change: (di, de, dm) => `Écart (dernier moins premier) : inclinaison ${di}°, excentricité ${de}, mouvement moyen ${dm} rev/day.`,
  ranges: (n, i0, i1, m0, m1, e0, e1) => `Plages sur ${n} jeux de l’archive : inclinaison ${i0}°–${i1}°, mouvement moyen ${m0}–${m1} rev/day, excentricité ${e0}–${e1}.`,
  yearlyHead: 'Premier jeu de chaque année (inclinaison / mouvement moyen) :',
  noSep: 'SGP4 n’a pas pu propager les deux jeux à l’époque la plus récente ; aucune séparation n’est affichée.',
  sep: (at, km) => `Séparation SGP4 ECI à l’époque la plus récente ${at} : ${km} km. L’ancien jeu est propagé vers cette époque ; le plus récent reste à sa propre époque. Il s’agit de la distance entre deux jeux historiques, pas d’une distance minimale de collision.`,
  current: (o, ep, i) => `Jeu ${o} actuel : époque ${ep}, inclinaison ${i}°. Il est hors de l’archive historique et ne remplace pas l’historique.`,
};

export default locale;
