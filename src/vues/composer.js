// Écran « Ajouter / modifier un repas ».
// En haut : le type de repas (touchable pour le changer) et 3 modes : Ingrédients, Recette, Rapide.
// En bas : une barre fixe avec les kcal du repas, ce qu'il restera dans la journée et Enregistrer.
import {
  listerIngredients,
  chargerRepas,
  enregistrerRepas,
  supprimerRepas,
  repasDuJour,
  chargerObjectifs,
  listerRecettes,
} from '../db.js';
import { indexerIngredients, totalRecette, parPortion, alimentsPourPortions, trierRecettes } from '../calculs/recettes.js';
import { TYPES_REPAS, totalRepas, totalJour, progression, validerRepas, versDate } from '../calculs/journal.js';
import { lireNombre, formaterNombre, echapper, html } from './outils.js';
import { icone } from './icones.js';
import { ouvrirFeuille } from './feuille.js';
import { creerEditeurAliments } from './editeur-aliments.js';

const MODES = [['ingredients', 'Ingrédients'], ['recette', 'Recette'], ['rapide', 'Rapide']];
const CASES_RAPIDES = [['kcal', 'Calories', 'kcal'], ['proteines', 'Protéines', 'g'], ['glucides', 'Glucides', 'g'], ['lipides', 'Lipides', 'g']];

const formatDate = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'short' });
const nombre = (n) => Math.round(n).toLocaleString('fr-FR');
const libelleType = (type) => TYPES_REPAS.find(([t]) => t === type)?.[1] ?? 'Repas';

/** « Vendredi 4 déc. » */
function dateCourte(date) {
  const texte = formatDate.format(versDate(date));
  return texte.charAt(0).toUpperCase() + texte.slice(1);
}

/**
 * Écran de composition d'un repas.
 * options : { id } pour modifier un repas existant, ou { date, typeRepas } pour en créer un.
 * retour : fonction appelée pour revenir à l'écran précédent.
 */
