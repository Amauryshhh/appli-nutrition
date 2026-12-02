// Générateur de menus : propose les plats cuisinés de la semaine.
//
// Principe :
// 1. Cible d'un repas planifié : on enlève des objectifs du jour la part réservée aux repas
//    non planifiés (petit-déjeuner, collations : 30 % par défaut), et on partage le reste
//    entre les 2 repas planifiés du jour (dîner + déjeuner). Un plat étant mangé deux fois
//    à l'identique, la même cible vaut pour ses deux portions.
// 2. Deux sources de plats :
//    - une recette, dont toutes les quantités sont multipliées par un même coefficient ;
//    - un repas assemblé protéine + féculent + légume + sauce, dont on calcule les grammes.
// 3. Règles de variété : jamais d'exclu, pas deux fois le même plat dans la semaine,
//    pas la même protéine principale deux jours de cuisine de suite, favoris plus souvent.
// 4. Règles de budget : rester sous le budget de la semaine (si les prix sont renseignés),
//    préférer les ingrédients bon marché et réutiliser ceux déjà prévus dans la semaine.
//
// « aleatoire » est une fonction qui renvoie un nombre dans [0, 1) : Math.random dans l'appli,
// une suite fixe dans les tests (pour des résultats reproductibles).
import { macrosPourQuantite } from './ingredients.js';
import { indexerIngredients, totalRecette } from './recettes.js';
import { PORTIONS_PAR_PLAT, ingredientsPourPlat, platRempli } from './planning.js';
import { coutPlat, coutSemaine, coefficientPrix } from './budget.js';

export const PART_NON_PLANIFIEE_DEFAUT = 0.3;
export const REPAS_PLANIFIES_PAR_JOUR = 2;
export const TOLERANCE_KCAL = 0.05; // ± 5 %
export const FACTEUR_FAVORI = 3; // un favori a 3 fois plus de chances d'être tiré

// Grammes PAR PORTION dans un repas assemblé
export const GRAMMES_LEGUME = 150;
export const GRAMMES_SAUCE = 10;
export const BORNES = { proteine: [60, 300], feculent: [30, 400] };

/** Cible (kcal, protéines) d'UN repas planifié. */
export function cibleParRepas(objectifs, partNonPlanifiee = PART_NON_PLANIFIEE_DEFAUT) {
  const part = (1 - partNonPlanifiee) / REPAS_PLANIFIES_PAR_JOUR;
  return { kcal: objectifs.kcal * part, proteines: objectifs.proteines * part };
}

/**
 * Le plat respecte-t-il la cible ? kcal à ± 5 %, et protéines entre 90 % et 150 % de la cible
 * (au-delà, le plat serait déséquilibré : 300 g de thon pour combler des kcal, par exemple).
 */
export function conforme(portion, cible) {
  return (
    Math.abs(portion.kcal - cible.kcal) <= cible.kcal * TOLERANCE_KCAL &&
    portion.proteines >= cible.proteines * 0.9 &&
    portion.proteines <= cible.proteines * 1.5
  );
}

// ---- Outils ----

/** Tire un élément au hasard, chacun avec un poids (plus de poids = plus de chances). */
export function tirerPondere(liste, poids, aleatoire) {
  const total = liste.reduce((s, x) => s + poids(x), 0);
  if (liste.length === 0 || total <= 0) return null;
  let r = aleatoire() * total;
  for (const x of liste) {
    r -= poids(x);
    if (r < 0) return x;
  }
  return liste.at(-1);
}

const poidsFavori = (ing) => (ing.favori ? FACTEUR_FAVORI : 1);
const borner = (x, [min, max]) => Math.min(max, Math.max(min, x));
const arrondir5 = (g) => Math.max(5, Math.round(g / 5) * 5);

/** Protéine principale d'un plat : l'ingrédient de catégorie « protéine » le plus lourd. */
export function proteinePrincipale(plat, index) {
  let meilleure = null;
  for (const l of plat.ingredients ?? []) {
    const ing = index.get(l.ingredientId);
    if (ing?.categorie === 'proteine' && (!meilleure || l.grammes > meilleure.grammes)) meilleure = l;
  }
  return meilleure?.ingredientId ?? null;
}

/**
 * Identifiant d'un plat pour repérer les doublons : la recette ; pour un repas assemblé,
 * protéine + féculent + légume (la sauce seule ne suffit pas à faire un plat différent) ;
 * sinon la liste de ses ingrédients.
 */
export function cleDuPlat(plat) {
  if (plat.recetteId) return `r${plat.recetteId}`;
  if (plat.cle) return plat.cle;
  return `i${[...new Set((plat.ingredients ?? []).map((l) => l.ingredientId))].sort((a, b) => a - b).join('-')}`;
}

