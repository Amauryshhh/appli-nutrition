import {
  listerIngredients,
  chargerRepas,
  enregistrerRepas,
  supprimerRepas,
  repasDuJour,
  chargerObjectifs,
} from '../db.js';
import {
  TYPES_REPAS,
  totalRepas,
  totalJour,
  resteAManger,
  validerRepas,
} from '../calculs/journal.js';
import { lireNombre, formaterNombre, echapper, html, formaterReste, formaterTotal } from './outils.js';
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

  const [ingredients, objectifs, repasJour] = await Promise.all([
    listerIngredients(),
    chargerObjectifs(),
    repasDuJour(repas.date),
  ]);
  // Ce qui a déjà été mangé ce jour-là, SANS le repas en cours de modification.
  const dejaMange = totalJour(repasJour.filter((r) => r.id !== repas.id));

  // Mode saisie rapide : on garde aussi les ingrédients en mémoire pour pouvoir revenir en arrière.
  let rapide = Boolean(repas.saisieRapide);
  const saisieRapide = { nom: '', ...repas.saisieRapide };

  conteneur.innerHTML = '';
  window.scrollTo(0, 0);

  const vue = html(`<section>
    <button type="button" class="retour">← Retour</button>
    <h1>${nouveau ? 'Nouveau repas' : 'Modifier le repas'}</h1>

    <div class="choix choix-multi deux-colonnes" id="types">
      ${TYPES_REPAS.map(([v, l]) => `<button type="button" data-valeur="${v}" class="${v === repas.typeRepas ? 'actif' : ''}">${l}</button>`).join('')}
    </div>

    <label class="case">
      <input type="checkbox" id="rapide" ${rapide ? 'checked' : ''} />
      Saisie rapide (sans ingrédients)
    </label>

    <div id="mode-ingredients"></div>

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
    <button type="button" class="bouton principal" id="enregistrer">Enregistrer</button>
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
  $('#mode-ingredients').append(editeur.element);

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
  $('#enregistrer').addEventListener('click', async () => {
    const r = repasCourant();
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
  });

  $('#supprimer')?.addEventListener('click', async () => {
    if (!confirm('Supprimer ce repas ?')) return;
    await supprimerRepas(repas.id);
    retour();
  });

  $('.retour').addEventListener('click', retour);

  majMode();
}
