// Calculs sur les recettes.
// Une recette est un MODÈLE : elle pointe vers les ingrédients actuels de la base
// ({ ingredientId, grammes } pour la recette ENTIÈRE) et non vers une copie.
// Si je corrige les valeurs d'un ingrédient, toutes mes recettes en profitent.
// (Le journal, lui, garde une copie : c'est un historique.)
import { macrosPourQuantite } from './ingredients.js';
import { TYPES_REPAS, MACROS, alimentDepuisIngredient } from './journal.js';

const zero = () => ({ kcal: 0, proteines: 0, glucides: 0, lipides: 0 });

/** Index id → ingrédient, pour retrouver vite les ingrédients d'une recette. */
export function indexerIngredients(ingredients) {
  return new Map(ingredients.map((ing) => [ing.id, ing]));
}

/**
 * Total de la recette ENTIÈRE.
 * Renvoie { total, manquants } : manquants = nombre d'ingrédients qui n'existent plus
 * dans la base (supprimés) ; ils ne comptent pas dans le total.
 */
export function totalRecette(recette, index) {
  const total = zero();
  let manquants = 0;
  for (const ligne of recette.ingredients ?? []) {
    const ing = index.get(ligne.ingredientId);
    if (!ing) {
      manquants++;
      continue;
    }
    const m = macrosPourQuantite(ing, ligne.grammes ?? 0);
    for (const cle of MACROS) total[cle] += m[cle];
  }
  return { total, manquants };
}

/** Valeurs pour UNE portion : total ÷ nombre de portions. */
export function parPortion(total, portions) {
  const n = portions > 0 ? portions : 1;
  const r = zero();
  for (const cle of MACROS) r[cle] = total[cle] / n;
  return r;
}

/**
 * Lignes de repas (format du journal) pour « nbPortions » portions de la recette.
 * Grammes = grammes de la recette × nbPortions ÷ portions, arrondis au gramme
 * (au moins 1 g, pour ne pas perdre un ingrédient utilisé en petite quantité).
 * Les ingrédients supprimés de la base sont ignorés.
 */
export function alimentsPourPortions(recette, index, nbPortions = 1) {
  const portions = recette.portions > 0 ? recette.portions : 1;
  const aliments = [];
  for (const ligne of recette.ingredients ?? []) {
    const ing = index.get(ligne.ingredientId);
    if (!ing) continue;
    const grammes = Math.max(1, Math.round((ligne.grammes * nbPortions) / portions));
    aliments.push(alimentDepuisIngredient(ing, grammes));
  }
  return aliments;
}

/** Vérifie une recette avant enregistrement. Renvoie la liste des erreurs. */
export function validerRecette(recette) {
  const erreurs = [];
  if (!recette.nom || !recette.nom.trim()) erreurs.push('Le nom est obligatoire.');
  if (!TYPES_REPAS.some(([t]) => t === recette.typeRepas)) erreurs.push('Choisis le type de repas.');
  if (!(Number.isInteger(recette.portions) && recette.portions >= 1)) {
    erreurs.push('Le nombre de portions doit être un nombre entier (1 ou plus).');
  }
  const lignes = recette.ingredients ?? [];
  if (lignes.length === 0) erreurs.push('Ajoute au moins un ingrédient.');
  if (lignes.some((l) => !(l.grammes > 0))) erreurs.push('Indique une quantité en grammes pour chaque ingrédient.');
  return erreurs;
}

/** Recettes triées par nom (ordre alphabétique français). */
export function trierRecettes(recettes) {
  return [...recettes].sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
}