/** Valeurs d'UNE portion d'un plat (le plat contient 2 portions). */
export function portionDuPlat(plat, index) {
  const { total } = totalRecette(plat, index);
  const r = {};
  for (const [k, v] of Object.entries(total)) r[k] = v / PORTIONS_PAR_PLAT;
  return r;
}

// ---- Source 1 : recettes ----

/** Recette utilisable : dîner ou déjeuner, tous ses ingrédients existent et aucun n'est exclu. */
export function recetteUtilisable(recette, index) {
  if (recette.typeRepas !== 'diner' && recette.typeRepas !== 'dejeuner') return false;
  if (!recette.ingredients?.length) return false;
  return recette.ingredients.every((l) => index.has(l.ingredientId) && !index.get(l.ingredientId).exclu);
}

/**
 * Plat (2 portions) tiré d'une recette, avec les quantités multipliées par un coefficient
 * pour qu'UNE portion apporte les kcal de la cible. Renvoie null si la recette n'a pas de kcal.
 */
export function platDepuisRecette(recette, index, cible) {
  const base = { ingredients: ingredientsPourPlat(recette) };
  const kcalPortion = totalRecette(base, index).total.kcal / PORTIONS_PAR_PLAT;
  if (!(kcalPortion > 0)) return null;
  const coefficient = cible.kcal / kcalPortion;
  return {
    nom: recette.nom,
    recetteId: recette.id,
    ingredients: base.ingredients.map((l) => ({
      ingredientId: l.ingredientId,
      grammes: Math.max(1, Math.round(l.grammes * coefficient)),
    })),
  };
}

// ---- Source 2 : repas assemblés ----

/**
 * Grammes (par portion) de protéine et de féculent pour atteindre la cible.
 * Légume et sauce ont une quantité fixe. Il reste deux inconnues, la protéine (gP) et le
 * féculent (gF), et deux équations (k = kcal par gramme, p = protéines par gramme) :
 *   kP·gP + kF·gF = kcal restantes
 *   pP·gP + pF·gF = protéines restantes
 * On résout ce système 2 × 2 (formules de Cramer). Si la solution n'est pas réaliste
 * (négative, énorme…), on borne gP puis on recalcule gF avec les kcal seules :
 * les kcal restent dans la cible, et on garde le plus de protéines possible.
 * Si le féculent atteint sa limite (grosse cible), on recalcule la protéine pour garder
 * les protéines de la cible (prioritaires), puis on complète les kcal qui manquent :
 * d'abord avec la sauce (jusqu'à 2 fois sa dose), ensuite avec un peu plus de protéine.
 */
export function grammesAssemblage({ proteine, feculent, legume, sauce }, cible) {
  const fixe = { kcal: 0, proteines: 0 };
  for (const [ing, g] of [[legume, GRAMMES_LEGUME], [sauce, GRAMMES_SAUCE]]) {
    if (!ing) continue;
    const m = macrosPourQuantite(ing, g);
    fixe.kcal += m.kcal;
    fixe.proteines += m.proteines;
  }
  const K = cible.kcal - fixe.kcal;
  const P = cible.proteines - fixe.proteines;
  const kP = (proteine.kcal ?? 0) / 100, pP = (proteine.proteines ?? 0) / 100;
  const kF = (feculent.kcal ?? 0) / 100, pF = (feculent.proteines ?? 0) / 100;

  let gP;
  const determinant = kP * pF - kF * pP;
  if (Math.abs(determinant) > 1e-9) gP = (K * pF - kF * P) / determinant;
  else gP = pP > 0 ? P / pP : BORNES.proteine[0];
  if (!Number.isFinite(gP)) gP = BORNES.proteine[0];
  gP = borner(gP, BORNES.proteine);
  const gFIdeal = kF > 0 ? (K - kP * gP) / kF : BORNES.feculent[0];
  let gF = borner(gFIdeal, BORNES.feculent);
  // Féculent limité : la protéine compense ce qu'il n'apporte plus en protéines.
  if (gF !== gFIdeal && pP > 0) gP = borner((P - pF * gF) / pP, BORNES.proteine);
  gP = arrondir5(gP);
  gF = arrondir5(gF);

  // kcal encore manquantes : sauce d'abord (+1 dose au plus), puis protéine (dans sa limite).
  let manque = K - kP * gP - kF * gF;
  let gS = sauce ? GRAMMES_SAUCE : 0;
  const kS = (sauce?.kcal ?? 0) / 100;
  if (sauce && manque > 0 && kS > 0) {
    const ajout = Math.round(Math.min(manque / kS, GRAMMES_SAUCE));
    gS += ajout;
    manque -= ajout * kS;
  }
  if (manque > 0 && kP > 0) gP = Math.min(BORNES.proteine[1], arrondir5(gP + manque / kP));
  return { proteine: gP, feculent: gF, sauce: gS };
}

