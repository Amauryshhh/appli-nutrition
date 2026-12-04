// Historique : moyennes par semaine (kcal, protéines) et évolution du poids.
import { totalJour, decalerJour, versDate } from './journal.js';

const MS_PAR_JOUR = 86_400_000;
/** Nombre de jours entre deux dates « AAAA-MM-JJ » (b − a). */
const ecartJours = (a, b) => Math.round((versDate(b) - versDate(a)) / MS_PAR_JOUR);

/** Les n lundis qui finissent par « dernierLundi », du plus ancien au plus récent. */
export function lundisDeLaPeriode(dernierLundi, n) {
  return Array.from({ length: n }, (_, i) => decalerJour(dernierLundi, -7 * (n - 1 - i)));
}

/**
 * Moyennes quotidiennes de chaque semaine : [{ semaine, jours, kcal, proteines }].
 * - seuls les repas VALIDÉS comptent (même règle que la vue du jour) ;
 * - un jour sans aucun repas validé est ignoré (et non compté comme 0 kcal) :
 *   un oubli de saisie ne doit pas faire chuter la moyenne ;
 * - semaine sans aucun jour saisi → kcal et proteines valent null (pas de barre).
 * journal : toutes les entrées de la période (avec leur date « AAAA-MM-JJ »).
 */
export function moyennesParSemaine(journal, lundis) {
  const parDate = new Map();
  for (const r of journal) {
    if (!parDate.has(r.date)) parDate.set(r.date, []);
    parDate.get(r.date).push(r);
  }
  return lundis.map((semaine) => {
    let jours = 0;
    let kcal = 0;
    let proteines = 0;
    for (let i = 0; i < 7; i++) {
      const repas = parDate.get(decalerJour(semaine, i)) ?? [];
      if (!repas.some((r) => r.statut === 'valide')) continue; // jour non saisi
      const t = totalJour(repas);
      jours++;
      kcal += t.kcal;
      proteines += t.proteines;
    }
    return jours
      ? { semaine, jours, kcal: kcal / jours, proteines: proteines / jours }
      : { semaine, jours: 0, kcal: null, proteines: null };
  });
}

/** Pesées comprises entre deux dates (incluses), triées par date. */
export function peseesDeLaPeriode(pesees, debut, fin) {
  return pesees.filter((p) => p.date >= debut && p.date <= fin).sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Tendance du poids en kg par semaine, sur les « jours » derniers jours avant « aujourdhui ».
 * Régression linéaire (méthode des moindres carrés) : on cherche la droite poids = a × jour + b
 * qui passe au plus près de tous les points. Sa pente a (kg par jour) vaut
 *   a = Σ (x − x̄)(y − ȳ) / Σ (x − x̄)²     (x̄, ȳ : moyennes des jours et des poids)
 * et on la multiplie par 7 pour l'avoir en kg par semaine.
 * Renvoie null s'il y a moins de 2 pesées ou si elles couvrent moins d'une semaine
 * (sur 2 jours, une variation d'eau suffit à fausser la tendance).
 */
export function tendancePoids(pesees, aujourdhui, jours = 28) {
  const debut = decalerJour(aujourdhui, -jours);
  const points = peseesDeLaPeriode(pesees, debut, aujourdhui);
  if (points.length < 2 || ecartJours(points[0].date, points.at(-1).date) < 7) return null;
  const xs = points.map((p) => ecartJours(points[0].date, p.date));
  const ys = points.map((p) => p.poidsKg);
  const xMoy = xs.reduce((s, x) => s + x, 0) / xs.length;
  const yMoy = ys.reduce((s, y) => s + y, 0) / ys.length;
  let num = 0;
  let den = 0;
  xs.forEach((x, i) => {
    num += (x - xMoy) * (ys[i] - yMoy);
    den += (x - xMoy) ** 2;
  });
  return (num / den) * 7;
}

/** « −0,4 kg par semaine », « stable » (moins de 0,1 kg par semaine). */
export function texteTendance(kgParSemaine) {
  if (kgParSemaine === null) return 'Pas assez de pesées (au moins 2, sur une semaine ou plus).';
  if (Math.abs(kgParSemaine) < 0.1) return 'Tendance : stable';
  const signe = kgParSemaine > 0 ? '+' : '−';
  const valeur = Math.abs(kgParSemaine).toLocaleString('fr-FR', { maximumFractionDigits: 1, minimumFractionDigits: 1 });
  return `Tendance : ${signe}${valeur} kg par semaine`;
}
