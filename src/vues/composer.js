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
import {
  TYPES_REPAS,
  totalRepas,
  totalJour,
  resteAManger,
  validerRepas,
} from '../calculs/journal.js';
import { lireNombre, formaterNombre, echapper, html, formaterReste, formaterTotal } from './outils.js';
import { icone } from './icones.js';
import { creerEditeurAliments } from './editeur-aliments.js';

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

  // Mode saisie rapide : on garde aussi les ingrédients en mémoire pour pouvoir revenir en arrière.
  let rapide = Boolean(repas.saisieRapide);
  const saisieRapide = { nom: '', ...repas.saisieRapide };

  conteneur.innerHTML = '';
  window.scrollTo(0, 0);

  const vue = html(`<section>
    <button type="button" class="retour">${icone('gauche')}Retour</button>
    <h1>${nouveau ? 'Nouveau repas' : repas.statut === 'prevu' ? 'Repas prévu' : 'Modifier le repas'}</h1>
    ${repas.statut === 'prevu' ? '<p class="note">Ajuste les quantités si besoin, puis valide : il comptera alors dans ta journée.</p>' : ''}

    <div class="choix choix-multi deux-colonnes" id="types">
      ${TYPES_REPAS.map(([v, l]) => `<button type="button" data-valeur="${v}" class="${v === repas.typeRepas ? 'actif' : ''}">${l}</button>`).join('')}
    </div>

    <label class="case">
      <input type="checkbox" id="rapide" ${rapide ? 'checked' : ''} />
      Saisie rapide (sans ingrédients)
    </label>

    <div id="mode-ingredients">
      <button type="button" class="bouton" id="depuis-recette">${icone('livre')} Depuis une recette</button>
      <ul class="liste resultats" id="liste-recettes" hidden></ul>
    </div>

    <div id="mode-rapide" class="formulaire">
      <label for="r-nom">Description</label>
      <input id="r-nom" type="text" placeholder="ex. Burger au resto" value="${echapper(saisieRapide.nom)}" />
      ${[['kcal', 'Énergie (kcal)'], ['proteines', 'Protéines (g)'], ['glucides', 'Glucides (g)'], ['lipides', 'Lipides (g)']]
        .map(([cle, libelle]) => `
        <div class="ligne">
          <label for="r-${cle}">${libelle}</label>
          <input id="r-${cle}" data-cle="${cle}" type="text" inputmode="decimal" value="${formaterNombre(saisieRapide[cle])}" />
        </div>`).join('')}
    </div>

    <div class="carte totaux">
      <div><strong>Ce repas :</strong> <span id="total-repas"></span></div>
      <div id="bloc-reste"><strong>Il restera :</strong> <span id="reste"></span></div>
    </div>

    <ul class="erreurs" id="erreurs" hidden></ul>
    <button type="button" class="bouton principal" id="enregistrer">${repas.statut === 'prevu' ? `${icone('valider')} Valider ce repas` : 'Enregistrer'}</button>
    ${repas.statut === 'prevu' ? '<button type="button" class="bouton" id="enregistrer-prevu">Enregistrer sans valider</button>' : ''}
    ${nouveau ? '' : '<button type="button" class="bouton danger" id="supprimer">Supprimer ce repas</button>'}
  </section>`);
  conteneur.append(vue);

  const $ = (s) => vue.querySelector(s);

  // ---- Repas tel qu'il serait enregistré maintenant ----
  function repasCourant() {
    const r = { ...repas };
    if (rapide) {
      r.saisieRapide = { ...saisieRapide };
      delete r.aliments;
    } else {
      delete r.saisieRapide;
    }
    return r;
  }

  // ---- Totaux (mis à jour à chaque frappe, sans redessiner les champs) ----
  function majTotaux() {
    const total = totalRepas(repasCourant());
    $('#total-repas').textContent = formaterTotal(total);
    if (objectifs) {
      const apres = { ...dejaMange };
      for (const m of Object.keys(apres)) apres[m] += total[m];
      $('#reste').innerHTML = formaterReste(resteAManger(objectifs, apres));
    } else {
      $('#bloc-reste').hidden = true; // pas de profil = pas d'objectifs
    }
  }

  // ---- Lignes d'ingrédients du repas (éditeur partagé avec les recettes) ----
  const editeur = creerEditeurAliments({ ingredients, aliments: repas.aliments, surChangement: majTotaux });
  $('#mode-ingredients').prepend(editeur.element);

  // ---- Depuis une recette : ajoute les ingrédients d'UNE portion, modifiables ensuite ----
  const ulRecettes = $('#liste-recettes');
  function dessinerRecettes() {
    if (recettes.length === 0) {
      ulRecettes.innerHTML = '<li class="vide">Aucune recette : crée-en dans Ingrédients → Recettes.</li>';
      return;
    }
    // Les recettes du type de repas choisi d'abord (ex. Dîner), puis les autres.
    const triees = trierRecettes(recettes).sort(
      (a, b) => (a.typeRepas === repas.typeRepas ? 0 : 1) - (b.typeRepas === repas.typeRepas ? 0 : 1),
    );
    ulRecettes.innerHTML = triees
      .map((r) => {
        const portion = parPortion(totalRecette(r, index).total, r.portions);
        return `<li data-id="${r.id}">
          <div class="infos"><strong>${echapper(r.nom)}</strong>
          <span>1 portion : ${Math.round(portion.kcal)} kcal · ${Math.round(portion.proteines)} g prot.</span></div>
          <span class="plus">${icone('plus')}</span></li>`;
      })
      .join('');
  }
  $('#depuis-recette').addEventListener('click', () => {
    ulRecettes.hidden = !ulRecettes.hidden;
    if (!ulRecettes.hidden) dessinerRecettes();
  });
  ulRecettes.addEventListener('click', (e) => {
    const li = e.target.closest('li[data-id]');
    if (!li) return;
    const recette = recettes.find((r) => r.id === Number(li.dataset.id));
    repas.aliments.push(...alimentsPourPortions(recette, index, 1));
    ulRecettes.hidden = true;
    editeur.redessiner();
    majTotaux();
  });

  // ---- Saisie rapide ----
  $('#r-nom').addEventListener('input', (e) => (saisieRapide.nom = e.target.value));
  $('#mode-rapide').addEventListener('input', (e) => {
    if (!e.target.dataset.cle) return;
    saisieRapide[e.target.dataset.cle] = lireNombre(e.target.value);
    majTotaux();
  });

  function majMode() {
    $('#mode-ingredients').hidden = rapide;
    $('#mode-rapide').hidden = !rapide;
    majTotaux();
  }
  $('#rapide').addEventListener('change', (e) => {
    rapide = e.target.checked;
    majMode();
  });

  // ---- Type de repas ----
  $('#types').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    repas.typeRepas = b.dataset.valeur;
    vue.querySelectorAll('#types button').forEach((x) => x.classList.toggle('actif', x === b));
  });

  // ---- Enregistrer / supprimer ----
  // Repas prévu : « Valider ce repas » le passe en validé ; « Enregistrer sans valider » le laisse prévu.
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
      $('#erreurs').scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    await enregistrerRepas(r);
    retour();
  }
  const prevu = repas.statut === 'prevu';
  $('#enregistrer').addEventListener('click', () => enregistrer(prevu ? 'valide' : repas.statut));
  $('#enregistrer-prevu')?.addEventListener('click', () => enregistrer('prevu'));

  $('#supprimer')?.addEventListener('click', async () => {
    if (!confirm('Supprimer ce repas ?')) return;
    await supprimerRepas(repas.id);
    retour();
  });

  $('.retour').addEventListener('click', retour);

  majMode();
}
