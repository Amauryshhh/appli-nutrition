import Dexie from 'dexie';
import { PARAMETRES_DEFAUT, calculerObjectifs } from './calculs/objectifs.js';
import { JOURS_CUISINE_DEFAUT, operationsValidation, platRempli } from './calculs/planning.js';
import { indexerIngredients } from './calculs/recettes.js';
import { PART_NON_PLANIFIEE_DEFAUT } from './calculs/generateur.js';
import { TABLES, construireSauvegarde } from './calculs/sauvegarde.js';
import { ordonnerRayons } from './calculs/rayons.js';

// Base IndexedDB stockée sur le téléphone.
export const db = new Dexie('nutrition');

// Chaque fois qu'on ajoute une table, on crée une nouvelle version.
// Dexie migre tout seul la base du téléphone, sans effacer les données existantes.
db.version(1).stores({
  profil: 'id', // un seul profil, id = 1
});
db.version(2).stores({
  profil: 'id',
  parametres: 'id', // un seul jeu de coefficients, id = 1
});
db.version(3).stores({
  profil: 'id',
  parametres: 'id',
  // « ++id » : numéro attribué automatiquement. Les autres champs listés sont indexés
  // (recherche rapide). Les champs non listés (kcal, favori…) sont quand même enregistrés.
  ingredients: '++id, nom, categorie, codeBarres',
});
db.version(4).stores({
  profil: 'id',
  parametres: 'id',
  ingredients: '++id, nom, categorie, codeBarres',
  // Une entrée par repas. Indexé par date (« AAAA-MM-JJ ») pour charger un jour rapidement.
  journal: '++id, date',
});
db.version(5).stores({
  profil: 'id',
  parametres: 'id',
  // Nouvel index : codeCiqual, pour retrouver un aliment CIQUAL déjà ajouté (pas de doublon).
  ingredients: '++id, nom, categorie, codeBarres, codeCiqual',
  journal: '++id, date',
});
db.version(6).stores({
  profil: 'id',
  parametres: 'id',
  ingredients: '++id, nom, categorie, codeBarres, codeCiqual',
  journal: '++id, date',
  // Recettes : { nom, typeRepas, portions, ingredients: [{ ingredientId, grammes }], etapes }
  recettes: '++id, nom, typeRepas',
});
db.version(7).stores({
  profil: 'id',
  parametres: 'id',
  ingredients: '++id, nom, categorie, codeBarres, codeCiqual',
  journal: '++id, date',
  recettes: '++id, nom, typeRepas',
  // Un plan par semaine, identifié par la date de son lundi (« AAAA-MM-JJ »).
  plans: 'semaine',
});
db.version(8).stores({
  profil: 'id',
  parametres: 'id',
  ingredients: '++id, nom, categorie, codeBarres, codeCiqual',
  journal: '++id, date',
  recettes: '++id, nom, typeRepas',
  plans: 'semaine',
  // Liste de courses : { semaine (le lundi), coches: [ingredientId, ...] }.
  // Seules les cases cochées sont stockées : les quantités sont recalculées depuis le plan.
  courses: 'semaine',
});
db.version(9).stores({
  profil: 'id',
  parametres: 'id',
  ingredients: '++id, nom, categorie, codeBarres, codeCiqual',
  journal: '++id, date',
  recettes: '++id, nom, typeRepas',
  plans: 'semaine',
  courses: 'semaine',
  // Pesées : une par jour, { date: 'AAAA-MM-JJ', poidsKg }.
  pesees: 'date',
});

const ID_UNIQUE = 1;

export async function chargerProfil() {
  return (await db.profil.get(ID_UNIQUE)) ?? {};
}

export async function enregistrerProfil(profil) {
  await db.profil.put({ ...profil, id: ID_UNIQUE });
}

/**
 * Renvoie les coefficients enregistrés, complétés par les valeurs par défaut.
 * (Utile si on ajoute un coefficient plus tard : il prendra sa valeur par défaut.)
 */