export async function ouvrirComposition(conteneur, options, retour) {
  const nouveau = !options.id;
  const repas = nouveau
    ? { date: options.date, typeRepas: options.typeRepas, aliments: [], statut: 'valide', origine: 'manuel' }
    : await chargerRepas(options.id);
  repas.aliments ??= [];

  const [ingredients, objectifs, repasJour, recettes] = await Promise.all([
    listerIngredients(),
    chargerObjectifs(),
    repasDuJour(repas.date),
    listerRecettes(),
  ]);
  const index = indexerIngredients(ingredients);
  // Ce qui a déjà été mangé ce jour-là, SANS le repas en cours de modification.
  const dejaMange = totalJour(repasJour.filter((r) => r.id !== repas.id));

  // Contenu du repas : 'ingredients' ou 'rapide'. La saisie rapide garde aussi les ingrédients
  // en mémoire, on peut revenir en arrière. « Recette » n'est qu'un raccourci pour ajouter des ingrédients.
  let mode = repas.saisieRapide ? 'rapide' : 'ingredients';
  const saisieRapide = { nom: '', ...repas.saisieRapide };
  const prevu = repas.statut === 'prevu';

  conteneur.innerHTML = '';
  window.scrollTo(0, 0);

  const vue = html(`<section class="compo">
    <div class="entete-compo">
      <button type="button" class="retour-icone" aria-label="Retour">${icone('gauche')}</button>
      <div>
        <p class="surtitre">${dateCourte(repas.date)}</p>
        <button type="button" class="titre-type" aria-label="Changer le type de repas"><span></span>${icone('deroulant')}</button>
      </div>
    </div>

    <div class="choix" id="mode">
      ${MODES.map(([v, l]) => `<button type="button" data-valeur="${v}">${l}</button>`).join('')}
    </div>

    <div id="mode-ingredients"></div>
    <ul class="liste resultats" id="mode-recette"></ul>

    <div id="mode-rapide">
      <input id="r-nom" type="text" placeholder="Burger au resto" aria-label="Description" value="${echapper(saisieRapide.nom)}" />
      <div class="cases-rapides">
        ${CASES_RAPIDES.map(([cle, libelle, unite]) => `<label class="case-rapide">
          <span>${libelle}</span>
          <span class="valeur-rapide"><input data-cle="${cle}" type="text" inputmode="decimal" placeholder="0"
            value="${formaterNombre(saisieRapide[cle])}" aria-label="${libelle}" /><small>${unite}</small></span>
        </label>`).join('')}
      </div>
    </div>

    <div class="espace-barre"></div>
    <div class="barre-repas">
      <div class="total-compo">
        <p><strong id="kcal-repas">0</strong> <small>kcal</small></p>
        <span class="macros-detail" id="macros-repas"></span>
      </div>
      ${objectifs ? `<div class="barre"><div class="remplissage" id="jauge-jour"></div></div>
      <p class="reste-compo" id="reste"></p>` : ''}
      <ul class="erreurs" id="erreurs" hidden></ul>
      <button type="button" class="bouton principal" id="enregistrer">${prevu ? `${icone('valider')} Valider` : 'Enregistrer'}</button>
      ${prevu || !nouveau ? `<div class="liens-compo">
        ${prevu ? '<button type="button" id="enregistrer-prevu">Enregistrer sans valider</button>' : ''}
        ${nouveau ? '' : '<button type="button" class="danger" id="supprimer">Supprimer</button>'}
      </div>` : ''}
    </div>
  </section>`);
  conteneur.append(vue);

  const $ = (s) => vue.querySelector(s);

  // ---- Repas tel qu'il serait enregistré maintenant ----
  function repasCourant() {
    const r = { ...repas };
    if (mode === 'rapide') {
      r.saisieRapide = { ...saisieRapide };
      delete r.aliments;
    } else {
      delete r.saisieRapide;
    }
    return r;
  }

  // ---- Barre du bas (mise à jour à chaque frappe, sans redessiner les champs) ----
  function majTotaux() {
    const t = totalRepas(repasCourant());
    $('#kcal-repas').textContent = nombre(t.kcal);
    $('#macros-repas').innerHTML = `<span>P ${nombre(t.proteines)}</span><span>G ${nombre(t.glucides)}</span><span>L ${nombre(t.lipides)}</span>`;
    if (!objectifs) return; // pas de profil = pas d'objectifs
    // La jauge montre la journée ENTIÈRE si on enregistre ce repas.
    const apres = dejaMange.kcal + t.kcal;
    const reste = objectifs.kcal - apres;
    const jauge = $('#jauge-jour');
    jauge.style.width = `${progression(apres, objectifs.kcal) * 100}%`;
    jauge.classList.toggle('trop', reste < 0);
    $('#reste').innerHTML = reste < 0
      ? `<span class="trop-compo">+${nombre(-reste)} kcal</span> sur la journée`
      : `Il restera ${nombre(reste)} kcal`;
  }

  // La barre du bas est fixe : on réserve sa hauteur en bas de la page pour ne rien cacher.
  const caler = () => ($('.espace-barre').style.height = `${$('.barre-repas').offsetHeight}px`);

  // ---- Ingrédients (éditeur partagé avec les recettes) ----
  const editeur = creerEditeurAliments({ ingredients, aliments: repas.aliments, surChangement: majTotaux });
  $('#mode-ingredients').append(editeur.element);

  // ---- Recette : ajoute les ingrédients d'UNE portion, puis revient aux ingrédients ----
  function dessinerRecettes() {
    const ul = $('#mode-recette');
    if (recettes.length === 0) {
      ul.innerHTML = '<li class="vide">Crée d’abord une recette dans Ingrédients → Recettes.</li>';
      return;
    }
    // Les recettes du type de repas choisi d'abord (ex. Dîner), puis les autres.
    const triees = trierRecettes(recettes).sort(
      (a, b) => (a.typeRepas === repas.typeRepas ? 0 : 1) - (b.typeRepas === repas.typeRepas ? 0 : 1),
    );
    ul.innerHTML = triees
      .map((r) => {
        const portion = parPortion(totalRecette(r, index).total, r.portions);
        return `<li data-id="${r.id}">
          <div class="infos"><strong>${echapper(r.nom)}</strong><span>${nombre(portion.kcal)} kcal · P ${nombre(portion.proteines)} g</span></div>
          <span class="plus">${icone('plus')}</span></li>`;
      })
      .join('');
  }
  $('#mode-recette').addEventListener('click', (e) => {
    const li = e.target.closest('li[data-id]');
    if (!li) return;
    const recette = recettes.find((r) => r.id === Number(li.dataset.id));
    repas.aliments.push(...alimentsPourPortions(recette, index, 1));
    editeur.redessiner();
    afficherMode('ingredients');
  });

  // ---- Saisie rapide ----
  $('#r-nom').addEventListener('input', (e) => (saisieRapide.nom = e.target.value));
  $('.cases-rapides').addEventListener('input', (e) => {
    if (!e.target.dataset.cle) return;
    saisieRapide[e.target.dataset.cle] = lireNombre(e.target.value);
    majTotaux();
  });

  // ---- Modes ----
  function afficherMode(affiche) {
    mode = affiche === 'rapide' ? 'rapide' : 'ingredients';
    vue.querySelectorAll('#mode button').forEach((b) => b.classList.toggle('actif', b.dataset.valeur === affiche));
    $('#mode-ingredients').hidden = affiche !== 'ingredients';
    $('#mode-recette').hidden = affiche !== 'recette';
    $('#mode-rapide').hidden = affiche !== 'rapide';
    if (affiche === 'recette') dessinerRecettes();
    majTotaux();
  }
  $('#mode').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-valeur]');
    if (b) afficherMode(b.dataset.valeur);
  });

  // ---- Type de repas : le titre ouvre une feuille de choix ----
  const majTitre = () => ($('.titre-type span').textContent = libelleType(repas.typeRepas));
  $('.titre-type').addEventListener('click', () => {
    const { element, fermer } = ouvrirFeuille({
      titre: 'Type de repas',
      contenu: `<div class="options-feuille">
        ${TYPES_REPAS.map(([v, l]) => `<button type="button" data-valeur="${v}" class="${v === repas.typeRepas ? 'actif' : ''}"><strong>${l}</strong></button>`).join('')}
      </div>`,
    });
    element.querySelector('.options-feuille').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-valeur]');
      if (!b) return;
      repas.typeRepas = b.dataset.valeur;
      majTitre();
      fermer();
    });
  });

  // ---- Enregistrer / supprimer ----
  // Repas prévu : « Valider » le passe en validé ; « Enregistrer sans valider » le laisse prévu.
  async function enregistrer(statut) {
    const r = { ...repasCourant(), statut };
    if (r.saisieRapide) {
      r.saisieRapide.nom = r.saisieRapide.nom.trim() || 'Saisie rapide';
      for (const k of Object.keys(r.saisieRapide)) if (r.saisieRapide[k] === undefined) delete r.saisieRapide[k];
    }
    const erreurs = validerRepas(r);
    if (erreurs.length) {
      $('#erreurs').innerHTML = erreurs.map((m) => `<li>${echapper(m)}</li>`).join('');
      $('#erreurs').hidden = false;
      caler();
      return;
    }
    await enregistrerRepas(r);
    retour();
  }
  $('#enregistrer').addEventListener('click', () => enregistrer(prevu ? 'valide' : repas.statut));
  $('#enregistrer-prevu')?.addEventListener('click', () => enregistrer('prevu'));
  $('#supprimer')?.addEventListener('click', async () => {
    if (!confirm('Supprimer ce repas ?')) return;
    await supprimerRepas(repas.id);
    retour();
  });
  $('.retour-icone').addEventListener('click', retour);

  majTitre();
  afficherMode(mode);
  caler();
}
