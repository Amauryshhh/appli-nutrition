import {
  listerIngredients,
  chargerIngredient,
  enregistrerIngredient,
  supprimerIngredient,
  basculerFavori,
  trouverParCodeCiqual,
} from '../db.js';
import { rechercherCiqual, alimentVersIngredient, SOURCE_CIQUAL } from '../calculs/ciqual.js';
import { chargerCiqual } from '../services/ciqual.js';
import {
  CATEGORIES,
  filtrerIngredients,
  validerIngredient,
  ecartCalories,
} from '../calculs/ingredients.js';
import { nettoyerCodeBarres } from '../calculs/openfoodfacts.js';
import { lireNombre, formaterNombre, echapper, html } from './outils.js';
import { icone } from './icones.js';
import { ouvrirScan } from './scan.js';
import { RAYONS, rayonAutomatique, nomDuRayon } from '../calculs/rayons.js';
import { formaterEuros } from '../calculs/budget.js';
import { basculeIngredientsRecettes, brancherBascule } from './recettes.js';

const FILTRES = [['tous', 'Tous'], ['favoris', 'Favoris'], ...CATEGORIES, ['exclus', 'Exclus']];

// Champs numériques du formulaire : [clé, libellé, obligatoire ?]
const CHAMPS = [
  ['kcal', 'Énergie (kcal)', true],
  ['proteines', 'Protéines (g)', true],
  ['glucides', 'Glucides (g)', true],
  ['sucres', '… dont sucres (g)', false],
  ['lipides', 'Lipides (g)', true],
  ['fibres', 'Fibres (g)', false],
];

// Filtre et recherche gardés en mémoire quand on revient d'une fiche vers la liste.
const etat = { recherche: '', filtre: 'tous' };

// ======================= Liste =======================

export async function afficherIngredients(conteneur) {
  const tous = await listerIngredients();

  const vue = html(`<section class="page-avec-boutons">
    ${basculeIngredientsRecettes('ingredients')}
    <h1>Ingrédients</h1>
    <input type="search" class="recherche" placeholder="Rechercher…" value="${echapper(etat.recherche)}" />
    <div class="pastilles">
      ${FILTRES.map(([v, l]) => `<button type="button" data-filtre="${v}" class="${v === etat.filtre ? 'actif' : ''}">${l}</button>`).join('')}
    </div>
    <ul class="liste" id="mes-ingredients"></ul>
    <div id="bloc-ciqual" hidden>
      <h2>Dans la table CIQUAL</h2>
      <ul class="liste" id="resultats-ciqual"></ul>
      <p class="note">Source : ${SOURCE_CIQUAL}.</p>
    </div>
    <div class="actions-flottantes">
      <button type="button" class="bouton-flottant secondaire" id="scanner">${icone('scanner')} Scanner</button>
      <button type="button" class="bouton-flottant" id="ajouter">${icone('plus')} Ajouter</button>
    </div>
  </section>`);
  conteneur.append(vue);
  brancherBascule(vue, conteneur);

  const ul = vue.querySelector('#mes-ingredients');
  const blocCiqual = vue.querySelector('#bloc-ciqual');
  const ulCiqual = vue.querySelector('#resultats-ciqual');
  let alimentsCiqual = []; // résultats CIQUAL affichés (pour retrouver celui qu'on touche)
  let numeroRecherche = 0; // ignore les réponses d'une recherche déjà dépassée

  // Recherche dans CIQUAL : seulement avec le filtre « Tous » et au moins 2 lettres.
  async function rafraichirCiqual() {
    const numero = ++numeroRecherche;
    const texte = etat.recherche.trim();
    if (etat.filtre !== 'tous' || texte.length < 2) {
      blocCiqual.hidden = true;
      return;
    }
    const table = await chargerCiqual(); // téléchargée à la première recherche seulement
    if (numero !== numeroRecherche) return; // l'utilisateur a continué à taper entre-temps
    alimentsCiqual = rechercherCiqual(table, texte, 10);
    blocCiqual.hidden = !table;
    ulCiqual.innerHTML = alimentsCiqual.length
      ? alimentsCiqual
          .map((a, i) => `<li data-index="${i}">
            <div class="infos"><strong>${echapper(a.nom)}</strong>
            <span>${formaterNombre(a.kcal ?? '?')} kcal · ${formaterNombre(a.proteines ?? '?')} g prot. · ${echapper(a.groupe)}</span></div>
            <span class="plus">${icone('plus')}</span></li>`)
          .join('')
      : '<li class="vide">Aucun aliment CIQUAL trouvé.</li>';
  }

  function rafraichir() {
    rafraichirCiqual();
    const liste = filtrerIngredients(tous, etat);
    if (liste.length === 0) {
      ul.innerHTML = `<li class="vide">${
        tous.length === 0 ? 'Ta base est vide. Ajoute ton premier ingrédient !' : 'Aucun ingrédient trouvé.'
      }</li>`;
      return;
    }
    ul.innerHTML = liste
      .map(
        (ing) => `<li data-id="${ing.id}">
          <div class="infos">
            <strong>${echapper(ing.nom)}</strong>
            <span>${formaterNombre(ing.kcal)} kcal · ${formaterNombre(ing.proteines)} g prot. / 100 g</span>
          </div>
          <button type="button" class="etoile ${ing.favori ? 'actif' : ''}" aria-label="Favori">${icone('etoile')}</button>
        </li>`,
      )
      .join('');
  }

  vue.querySelector('.recherche').addEventListener('input', (e) => {
    etat.recherche = e.target.value;
    rafraichir();
  });

  vue.querySelector('.pastilles').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    etat.filtre = b.dataset.filtre;
    vue.querySelectorAll('.pastilles button').forEach((x) => x.classList.toggle('actif', x === b));
    rafraichir();
  });

  ul.addEventListener('click', async (e) => {
    const li = e.target.closest('li[data-id]');
    if (!li) return;
    const id = Number(li.dataset.id);
    if (e.target.closest('.etoile')) {
      // L'étoile bascule le favori sans ouvrir la fiche.
      const favori = await basculerFavori(id);
      tous.find((i) => i.id === id).favori = favori;
      rafraichir();
      return;
    }
    ouvrirFiche(conteneur, id);
  });

  // Aliment CIQUAL touché : sa fiche s'il est déjà dans ma base, sinon une fiche pré-remplie.
  ulCiqual.addEventListener('click', async (e) => {
    const li = e.target.closest('li[data-index]');
    if (!li) return;
    const aliment = alimentsCiqual[Number(li.dataset.index)];
    const existant = await trouverParCodeCiqual(aliment.code);
    if (existant) {
      ouvrirFiche(conteneur, existant.id);
      return;
    }
    ouvrirFiche(conteneur, null, {
      initial: alimentVersIngredient(aliment),
      message: 'Valeurs de la table CIQUAL (Anses) pour 100 g : vérifie la catégorie proposée, puis enregistre.',
    });
  });

  vue.querySelector('#ajouter').addEventListener('click', () => ouvrirFiche(conteneur, null));
  vue.querySelector('#scanner').addEventListener('click', () => ouvrirScan(conteneur));

  rafraichir();
}

