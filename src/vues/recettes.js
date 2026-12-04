import {
  listerIngredients,
  listerRecettes,
  chargerRecette,
  enregistrerRecette,
  supprimerRecette,
} from '../db.js';
import {
  indexerIngredients,
  totalRecette,
  parPortion,
  validerRecette,
  trierRecettes,
} from '../calculs/recettes.js';
import { TYPES_REPAS, alimentDepuisIngredient, totalRepas } from '../calculs/journal.js';
import { normaliserTexte } from '../calculs/ingredients.js';
import { lireNombre, formaterNombre, echapper, html, formaterTotal } from './outils.js';
import { icone } from './icones.js';
import { creerEditeurAliments } from './editeur-aliments.js';
import { afficherIngredients } from './ingredients.js';

const LIBELLE_TYPE = Object.fromEntries(TYPES_REPAS);
const PORTIONS_PAR_DEFAUT = 2; // un plat cuisiné le soir = dîner + déjeuner du lendemain

// Recherche gardée en mémoire quand on revient d'une fiche vers la liste.
const etat = { recherche: '' };

/** Bascule « Ingrédients | Recettes » affichée en haut des deux listes. */
export function basculeIngredientsRecettes(actif) {
  return `<div class="choix bascule">
    <button type="button" data-vers="ingredients" class="${actif === 'ingredients' ? 'actif' : ''}">Ingrédients</button>
    <button type="button" data-vers="recettes" class="${actif === 'recettes' ? 'actif' : ''}">Recettes</button>
  </div>`;
}

/** Branche les clics de la bascule (à appeler après avoir inséré la vue). */
export function brancherBascule(vue, conteneur) {
  vue.querySelector('.bascule').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || b.classList.contains('actif')) return;
    conteneur.innerHTML = '';
    window.scrollTo(0, 0);
    if (b.dataset.vers === 'recettes') afficherRecettes(conteneur);
    else afficherIngredients(conteneur);
  });
}

// ======================= Liste =======================

export async function afficherRecettes(conteneur) {
  const [recettes, ingredients] = await Promise.all([listerRecettes(), listerIngredients()]);
  const index = indexerIngredients(ingredients);

  const vue = html(`<section class="page-avec-boutons">
    ${basculeIngredientsRecettes('recettes')}
    <h1>Recettes</h1>
    <input type="search" class="recherche" placeholder="Rechercher…" value="${echapper(etat.recherche)}" />
    <ul class="liste" id="mes-recettes"></ul>
    <div class="actions-flottantes">
      <button type="button" class="bouton-flottant" id="ajouter">${icone('plus')} Nouvelle recette</button>
    </div>
  </section>`);
  conteneur.append(vue);
  brancherBascule(vue, conteneur);

  const ul = vue.querySelector('#mes-recettes');

  function rafraichir() {
    const mots = normaliserTexte(etat.recherche).split(/\s+/).filter(Boolean);
    const liste = trierRecettes(recettes).filter((r) => {
      const nom = normaliserTexte(r.nom);
      return mots.every((m) => nom.includes(m));
    });
    if (liste.length === 0) {
      ul.innerHTML = `<li class="vide">${
        recettes.length === 0 ? 'Aucune recette pour l\'instant. Crée ta première recette !' : 'Aucune recette trouvée.'
      }</li>`;
      return;
    }
    ul.innerHTML = liste
      .map((r) => {
        const { total, manquants } = totalRecette(r, index);
        const portion = parPortion(total, r.portions);
        return `<li data-id="${r.id}">
          <div class="infos">
            <strong>${echapper(r.nom)}</strong>
            <span>${LIBELLE_TYPE[r.typeRepas] ?? ''} · ${r.portions} portion${r.portions > 1 ? 's' : ''}</span>
            <span>${Math.round(portion.kcal)} kcal · ${Math.round(portion.proteines)} g prot. / portion</span>
            ${manquants ? `<span class="depasse">${icone('alerte')} ${manquants} ingrédient${manquants > 1 ? 's' : ''} supprimé${manquants > 1 ? 's' : ''}</span>` : ''}
          </div>
        </li>`;
      })
      .join('');
  }

  vue.querySelector('.recherche').addEventListener('input', (e) => {
    etat.recherche = e.target.value;
    rafraichir();
  });
  ul.addEventListener('click', (e) => {
    const li = e.target.closest('li[data-id]');
    if (li) ouvrirRecette(conteneur, Number(li.dataset.id));
  });
  vue.querySelector('#ajouter').addEventListener('click', () => ouvrirRecette(conteneur, null));

  rafraichir();
}

// ======================= Fiche (ajout / modification) =======================

