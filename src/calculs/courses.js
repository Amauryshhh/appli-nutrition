// Liste de courses de la semaine, calculée à partir des plats du plan.
// Rien n'est stocké ici : les quantités sont toujours recalculées depuis le plan,
// pour que la liste suive automatiquement les modifications des plats.
// Chaque plat contient déjà ses 2 portions (dîner + déjeuner du lendemain) :
// additionner les plats suffit donc à compter les 2 portions.
import { platRempli } from './planning.js';
import { coutLignes } from './budget.js';
import { rayonDe, ordonnerRayons, nomDuRayon } from './rayons.js';
import { paquetsNecessaires } from './paquets.js';

/**
 * Liste de courses : { rayons: [{ rayon, titre, lignes }], cout, coutAchats, sansPrix }.
 * Les rayons du magasin suivent l'ordre choisi dans les paramètres (ordreRayons).
 * Une ligne = { ingredientId, nom, grammes (besoin de la semaine), cout (€ consommés ou null),
 *               paquet (null, ou { taille, paquets, grammesAchetes, reste }), coutAchat (€ ou null) }.
 * cout = ce qui est mangé (même calcul que le budget) ;
 * coutAchats = ce qui est payé en caisse (paquets entiers ; grammes exacts sans taille de paquet).
 * Seuls les créneaux (jours de cuisine) comptent ; les ingrédients supprimés sont ignorés.
 */
export function listeDeCourses(plats, creneaux, index, ordreRayons) {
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
  const ordre = ordonnerRayons(ordreRayons);
  const parRayon = new Map(ordre.map((c) => [c, []]));
  for (const [ingredientId, grammes] of totaux) {
    const ing = index.get(ingredientId);
    const prix = typeof ing.prixKg === 'number' ? ing.prixKg : null;
    const cout = prix === null ? null : (grammes / 1000) * prix;
    const p = paquetsNecessaires(grammes, ing.grammesParPaquet);
    const paquet = p ? { taille: ing.grammesParPaquet, ...p } : null;
    const coutAchat = prix === null ? null : ((paquet?.grammesAchetes ?? grammes) / 1000) * prix;
    parRayon.get(rayonDe(ing)).push({ ingredientId, nom: ing.nom, grammes, cout, paquet, coutAchat });
  }

  const rayons = ordre.map((rayon) => ({
    rayon,
    titre: nomDuRayon(rayon),
    lignes: parRayon.get(rayon).sort((a, b) => a.nom.localeCompare(b.nom, 'fr')),
  })).filter((r) => r.lignes.length > 0);

  // 3. Coût total (même calcul que le budget).
  const toutes = [...totaux].map(([ingredientId, grammes]) => ({ ingredientId, grammes }));
  const { cout, sansPrix } = coutLignes(toutes, index);
  const coutAchats = rayons.flatMap((r) => r.lignes).reduce((s, l) => s + (l.coutAchat ?? 0), 0);
  return { rayons, cout, coutAchats, sansPrix };
}

/** Coût en caisse des lignes pas encore cochées (ce qu'il reste à acheter, en paquets entiers). */
export function coutRestant(liste, coches) {
  let total = 0;
  for (const r of liste.rayons) {
    for (const l of r.lignes) if (!coches.has(l.ingredientId) && l.coutAchat !== null) total += l.coutAchat;
  }
  return total;
}

/** « 350 g », « 1,2 kg » (au-delà de 1 000 g, arrondi à 0,1 kg près). */
export function formaterQuantite(grammes) {
  if (grammes < 1000) return `${Math.round(grammes)} g`;
  const kg = Math.round(grammes / 100) / 10;
  return `${kg.toLocaleString('fr-FR')} kg`;
}
