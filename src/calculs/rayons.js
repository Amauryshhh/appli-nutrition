// Rayons du magasin, pour ranger la liste de courses dans l'ordre du parcours.
// Le rayon est séparé de la catégorie nutritionnelle : les œufs, le poulet et le thon en boîte
// sont tous des « protéines », mais pas dans le même rayon.
import { normaliserTexte } from './ingredients.js';

export const RAYONS = [
  ['fruits_legumes', 'Fruits et légumes'],
  ['boucherie', 'Boucherie et poissonnerie'],
  ['cremerie', 'Crèmerie et œufs'],
  ['epicerie_salee', 'Épicerie salée'],
  ['epicerie_sucree', 'Épicerie sucrée'],
  ['surgeles', 'Surgelés'],
  ['boissons', 'Boissons'],
  ['autre', 'Autre'],
];
const CODES = new Set(RAYONS.map(([c]) => c));
export const nomDuRayon = (code) => RAYONS.find(([c]) => c === code)?.[1] ?? 'Autre';

// Règles du rayon automatique, testées dans l'ordre : la première qui correspond gagne.
// Un mot-clé est cherché comme un mot entier du nom (« vin » ne trouve pas « vinaigre »),
// sauf s'il contient une espace : il est alors cherché comme expression (« pomme de terre »).
const REGLES = [
  ['surgeles', ['surgele', 'surgelee', 'surgeles', 'surgelees']],
  ['fruits_legumes', ['pomme de terre', 'pommes de terre', 'patate', 'patates']],
  ['cremerie', ['oeuf', 'oeufs', 'lait', 'yaourt', 'yaourts', 'fromage', 'beurre', 'creme', 'skyr', 'emmental',
    'mozzarella', 'comte', 'parmesan', 'feta', 'ricotta', 'mascarpone', 'chevre', 'camembert']],
  ['epicerie_sucree', ['chocolat', 'confiture', 'miel', 'sucre', 'biscuit', 'biscuits', 'cereales', 'muesli',
    'flocons', 'compote', 'gateau', 'pate a tartiner']],
  ['boissons', ['jus', 'soda', 'boisson', 'eau', 'biere', 'vin', 'cafe', 'the', 'sirop']],
  // Avant les fruits et légumes : « Sauce tomate » est en épicerie, pas au rayon légumes.
  ['epicerie_salee', ['thon', 'sardine', 'sardines', 'conserve', 'boite', 'sauce', 'coulis', 'concentre',
    'ketchup', 'pesto', 'puree de tomate']],
  ['fruits_legumes', ['pomme', 'pommes', 'banane', 'bananes', 'orange', 'oranges', 'poire', 'poires', 'fraise',
    'fraises', 'kiwi', 'raisin', 'clementine', 'clementines', 'mangue', 'ananas', 'citron', 'abricot', 'peche',
    'avocat', 'fruit', 'fruits', 'tomate', 'tomates']],
];

// Si aucun mot-clé ne correspond : d'après la catégorie nutritionnelle.
const PAR_CATEGORIE = {
  proteine: 'boucherie',
  feculent: 'epicerie_salee',
  legume: 'fruits_legumes',
  sauce: 'epicerie_salee',
  autre: 'autre',
};

/** Rayon deviné à partir du nom puis de la catégorie. */
export function rayonAutomatique(ing) {
  // « œ » n'a pas d'accent à retirer : on l'écrit « oe » à la main.
  const nom = normaliserTexte(ing.nom).replace(/œ/g, 'oe');
  const mots = new Set(nom.split(/[^a-z]+/).filter(Boolean));
  for (const [rayon, motsCles] of REGLES) {
    if (motsCles.some((m) => (m.includes(' ') ? nom.includes(m) : mots.has(m)))) return rayon;
  }
  return PAR_CATEGORIE[ing.categorie] ?? 'autre';
}

/** Rayon utilisé : celui choisi à la main s'il existe, sinon le rayon automatique. */
export function rayonDe(ing) {
  return CODES.has(ing.rayon) ? ing.rayon : rayonAutomatique(ing);
}

/**
 * Ordre des rayons (celui des paramètres), complété avec les rayons qui manqueraient
 * (par exemple un rayon ajouté dans une future version) ; les codes inconnus sont ignorés.
 */
export function ordonnerRayons(ordre) {
  const connus = [...new Set(ordre ?? [])].filter((c) => CODES.has(c));
  return [...connus, ...RAYONS.map(([c]) => c).filter((c) => !connus.includes(c))];
}

/** Monte (sens = -1) ou descend (sens = +1) un rayon d'un cran ; renvoie un nouvel ordre. */
export function deplacerRayon(ordre, code, sens) {
  const nouvel = ordonnerRayons(ordre);
  const i = nouvel.indexOf(code);
  const j = i + sens;
  if (i < 0 || j < 0 || j >= nouvel.length) return nouvel;
  [nouvel[i], nouvel[j]] = [nouvel[j], nouvel[i]];
  return nouvel;
}