export async function ouvrirRecette(conteneur, id) {
  const nouveau = !id;
  const [ingredients, existante] = await Promise.all([listerIngredients(), id ? chargerRecette(id) : null]);
  const recette = existante ?? { nom: '', typeRepas: 'diner', portions: PORTIONS_PAR_DEFAUT, ingredients: [], etapes: '' };
  const index = indexerIngredients(ingredients);

  // Pendant l'édition, chaque ligne a le format de l'éditeur (nom + valeurs pour 100 g).
  // À l'enregistrement, on ne garde que { ingredientId, grammes }.
  const aliments = [];
  let manquants = 0;
  for (const ligne of recette.ingredients) {
    const ing = index.get(ligne.ingredientId);
    if (ing) aliments.push(alimentDepuisIngredient(ing, ligne.grammes));
    else manquants++;
  }

  conteneur.innerHTML = '';
  window.scrollTo(0, 0);

  const vue = html(`<section>
    <button type="button" class="retour">${icone('gauche')}Retour</button>
    <h1>${nouveau ? 'Nouvelle recette' : 'Modifier la recette'}</h1>
    ${manquants ? `<p class="info">${manquants} ingrédient${manquants > 1 ? 's' : ''} de cette recette n'existe${manquants > 1 ? 'nt' : ''} plus dans ta base : retiré${manquants > 1 ? 's' : ''} de la recette. Enregistre pour confirmer.</p>` : ''}
    <div class="formulaire">
      <label for="nom">Nom</label>
      <input id="nom" type="text" value="${echapper(recette.nom)}" placeholder="ex. Poulet curry riz" />

      <label>Type de repas</label>
      <div class="choix choix-multi deux-colonnes" id="types">
        ${TYPES_REPAS.map(([v, l]) => `<button type="button" data-valeur="${v}" class="${v === recette.typeRepas ? 'actif' : ''}">${l}</button>`).join('')}
      </div>

      <div class="ligne">
        <label for="portions">Nombre de portions</label>
        <input id="portions" type="text" inputmode="numeric" value="${formaterNombre(recette.portions)}" />
      </div>

      <h2>Ingrédients (recette entière)</h2>
      <div id="lignes"></div>

      <div class="carte totaux">
        <div><strong>Recette entière :</strong> <span id="total"></span></div>
        <div><strong>Par portion :</strong> <span id="portion"></span></div>
      </div>

      <label for="etapes">Étapes <small>(facultatif)</small></label>
      <textarea id="etapes" rows="5" placeholder="1. Cuire le riz…">${echapper(recette.etapes ?? '')}</textarea>
    </div>

    <ul class="erreurs" id="erreurs" hidden></ul>
    <button type="button" class="bouton principal" id="enregistrer">Enregistrer</button>
    ${nouveau ? '' : '<button type="button" class="bouton danger" id="supprimer">Supprimer cette recette</button>'}
  </section>`);
  conteneur.append(vue);
  const $ = (s) => vue.querySelector(s);

  function lirePortions() {
    return lireNombre($('#portions').value);
  }

  function majTotaux() {
    // Les lignes de l'éditeur ont le format du journal : on réutilise totalRepas.
    const total = totalRepas({ aliments });
    $('#total').textContent = formaterTotal(total);
    const n = lirePortions();
    $('#portion').textContent = n >= 1 ? formaterTotal(parPortion(total, n)) : '—';
  }

  const editeur = creerEditeurAliments({ ingredients, aliments, surChangement: majTotaux });
  $('#lignes').append(editeur.element);
  $('#portions').addEventListener('input', majTotaux);

  $('#types').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    recette.typeRepas = b.dataset.valeur;
    vue.querySelectorAll('#types button').forEach((x) => x.classList.toggle('actif', x === b));
  });

  $('#enregistrer').addEventListener('click', async () => {
    const resultat = {
      ...recette,
      nom: $('#nom').value.trim(),
      portions: lirePortions(),
      ingredients: aliments.map((a) => ({ ingredientId: a.ingredientId, grammes: a.grammes })),
      etapes: $('#etapes').value.trim(),
    };
    const erreurs = validerRecette(resultat);
    if (erreurs.length) {
      $('#erreurs').innerHTML = erreurs.map((m) => `<li>${echapper(m)}</li>`).join('');
      $('#erreurs').hidden = false;
      $('#erreurs').scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    await enregistrerRecette(resultat);
    retourListe();
  });

  $('#supprimer')?.addEventListener('click', async () => {
    if (!confirm(`Supprimer la recette « ${recette.nom} » ?`)) return;
    await supprimerRecette(id);
    retourListe();
  });

  function retourListe() {
    conteneur.innerHTML = '';
    window.scrollTo(0, 0);
    afficherRecettes(conteneur);
  }
  $('.retour').addEventListener('click', retourListe);

  majTotaux();
}
