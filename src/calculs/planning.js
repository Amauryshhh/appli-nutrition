// Planning de la semaine (batch cooking).
// Je cuisine le soir : le plat du soir est mangé au dîner ET au déjeuner du lendemain.
// Un plat cuisiné = 2 portions identiques, une par repas.
//
// Un plan = { semaine: 'AAAA-MM-JJ' (le lundi), plats: { [jour]: plat }, aValider: bool }
// jour : 0 = lundi … 6 = dimanche (jour où on cuisine).
// Un plat = { nom, recetteId?, ingredients: [{ ingredientId, grammes }] pour LES 2 PORTIONS,
//             verrouille, journalIds: [idDuDiner, idDuDejeunerDuLendemain] }
import { decalerJour, versDate, dateLocale } from './journal.js';
import { alimentsPourPortions } from './recettes.js';

export const PORTIONS_PAR_PLAT = 2;
export const JOURS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
export const JOURS_CUISINE_DEFAUT = [0, 1, 2, 3]; // lundi soir → jeudi soir

/** Lundi de la semaine d'une date « AAAA-MM-JJ ». */
export function lundiDeLaSemaine(date) {
  // getDay() : 0 = dimanche, 1 = lundi… → nombre de jours écoulés depuis lundi
  const depuisLundi = (versDate(date).getDay() + 6) % 7;
  return decalerJour(date, -depuisLundi);
}

export function semaineCourante() {
  return lundiDeLaSemaine(dateLocale());
}

/**
 * Créneaux de la semaine : un par jour de cuisine, dans l'ordre.
 * Exemple (lundi) : { jour: 0, date: lundi, repas: [dîner du lundi, déjeuner du mardi] }.
 * Le plat du dimanche soir sert donc le déjeuner du lundi suivant.
 */
export function creneauxDeLaSemaine(lundi, joursCuisine = JOURS_CUISINE_DEFAUT) {
  return [...new Set(joursCuisine)]
    .sort((a, b) => a - b)
    .map((jour) => {
      const date = decalerJour(lundi, jour);
      return {
        jour,
        date,
        repas: [
          { date, typeRepas: 'diner' },
          { date: decalerJour(date, 1), typeRepas: 'dejeuner' },
        ],
      };
    });
}

/**
 * Ingrédients d'un plat (2 portions) à partir d'une recette de N portions :
 * grammes × 2 ÷ N, arrondis au gramme (au moins 1 g).
 */
export function ingredientsPourPlat(recette) {
  const n = recette.portions > 0 ? recette.portions : 1;
  return recette.ingredients.map((l) => ({
    ingredientId: l.ingredientId,
    grammes: Math.max(1, Math.round((l.grammes * PORTIONS_PAR_PLAT) / n)),
  }));
}

/** Lignes de repas (copie des valeurs, format du journal) pour UNE portion du plat. */
export function alimentsDUnRepas(plat, index) {
  return alimentsPourPortions({ portions: PORTIONS_PAR_PLAT, ingredients: plat.ingredients }, index, 1);
}

/** Un plat est « rempli » s'il a au moins un ingrédient. */
export const platRempli = (plat) => Boolean(plat?.ingredients?.length);

/**
 * « Valider la semaine » : liste des opérations à faire sur le journal.
 * - plat rempli : pour chacun de ses 2 repas, on CRÉE l'entrée si elle n'existe pas,
 *   on la MET À JOUR si elle est encore « prévue », on n'y TOUCHE PAS si je l'ai déjà
 *   validée (mangée) ou sautée ;
 * - plat retiré : on SUPPRIME ses entrées encore « prévues ».
 * journal : Map id → entrée du journal existante.
 * Renvoie [{ action: 'creer' | 'maj' | 'supprimer' | 'garder', jour, k, id?, entree? }]
 * (k = 0 pour le dîner, 1 pour le déjeuner du lendemain).
 */
export function operationsValidation(plan, creneaux, journal, index) {
  const ops = [];
  for (const creneau of creneaux) {
    const plat = plan.plats?.[creneau.jour];
    creneau.repas.forEach((slot, k) => {
      const id = plat?.journalIds?.[k];
      const existante = id !== undefined ? journal.get(id) : undefined;
      if (!platRempli(plat)) {
        if (existante?.statut === 'prevu') ops.push({ action: 'supprimer', jour: creneau.jour, k, id });
        return;
      }
      if (existante && existante.statut !== 'prevu') {
        ops.push({ action: 'garder', jour: creneau.jour, k, id });
        return;
      }
      const entree = {
        ...(existante ?? {}),
        date: slot.date,
        typeRepas: slot.typeRepas,
        nom: plat.nom,
        aliments: alimentsDUnRepas(plat, index),
        statut: 'prevu',
        origine: 'plan',
      };
      delete entree.saisieRapide;
      ops.push(existante ? { action: 'maj', jour: creneau.jour, k, id, entree } : { action: 'creer', jour: creneau.jour, k, entree });
    });
  }
  return ops;
}
