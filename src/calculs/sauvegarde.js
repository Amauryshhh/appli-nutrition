// Sauvegarde de toutes les données dans un fichier JSON, et vérification avant import.
// Les données ne vivent que sur le téléphone : ce fichier est le seul moyen de les retrouver
// après une suppression de l'appli ou un changement de téléphone.

export const ETIQUETTE = 'appli-nutrition';
export const VERSION_FORMAT = 1;

// Tables sauvegardées, et le champ qui identifie chaque ligne (sa clé dans IndexedDB).
// Les numéros (id) sont conservés tels quels : recettes, plans, journal et courses
// désignent les ingrédients par leur numéro.
export const TABLES = {
  profil: 'id',
  parametres: 'id',
  ingredients: 'id',
  journal: 'id',
  recettes: 'id',
  plans: 'semaine',
  courses: 'semaine',
  pesees: 'date',
};

/** Contenu du fichier à partir des tables lues dans la base. */
export function construireSauvegarde(tables, versionBase, date = new Date()) {
  const donnees = {};
  for (const nom of Object.keys(TABLES)) donnees[nom] = tables[nom] ?? [];
  return { app: ETIQUETTE, versionFormat: VERSION_FORMAT, versionBase, date: date.toISOString(), donnees };
}

/**
 * Vérifie un fichier lu (déjà passé par JSON.parse).
 * Renvoie { erreurs: [messages], donnees } ; donnees n'est utilisable que si erreurs est vide.
 * Une table absente du fichier est considérée comme vide (fichier d'une version plus ancienne).
 */
export function verifierSauvegarde(fichier, versionBaseActuelle) {
  const erreurs = [];
  if (!fichier || typeof fichier !== 'object' || fichier.app !== ETIQUETTE || typeof fichier.donnees !== 'object' || !fichier.donnees) {
    return { erreurs: ["Ce fichier n'est pas une sauvegarde de l'appli nutrition."], donnees: null };
  }
  if (typeof fichier.versionFormat !== 'number' || fichier.versionFormat > VERSION_FORMAT
    || (typeof fichier.versionBase === 'number' && fichier.versionBase > versionBaseActuelle)) {
    return { erreurs: ["Cette sauvegarde vient d'une version plus récente de l'appli : mets l'appli à jour avant de l'importer."], donnees: null };
  }

  const donnees = {};
  for (const [nom, cle] of Object.entries(TABLES)) {
    const lignes = fichier.donnees[nom] ?? [];
    if (!Array.isArray(lignes)) {
      erreurs.push(`La table « ${nom} » est abîmée.`);
      continue;
    }
    // Chaque ligne doit être un objet avec sa clé (un numéro pour id, une date pour semaine).
    const typeCle = cle === 'id' ? 'number' : 'string';
    const abimees = lignes.filter((l) => !l || typeof l !== 'object' || typeof l[cle] !== typeCle).length;
    if (abimees) erreurs.push(`La table « ${nom} » contient ${abimees} élément${abimees > 1 ? 's' : ''} abîmé${abimees > 1 ? 's' : ''}.`);
    donnees[nom] = lignes;
  }
  return { erreurs, donnees: erreurs.length ? null : donnees };
}

/** « 42 ingrédients · 12 recettes · 85 repas · 3 semaines planifiées » */
export function resumeSauvegarde(donnees) {
  const n = (nom) => donnees[nom]?.length ?? 0;
  const morceau = (nb, singulier, pluriel) => `${nb} ${nb > 1 ? pluriel : singulier}`;
  return [
    morceau(n('ingredients'), 'ingrédient', 'ingrédients'),
    morceau(n('recettes'), 'recette', 'recettes'),
    morceau(n('journal'), 'repas', 'repas'),
    morceau(n('plans'), 'semaine planifiée', 'semaines planifiées'),
  ].join(' · ') + (n('profil') ? '' : ' · pas de profil');
}

/** nutrition-2026-12-02.json (date locale) */
export function nomFichier(date = new Date()) {
  const deux = (x) => String(x).padStart(2, '0');
  return `nutrition-${date.getFullYear()}-${deux(date.getMonth() + 1)}-${deux(date.getDate())}.json`;
}

/** « aujourd'hui », « hier », « il y a 12 jours », ou « jamais ». */
export function depuisDerniereSauvegarde(iso, maintenant = new Date()) {
  if (!iso) return 'jamais';
  const minuit = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const jours = Math.round((minuit(maintenant) - minuit(new Date(iso))) / 86_400_000);
  if (jours <= 0) return "aujourd'hui";
  if (jours === 1) return 'hier';
  return `il y a ${jours} jours`;
}