/** Plat (2 portions) assemblé à partir des 4 composants (légume et sauce facultatifs). */
export function platAssemble(composants, cible) {
  const g = grammesAssemblage(composants, cible);
  const lignes = [
    [composants.proteine, g.proteine],
    [composants.feculent, g.feculent],
    [composants.legume, GRAMMES_LEGUME],
    [composants.sauce, g.sauce],
  ].filter(([ing]) => ing);
  return {
    nom: lignes.slice(0, 3).map(([ing]) => ing.nom).join(' + '),
    cle: `a${composants.proteine.id}-${composants.feculent.id}-${composants.legume?.id ?? ''}`,
    ingredients: lignes.map(([ing, grammes]) => ({ ingredientId: ing.id, grammes: grammes * PORTIONS_PAR_PLAT })),
  };
}

// ---- Proposer un plat pour un créneau ----

export const FACTEUR_REUTILISE = 2; // un ingrédient déjà acheté pour la semaine a 2 fois plus de chances

/**
 * Propose un plat qui respecte les règles, ou null si c'est impossible.
 * interdits : { cles: Set (plats déjà dans la semaine), proteines: Set (protéines des jours voisins) }
 * budgetPlat : coût maximum de ce plat en € (null = pas de contrainte de budget)
 * dejaUtilises : Set des ingrédients des autres plats de la semaine (à réutiliser en priorité)
 *
 * On fait plusieurs tirages au sort et on garde le premier plat à la fois conforme à la cible
 * et dans le budget. À défaut, on choisit parmi les plats tirés, dans cet ordre de priorité :
 * 1. ceux qui rentrent dans le budget (le plus proche de la cible) ;
 * 2. sinon le moins cher (le budget sera dépassé, l'appli le signale).
 */
export function proposerPlat({
  ingredients,
  recettes,
  cible,
  interdits,
  aleatoire,
  budgetPlat = null,
  dejaUtilises = new Set(),
  essais = 40,
}) {
  const index = indexerIngredients(ingredients);
  const permis = (plat) =>
    plat && !interdits.cles.has(cleDuPlat(plat)) && !interdits.proteines.has(proteinePrincipale(plat, index));

  const candidatesRecettes = recettes.filter((r) => recetteUtilisable(r, index));
  const actifs = ingredients.filter((i) => !i.exclu);
  const parCategorie = (c) => actifs.filter((i) => i.categorie === c);
  const proteines = parCategorie('proteine').filter((i) => !interdits.proteines.has(i.id));
  const feculents = parCategorie('feculent');
  const legumes = parCategorie('legume');
  const sauces = parCategorie('sauce');
  const assemblagePossible = proteines.length > 0 && feculents.length > 0;

  // Poids d'un ingrédient au tirage : favori × bon marché × déjà utilisé dans la semaine.
  // (La protéine n'a pas le bonus « déjà utilisé » : on veut de la variété.)
  const poids = (ing) =>
    poidsFavori(ing) *
    coefficientPrix(ing, parCategorie(ing.categorie)) *
    (ing.categorie !== 'proteine' && dejaUtilises.has(ing.id) ? FACTEUR_REUTILISE : 1);
  // Recette : favorite si elle contient un favori ; bonus si elle partage des ingrédients avec la semaine.
  const poidsRecette = (r) =>
    (r.ingredients.some((l) => index.get(l.ingredientId).favori) ? FACTEUR_FAVORI : 1) *
    (r.ingredients.some((l) => dejaUtilises.has(l.ingredientId)) ? FACTEUR_REUTILISE : 1);

  const tires = [];
  for (let i = 0; i < essais; i++) {
    // Une chance sur deux pour chaque source, quand les deux sont possibles.
    const parRecette = candidatesRecettes.length > 0 && (!assemblagePossible || aleatoire() < 0.5);
    let plat = null;
    if (parRecette) {
      plat = platDepuisRecette(tirerPondere(candidatesRecettes, poidsRecette, aleatoire), index, cible);
    } else if (assemblagePossible) {
      plat = platAssemble(
        {
          proteine: tirerPondere(proteines, poids, aleatoire),
          feculent: tirerPondere(feculents, poids, aleatoire),
          legume: tirerPondere(legumes, poids, aleatoire),
          sauce: tirerPondere(sauces, poids, aleatoire),
        },
        cible,
      );
    } else {
      return null; // ni recette utilisable, ni protéine + féculent dans la base
    }
    if (!permis(plat)) continue;
    const portion = portionDuPlat(plat, index);
    const cout = coutPlat(plat, index).cout;
    const dansBudget = budgetPlat === null || cout <= budgetPlat;
    if (conforme(portion, cible) && dansBudget) return plat;
    const ecart =
      Math.abs(portion.kcal - cible.kcal) / cible.kcal + Math.max(0, cible.proteines - portion.proteines) / cible.proteines;
    tires.push({ plat, cout, dansBudget, ecart });
  }
  if (tires.length === 0) return null;
  const dansLeBudget = tires.filter((t) => t.dansBudget);
  if (dansLeBudget.length) return dansLeBudget.sort((a, b) => a.ecart - b.ecart)[0].plat;
  return tires.sort((a, b) => a.cout - b.cout || a.ecart - b.ecart)[0].plat;
}

