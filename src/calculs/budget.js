// Coût des plats et de la semaine, à partir du prix au kg (facultatif) des ingrédients.
// Un ingrédient sans prix n'est pas inventé : il est compté à part (« sansPrix »),
// et l'appli signale que le coût est sous-estimé.
import { platRempli } from './planning.js';

/** Coût d'une liste de lignes { ingredientId, grammes } : { cout (€), sansPrix: [ids] }. */
export function coutLignes(lignes, index) {
  let cout = 0;
  const sansPrix = [];
  for (const l of lignes ?? []) {
    const ing = index.get(l.ingredientId);
    if (!ing) continue;
    if (typeof ing.prixKg === 'number') cout += (l.grammes / 1000) * ing.prixKg;
    else sansPrix.push(l.ingredientId);
  }
  return { cout, sansPrix: [...new Set(sansPrix)] };
}

/** Coût d'un plat (ses 2 portions). */
export function coutPlat(plat, index) {
  return coutLignes(plat?.ingredients, index);
}

/** Coût de la semaine : somme des plats des créneaux (ingrédients sans prix comptés une fois). */
export function coutSemaine(plats, creneaux, index) {
  let cout = 0;
  const sansPrix = new Set();
  for (const c of creneaux) {
    const plat = plats?.[c.jour];
    if (!platRempli(plat)) continue;
    const r = coutPlat(plat, index);
    cout += r.cout;
    r.sansPrix.forEach((id) => sansPrix.add(id));
  }
  return { cout, sansPrix: [...sansPrix] };
}

/** « 4,20 € » */
export function formaterEuros(montant) {
  return `${montant.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
}

/**
 * Coefficient « bon marché » d'un ingrédient pour le tirage au sort, comparé aux autres
 * ingrédients de sa catégorie qui ont un prix :
 *   moins cher que la moyenne → jusqu'à × 2 ; plus cher → jusqu'à × 0,5 ; sans prix → × 1.
 * Formule : moyenne ÷ prix, bornée entre 0,5 et 2.
 */
export function coefficientPrix(ing, ingredientsMemeCategorie) {
  if (typeof ing.prixKg !== 'number' || ing.prixKg <= 0) return 1;
  const prix = ingredientsMemeCategorie.map((i) => i.prixKg).filter((p) => typeof p === 'number' && p > 0);
  if (prix.length < 2) return 1;
  const moyenne = prix.reduce((s, p) => s + p, 0) / prix.length;
  return Math.min(2, Math.max(0.5, moyenne / ing.prixKg));
}
