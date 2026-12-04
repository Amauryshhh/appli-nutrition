// Semainier de l'écran Jour : un petit anneau par jour de la semaine, qui dit d'un coup d'œil
// si la journée a tenu l'objectif de calories.
import { totalJour, decalerJour } from './journal.js';
import { lundiDeLaSemaine } from './planning.js';

// Tolérance autour de l'objectif : ±10 % compte comme « atteint ».
export const TOLERANCE_JOUR = 0.1;

/**
 * État d'un jour à partir des kcal mangées (repas validés) et de l'objectif :
 * - 'vide'    : rien de validé ;
 * - 'partiel' : en dessous de 90 % de l'objectif (journée en cours ou trop peu mangé) ;
 * - 'atteint' : entre 90 % et 110 % ;
 * - 'depasse' : au-delà de 110 %.
 * part = remplissage de l'anneau, de 0 à 1.
 */
export function etatJour(kcal, objectif) {
  if (!kcal || !objectif) return { etat: 'vide', part: 0 };
  const ratio = kcal / objectif;
  if (ratio > 1 + TOLERANCE_JOUR) return { etat: 'depasse', part: 1 };
  if (ratio >= 1 - TOLERANCE_JOUR) return { etat: 'atteint', part: 1 };
  return { etat: 'partiel', part: ratio };
}

/**
 * Les 7 jours (lundi → dimanche) de la semaine qui contient `date`, avec leur état.
 * journal : les repas de la semaine (tous statuts : totalJour ne garde que les validés).
 */
export function semainier(date, journal, objectifKcal) {
  const lundi = lundiDeLaSemaine(date);
  return Array.from({ length: 7 }, (_, i) => {
    const jour = decalerJour(lundi, i);
    const kcal = totalJour(journal.filter((r) => r.date === jour)).kcal;
    return { date: jour, ...etatJour(kcal, objectifKcal) };
  });
}