/**
 * Remplit les créneaux de la semaine.
 * mode 'vides'   : seulement les créneaux sans plat (mes choix ne bougent pas) ;
 * mode 'tout'    : tous les créneaux sauf les plats verrouillés ;
 * mode 'creneau' : un seul créneau (bouton « Proposer », jour = ce créneau) — si un plat y est
 *                  déjà, il est remplacé par un AUTRE plat (sauf s'il est verrouillé).
 * budget : budget max de la semaine en € (null = pas de contrainte). Pour chaque créneau à
 *          remplir, le budget restant (budget − plats déjà dans la semaine) est partagé
 *          équitablement entre les créneaux qui restent à remplir.
 * Renvoie { plats, remplis: [jours], impossibles: [jours], depassement (€, 0 si dans le budget) }
 * sans modifier le plan reçu.
 */
export function genererSemaine({
  plan,
  creneaux,
  mode = 'vides',
  jour,
  ingredients,
  recettes,
  cible,
  budget = null,
  aleatoire = Math.random,
}) {
  const index = indexerIngredients(ingredients);
  const plats = structuredClone(plan.plats ?? {});
  const aRemplir = creneaux
    .filter((c) => {
      const plat = plats[c.jour];
      if (mode === 'creneau') return c.jour === jour && !plat?.verrouille;
      if (mode === 'tout') return !plat?.verrouille;
      return !platRempli(plat);
    })
    .map((c) => c.jour);

  // Un plat qu'on remplace ne doit pas revenir tout de suite (« Proposer » donne autre chose).
  // (Seulement pour « Proposer » : pour toute la semaine, ce serait trop restrictif avec une petite base.)
  const remplaces = new Set(
    mode === 'creneau' ? aRemplir.filter((j) => platRempli(plats[j])).map((j) => cleDuPlat(plats[j])) : [],
  );
  // On vide d'abord les créneaux à remplir, en gardant le lien vers le journal.
  for (const j of aRemplir) {
    if (plats[j]) plats[j] = { nom: '', ingredients: [], verrouille: false, journalIds: plats[j].journalIds };
  }

  const remplis = [];
  const impossibles = [];
  aRemplir.forEach((j, rang) => {
    const autres = creneaux.filter((c) => c.jour !== j && platRempli(plats[c.jour])).map((c) => plats[c.jour]);
    const cles = new Set(remplaces);
    autres.forEach((p) => cles.add(cleDuPlat(p)));
    // Protéines des jours de cuisine voisins (la veille et le lendemain)
    const proteines = new Set();
    for (const voisin of [j - 1, j + 1]) {
      if (platRempli(plats[voisin])) proteines.add(proteinePrincipale(plats[voisin], index));
    }
    proteines.delete(null);
    const dejaUtilises = new Set(autres.flatMap((p) => p.ingredients.map((l) => l.ingredientId)));
    let budgetPlat = null;
    if (budget !== null) {
      const depense = autres.reduce((s, p) => s + coutPlat(p, index).cout, 0);
      budgetPlat = Math.max(0, budget - depense) / (aRemplir.length - rang);
    }
    const plat = proposerPlat({ ingredients, recettes, cible, interdits: { cles, proteines }, aleatoire, budgetPlat, dejaUtilises });
    if (plat) {
      plats[j] = { ...plat, verrouille: false, genere: true, journalIds: plats[j]?.journalIds };
      if (!plats[j].journalIds) delete plats[j].journalIds;
      remplis.push(j);
    } else {
      impossibles.push(j);
    }
  });
  const total = coutSemaine(plats, creneaux, index).cout;
  const depassement = budget !== null ? Math.max(0, total - budget) : 0;
  return { plats, remplis, impossibles, depassement };
}