// ======================= Fiche (ajout / modification) =======================

/**
 * Fiche d'un ingrédient.
 * - id : modifier un ingrédient existant ;
 * - sinon nouvel ingrédient, éventuellement pré-rempli (options.initial, ex. depuis Open Food Facts) ;
 * - options.message : texte affiché sous le titre (ex. « Produit inconnu… »).
 */
export async function ouvrirFiche(conteneur, id, { initial = {}, message = '' } = {}) {
  // Nouvel ingrédient : source « manuel » par défaut. Modification : on part de la fiche existante.
  const ing = id
    ? await chargerIngredient(id)
    : { source: 'manuel', favori: false, exclu: false, ...initial };
  const nouveau = !id;
  const titres = { off: 'Produit trouvé', ciqual: 'Aliment CIQUAL' };
  const titre = !nouveau ? 'Modifier' : (titres[ing.source] ?? 'Nouvel ingrédient');

  conteneur.innerHTML = '';
  window.scrollTo(0, 0);

  const vue = html(`<section>
    <button type="button" class="retour">${icone('gauche')}Retour</button>
    <h1>${titre}</h1>
    ${message ? `<p class="info">${echapper(message)}</p>` : ''}
    <form class="formulaire" autocomplete="off" novalidate>
      <label for="nom">Nom</label>
      <input id="nom" name="nom" type="text" value="${echapper(ing.nom)}" placeholder="ex. Riz basmati" />

      <label>Catégorie</label>
      <div class="choix choix-multi">
        ${CATEGORIES.map(([v, l]) => `<button type="button" data-valeur="${v}" class="${v === ing.categorie ? 'actif' : ''}">${l}</button>`).join('')}
      </div>

      <label for="rayon">Rayon du magasin <small>(pour la liste de courses)</small></label>
      <select id="rayon" name="rayon">
        <option value="" id="rayon-auto"></option>
        ${RAYONS.map(([v, l]) => `<option value="${v}" ${v === ing.rayon ? 'selected' : ''}>${l}</option>`).join('')}
      </select>

      <h2>Pour 100 g</h2>
      ${CHAMPS.map(([cle, libelle, obligatoire]) => `
        <div class="ligne">
          <label for="${cle}">${libelle}${obligatoire ? '' : ' <small>(facultatif)</small>'}</label>
          <input id="${cle}" name="${cle}" type="text" inputmode="decimal" value="${formaterNombre(ing[cle])}" />
        </div>`).join('')}
      <p class="avertissement" id="avertissement" hidden></p>

      <h2>Prix</h2>
      <div class="ligne">
        <label for="prixKg">Prix au kg (€) <small>(facultatif)</small></label>
        <input id="prixKg" name="prixKg" type="text" inputmode="decimal" value="${formaterNombre(ing.prixKg)}" />
      </div>
      <div class="ligne">
        <label for="grammesParPaquet">Taille d'un paquet (g) <small>(facultatif)</small></label>
        <input id="grammesParPaquet" name="grammesParPaquet" type="text" inputmode="decimal" value="${formaterNombre(ing.grammesParPaquet)}" />
      </div>
      <p class="note" id="prix-paquet"></p>

      <label for="codeBarres">Code-barres <small>(facultatif)</small></label>
      <input id="codeBarres" name="codeBarres" type="text" inputmode="numeric" value="${echapper(ing.codeBarres)}" />

      ${nouveau ? '' : `
        <label class="case">
          <input type="checkbox" id="exclu" ${ing.exclu ? 'checked' : ''} />
          Exclu (ne jamais me le proposer dans les menus)
        </label>`}

      <ul class="erreurs" id="erreurs" hidden></ul>
      <button type="submit" class="bouton principal">Enregistrer</button>
      ${nouveau ? '' : '<button type="button" class="bouton danger" id="supprimer">Supprimer</button>'}
    </form>
  </section>`);
  conteneur.append(vue);

  const form = vue.querySelector('form');
  const avertissement = vue.querySelector('#avertissement');
  const blocErreurs = vue.querySelector('#erreurs');

  // Lit le formulaire et renvoie un objet ingrédient (sans toucher à la base).
  function lireFormulaire() {
    const resultat = { ...ing, nom: form.nom.value.trim() };
    for (const [cle] of CHAMPS) resultat[cle] = lireNombre(form[cle].value);
    resultat.prixKg = lireNombre(form.prixKg.value);
    resultat.grammesParPaquet = lireNombre(form.grammesParPaquet.value);
    resultat.codeBarres = nettoyerCodeBarres(form.codeBarres.value) || undefined;
    resultat.rayon = form.rayon.value || undefined; // vide = rayon automatique
    if (!nouveau) resultat.exclu = vue.querySelector('#exclu').checked;
    return resultat;
  }

  // Le choix « Automatique » affiche le rayon deviné, qui suit le nom et la catégorie.
  const majRayonAuto = () => {
    const devine = rayonAutomatique({ nom: form.nom.value, categorie: ing.categorie });
    vue.querySelector('#rayon-auto').textContent = `Automatique (${nomDuRayon(devine)})`;
  };
  majRayonAuto();
  form.nom.addEventListener('input', majRayonAuto);

  // « soit 1,10 € le paquet » : prix au kg × taille du paquet ÷ 1000.
  const majPrixPaquet = () => {
    const prix = lireNombre(form.prixKg.value);
    const taille = lireNombre(form.grammesParPaquet.value);
    let texte = 'Sans taille de paquet, la liste de courses reste en grammes.';
    if (taille > 0) texte = `La liste de courses comptera des paquets entiers de ${formaterNombre(taille)} g.`;
    if (taille > 0 && prix > 0) texte = `Soit ${formaterEuros((prix * taille) / 1000)} le paquet de ${formaterNombre(taille)} g.`;
    vue.querySelector('#prix-paquet').textContent = texte;
  };
  majPrixPaquet();
  form.prixKg.addEventListener('input', majPrixPaquet);
  form.grammesParPaquet.addEventListener('input', majPrixPaquet);

  // Avertissement de cohérence des kcal, mis à jour pendant la saisie (non bloquant).
  form.addEventListener('input', () => {
    const message = ecartCalories(lireFormulaire());
    avertissement.hidden = !message;
    avertissement.textContent = message ?? '';
  });

  vue.querySelector('.choix').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    ing.categorie = b.dataset.valeur;
    vue.querySelectorAll('.choix button').forEach((x) => x.classList.toggle('actif', x === b));
    majRayonAuto();
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault(); // empêche le rechargement de la page
    const resultat = lireFormulaire();
    const erreurs = validerIngredient(resultat);
    if (erreurs.length) {
      blocErreurs.innerHTML = erreurs.map((m) => `<li>${echapper(m)}</li>`).join('');
      blocErreurs.hidden = false;
      blocErreurs.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    // On n'enregistre pas les champs facultatifs vides.
    for (const cle of Object.keys(resultat)) if (resultat[cle] === undefined) delete resultat[cle];
    await enregistrerIngredient(resultat);
    retourListe();
  });

  vue.querySelector('#supprimer')?.addEventListener('click', async () => {
    if (!confirm(`Supprimer « ${ing.nom} » définitivement ?`)) return;
    await supprimerIngredient(id);
    retourListe();
  });

  function retourListe() {
    conteneur.innerHTML = '';
    window.scrollTo(0, 0);
    afficherIngredients(conteneur);
  }
  vue.querySelector('.retour').addEventListener('click', retourListe);
}
