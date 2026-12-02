// Liste de courses de la semaine, calculée à partir des plats du plan.
// Rien n'est stocké ici : les quantités sont toujours recalculées depuis le plan,
// pour que la liste suive automatiquement les modifications des plats.
// Chaque plat contient déjà ses 2 portions (dîner + déjeuner du lendemain) :
// additionner les plats suffit donc à compter les 2 portions.
import { platRempli } from './planning.js';
import { coutLignes } from './budget.js';

// Rayons = catégories des ingrédients, dans l'ordre d'affichage.
export const RAYONS = [
  ['proteine', 'Protéines'],
  ['feculent', 'Féculents'],
  ['legume', 'Légumes'],
  ['sauce', 'Sauces et assaisonnements'],
  ['autre', 'Autres'],
];

/**
 * Liste de courses : { rayons: [{ categorie, titre, lignes }], cout, sansPrix }.
 * Une ligne = { ingredientId, nom, grammes (total de la semaine), cout (€ ou null) }.
 * Seuls les créneaux (jours de cuisine) comptent ; les ingrédients supprimés sont ignorés.
 */
export function listeDeCourses(plats, creneaux, index) {
  // 1. Additionner les grammes de chaque ingrédient sur tous les plats.
  const totaux = new Map(); // ingredientId → grammes
  for (const c of creneaux) {
    const plat = plats?.[c.jour];
    if (!platRempli(plat)) continue;
    for (const l of plat.ingredients) {
      if (!index.has(l.ingredientId)) continue;
      totaux.set(l.ingredientId, (totaux.get(l.ingredientId) ?? 0) + l.grammes);
    }
  }

  // 2. Construire les lignes (avec leur coût) et les ranger par rayon.
  const parRayon = new Map(RAYONS.map(([c]) => [c, []]));
  for (const [ingredientId, grammes] of totaux) {
    const ing = index.get(ingredientId);
    const cout = typeof ing.prixKg === 'number' ? (grammes / 1000) * ing.prixKg : null;
    const rayon = parRayon.has(ing.categorie) ? ing.categorie : 'autre';
    parRayon.get(rayon).push({ ingredientId, nom: ing.nom, grammes, cout });
  }

  const rayons = RAYONS.map(([categorie, titre]) => ({
    categorie,
    titre,
    lignes: parRayon.get(categorie).sort((a, b) => a.nom.localeCompare(b.nom, 'fr')),
  })).filter((r) => r.lignes.length > 0);

  // 3. Coût total (même calcul que le budget).
  const toutes = [...totaux].map(([ingredientId, grammes]) => ({ ingredientId, grammes }));
  const { cout, sansPrix } = coutLignes(toutes, index);
  return { rayons, cout, sansPrix };
}

/** Coût des lignes pas encore cochées (ce qu'il reste à acheter). */
export function coutRestant(liste, coches) {
  let total = 0;
  for (const r of liste.rayons) {
    for (const l of r.lignes) if (!coches.has(l.ingredientId) && l.cout !== null) total += l.cout;
  }
  return total;
}

/** « 350 g », « 1,2 kg » (au-delà de 1 000 g, arrondi à 0,1 kg près). */
export function formaterQuantite(grammes) {
  if (grammes < 1000) return `${Math.round(grammes)} g`;
  const kg = Math.round(grammes / 100) / 10;
  return `${kg.toLocaleString('fr-FR')} kg`;
}