export async function chargerParametres() {
  const enregistres = (await db.parametres.get(ID_UNIQUE)) ?? {};
  return {
    facteursActivite: { ...PARAMETRES_DEFAUT.facteursActivite, ...enregistres.facteursActivite },
    multiplicateursObjectif: {
      ...PARAMETRES_DEFAUT.multiplicateursObjectif,
      ...enregistres.multiplicateursObjectif,
    },
    proteinesParKg: enregistres.proteinesParKg ?? PARAMETRES_DEFAUT.proteinesParKg,
    lipidesParKg: enregistres.lipidesParKg ?? PARAMETRES_DEFAUT.lipidesParKg,
    joursCuisine: enregistres.joursCuisine ?? JOURS_CUISINE_DEFAUT,
    // Part des kcal du jour laissée aux repas non planifiés (petit-déj, collations), en %.
    pourcentNonPlanifie: enregistres.pourcentNonPlanifie ?? PART_NON_PLANIFIEE_DEFAUT * 100,
    // Ordre des rayons du magasin pour la liste de courses (complété s'il en manque).
    ordreRayons: ordonnerRayons(enregistres.ordreRayons),
  };
}

export async function enregistrerParametres(params) {
  await db.parametres.put({ ...params, id: ID_UNIQUE });
}

/** Remet les coefficients par défaut (les jours de cuisine et l'ordre des rayons sont conservés). */
export async function reinitialiserParametres() {
  const enregistres = await db.parametres.get(ID_UNIQUE);
  await db.parametres.delete(ID_UNIQUE);
  const { joursCuisine, ordreRayons } = enregistres ?? {};
  if (joursCuisine || ordreRayons) await db.parametres.put({ id: ID_UNIQUE, joursCuisine, ordreRayons });
}

// ---- Ingrédients ----

export function listerIngredients() {
  return db.ingredients.toArray();
}

export function chargerIngredient(id) {
  return db.ingredients.get(id);
}

/** Ajoute (sans id) ou remplace (avec id) un ingrédient. Renvoie son id. */
export function enregistrerIngredient(ingredient) {
  return db.ingredients.put(ingredient);
}

export function supprimerIngredient(id) {
  return db.ingredients.delete(id);
}

export async function basculerFavori(id) {
  const ing = await db.ingredients.get(id);
  await db.ingredients.update(id, { favori: !ing.favori });
  return !ing.favori;
}

// ---- Journal (repas) ----

/** Tous les repas d'un jour (« AAAA-MM-JJ »). */
export function repasDuJour(date) {
  return db.journal.where('date').equals(date).toArray();
}

export function chargerRepas(id) {
  return db.journal.get(id);
}

/** Ajoute (sans id) ou remplace (avec id) un repas. Renvoie son id. */
export function enregistrerRepas(repas) {
  return db.journal.put(repas);
}

/** Change le statut d'un repas : 'prevu' | 'valide' | 'saute'. */
export function changerStatut(id, statut) {
  return db.journal.update(id, { statut });
}

export function supprimerRepas(id) {
  return db.journal.delete(id);
}

/** Objectifs du jour calculés depuis le profil et les paramètres (null si profil incomplet). */
export async function chargerObjectifs() {
  const [profil, params] = await Promise.all([chargerProfil(), chargerParametres()]);
  return calculerObjectifs(profil, params);
}

/** Ingrédient déjà enregistré avec ce code-barres (ou undefined). */
export function trouverParCodeBarres(code) {
  return db.ingredients.where('codeBarres').equals(code).first();
}

// ---- Recettes ----

export function listerRecettes() {
  return db.recettes.toArray();
}

export function chargerRecette(id) {
  return db.recettes.get(id);
}

/** Ajoute (sans id) ou remplace (avec id) une recette. Renvoie son id. */
export function enregistrerRecette(recette) {
  return db.recettes.put(recette);
}

export function supprimerRecette(id) {
  return db.recettes.delete(id);
}

// ---- Plans de la semaine ----

/** Plan de la semaine qui commence ce lundi (un plan vide s'il n'existe pas encore). */
export async function chargerPlan(semaine) {
  return (await db.plans.get(semaine)) ?? { semaine, plats: {}, aValider: false };
}

export function enregistrerPlan(plan) {
  return db.plans.put(plan);
}

/**
 * « Valider la semaine » : applique au journal les opérations calculées par
 * operationsValidation (créer / mettre à jour / supprimer les repas prévus),
 * puis enregistre dans le plan les numéros des entrées du journal.
 * Tout se fait dans une transaction : en cas d'erreur, rien n'est modifié à moitié.
 * Renvoie le bilan { creer, maj, supprimer, garder }.
 */
export function validerSemaine(plan, creneaux, ingredients) {
  return db.transaction('rw', db.journal, db.plans, async () => {
    const ids = Object.values(plan.plats)
      .flatMap((p) => p.journalIds ?? [])
      .filter((id) => id !== undefined && id !== null);
    const existantes = (await db.journal.bulkGet(ids)).filter(Boolean);
    const journal = new Map(existantes.map((e) => [e.id, e]));
    const ops = operationsValidation(plan, creneaux, journal, indexerIngredients(ingredients));

    const bilan = { creer: 0, maj: 0, supprimer: 0, garder: 0 };
    for (const op of ops) {
      bilan[op.action]++;
      const plat = plan.plats[op.jour];
      plat.journalIds ??= [null, null];
      if (op.action === 'creer' || op.action === 'maj') {
        plat.journalIds[op.k] = await db.journal.put(op.entree);
      } else if (op.action === 'supprimer') {
        await db.journal.delete(op.id);
        plat.journalIds[op.k] = null;
      }
    }
    // Un plat retiré dont il ne reste aucun repas n'a plus de raison d'exister.
    for (const [jour, plat] of Object.entries(plan.plats)) {
      if (!platRempli(plat) && !(plat.journalIds ?? []).some((id) => id !== null && id !== undefined)) {
        delete plan.plats[jour];
      }
    }
    plan.aValider = false;
    await db.plans.put(plan);
    return bilan;
  });
}

// ---- Liste de courses ----

/** Ingrédients cochés de la liste de courses de cette semaine (un Set d'ids). */
export async function chargerCoches(semaine) {
  const courses = await db.courses.get(semaine);
  return new Set(courses?.coches ?? []);
}

export function enregistrerCoches(semaine, coches) {
  return db.courses.put({ semaine, coches: [...coches] });
}

/** Ingrédient déjà ajouté depuis cet aliment CIQUAL (ou undefined). */
export function trouverParCodeCiqual(code) {
  return db.ingredients.where('codeCiqual').equals(code).first();
}

// ---- Pesées ----

export function listerPesees() {
  return db.pesees.orderBy('date').toArray();
}

/** Repas du journal entre deux dates incluses (pour l'historique). */
export function repasEntre(debut, fin) {
  return db.journal.where('date').between(debut, fin, true, true).toArray();
}

/**
 * Enregistre la pesée d'un jour (remplace celle du même jour).
 * Si c'est la plus récente, le poids du profil est mis à jour : les objectifs
 * (métabolisme, protéines en g/kg…) suivent ainsi le poids.
 */
export function enregistrerPesee(date, poidsKg) {
  return db.transaction('rw', db.pesees, db.profil, async () => {
    await db.pesees.put({ date, poidsKg });
    const derniere = await db.pesees.orderBy('date').last();
    if (derniere.date === date) {
      const profil = (await db.profil.get(ID_UNIQUE)) ?? { id: ID_UNIQUE };
      await db.profil.put({ ...profil, id: ID_UNIQUE, poidsKg });
    }
  });
}

// ---- Sauvegarde (export / import) ----

/** Toutes les tables, lues d'un coup : { profil: [...], ingredients: [...], ... }. */
export async function exporterTout() {
  const noms = Object.keys(TABLES);
  const contenus = await Promise.all(noms.map((nom) => db.table(nom).toArray()));
  return construireSauvegarde(Object.fromEntries(noms.map((nom, i) => [nom, contenus[i]])), db.verno);
}

/** Version de la base (pour vérifier qu'une sauvegarde n'est pas trop récente). */
export const versionBase = () => db.verno;

/**
 * Remplace TOUTES les données par celles d'une sauvegarde (déjà vérifiée).
 * Une seule transaction : si une écriture échoue, Dexie annule tout et
 * les données d'avant restent intactes.
 */
export function importerTout(donnees) {
  const tables = Object.keys(TABLES).map((nom) => db.table(nom));
  return db.transaction('rw', tables, async () => {
    for (const table of tables) {
      await table.clear();
      await table.bulkPut(donnees[table.name] ?? []);
    }
  });
}
