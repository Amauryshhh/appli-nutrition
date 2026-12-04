import {
  chargerPlan,
  enregistrerPlan,
  chargerParametres,
  listerIngredients,
  listerRecettes,
  validerSemaine,
  chargerObjectifs,
  chargerProfil,
} from '../db.js';
import { coutPlat, coutSemaine, coutLignes, formaterEuros } from '../calculs/budget.js';
import { cibleParRepas, genererSemaine } from '../calculs/generateur.js';
import {
  JOURS,
  PORTIONS_PAR_PLAT,
  creneauxDeLaSemaine,
  semaineCourante,
  ingredientsPourPlat,
  platRempli,
} from '../calculs/planning.js';
import { indexerIngredients, trierRecettes, totalRecette, parPortion } from '../calculs/recettes.js';
import { alimentDepuisIngredient, totalRepas, validerRepas, decalerJour, versDate } from '../calculs/journal.js';
import { echapper, html, formaterTotal } from './outils.js';
import { icone } from './icones.js';
import { creerEditeurAliments } from './editeur-aliments.js';
import { afficherCourses } from './courses.js';

// Semaine affichée (gardée quand on revient de l'édition d'un plat).
let semaineAffichee = null;
// Message à afficher une fois après un redessin (résultat d'une génération).
let dernierMessage = null;

const formatCourt = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric' });
const formatSemaine = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' });
const court = (date) => formatCourt.format(versDate(date)); // « lun. 7 »

/** « dîner lun. 7 · déj. mar. 8 » */
function sousTitre(creneau) {
  return `dîner ${court(creneau.repas[0].date)} · déj. ${court(creneau.repas[1].date)}`;
}

// ======================= Vue de la semaine =======================

export async function afficherSemaine(conteneur) {
  semaineAffichee ??= semaineCourante();
  const semaine = semaineAffichee;
  const [plan, params, ingredients, objectifs, profil] = await Promise.all([
    chargerPlan(semaine),
    chargerParametres(),
    listerIngredients(),
    chargerObjectifs(),
    chargerProfil(),
  ]);
  const budget = profil.budgetSemaine > 0 ? profil.budgetSemaine : null;
  const creneaux = creneauxDeLaSemaine(semaine, params.joursCuisine);
  const index = indexerIngredients(ingredients);
  const cible = objectifs ? cibleParRepas(objectifs, params.pourcentNonPlanifie / 100) : null;
  const vides = creneaux.filter((c) => !platRempli(plan.plats[c.jour]));
  const remplacables = creneaux.filter((c) => platRempli(plan.plats[c.jour]) && !plan.plats[c.jour].verrouille);

  // Coût estimé de la semaine (prix au kg des ingrédients), comparé au budget du profil.
  const cout = coutSemaine(plan.plats, creneaux, index);
  const auMoinsUnPlatRempli = creneaux.length > vides.length;
  let ligneCout = '';
  if (auMoinsUnPlatRempli) {
    const depasse = budget && cout.cout > budget;
    const n = cout.sansPrix.length;
    ligneCout = `<div class="carte cout ${depasse ? 'cout-depasse' : ''}">
      <strong>Coût estimé : ${formaterEuros(cout.cout)}</strong>${budget ? ` / ${formaterEuros(budget)} de budget` : ''}
      ${depasse ? `<br><span class="depasse">Budget dépassé de ${formaterEuros(cout.cout - budget)}</span>` : ''}
      ${n ? `<br><small>${n} ingrédient${n > 1 ? 's' : ''} sans prix au kg : coût sous-estimé.</small>` : ''}
      ${budget ? '' : '<br><small>Indique un budget dans le Profil pour le comparer.</small>'}
    </div>`;
  }

  const vue = html(`<section>
    <div class="entete-jour">
      <button type="button" class="fleche" data-decalage="-7" aria-label="Semaine précédente">${icone('gauche')}</button>
      <h1>Semaine du ${formatSemaine.format(versDate(semaine))}</h1>
      <button type="button" class="fleche" data-decalage="7" aria-label="Semaine suivante">${icone('droite')}</button>
    </div>
    ${semaine === semaineCourante() ? '' : '<button type="button" class="lien-aujourdhui">Revenir à cette semaine</button>'}
    <p class="note">Chaque plat cuisiné fait ${PORTIONS_PAR_PLAT} portions : le dîner et le déjeuner du lendemain.
      ${cible ? `Cible par repas : ≈ ${Math.round(cible.kcal)} kcal · ${Math.round(cible.proteines)} g prot.` : ''}</p>

    <div class="generation">
      ${vides.length ? `<button type="button" class="bouton principal" id="generer">${icone('magie')} Générer ma semaine</button>` : ''}
      ${remplacables.length ? '<button type="button" class="bouton" id="regenerer">Tout régénérer (sauf verrouillés)</button>' : ''}
    </div>
    <div id="message-generation"></div>
    ${ligneCout}

    ${creneaux.map((c) => {
      const plat = plan.plats[c.jour];
      const entete = `<div class="titre-plat"><h2>${JOURS[c.jour]} soir</h2><span>${sousTitre(c)}</span></div>`;
      if (!platRempli(plat)) {
        return `<div class="carte plat" data-jour="${c.jour}">${entete}
          <div class="actions-plat">
            <button type="button" class="choisir">+ Choisir</button>
            <button type="button" class="proposer">${icone('magie')} Proposer</button>
          </div></div>`;
      }
      const repas = parPortion(totalRecette(plat, index).total, PORTIONS_PAR_PLAT);
      return `<div class="carte plat" data-jour="${c.jour}">${entete}
        <strong class="nom-plat">${echapper(plat.nom)}</strong>
        <span class="detail-plat">1 repas : ${Math.round(repas.kcal)} kcal · ${Math.round(repas.proteines)} g prot.
          · ≈ ${formaterEuros(coutPlat(plat, index).cout)} le plat${coutPlat(plat, index).sansPrix.length ? ' (prix incomplets)' : ''}</span>
        <div class="actions-plat">
          <button type="button" class="modifier">Modifier</button>
          ${plat.verrouille ? '' : '<button type="button" class="proposer">Autre</button>'}
          <button type="button" class="cadenas ${plat.verrouille ? 'actif' : ''}" aria-label="Verrouiller">${icone(plat.verrouille ? 'cadenas' : 'ouvert')}</button>
          <button type="button" class="retirer-plat">Retirer</button>
        </div>
      </div>`;
    }).join('')}
    <div id="validation"></div>
    ${auMoinsUnPlatRempli ? `<button type="button" class="bouton" id="courses">${icone('panier')} Liste de courses</button>` : ''}
  </section>`);
  conteneur.append(vue);

  const redessiner = () => {
    conteneur.innerHTML = '';
    window.scrollTo(0, 0);
    afficherSemaine(conteneur);
  };

  vue.querySelectorAll('.fleche').forEach((b) =>
    b.addEventListener('click', () => {
      semaineAffichee = decalerJour(semaineAffichee, Number(b.dataset.decalage));
      redessiner();
    }),
  );
  vue.querySelector('#courses')?.addEventListener('click', () => {
    conteneur.innerHTML = '';
    window.scrollTo(0, 0);
    afficherCourses(conteneur, semaine, redessiner);
  });
  vue.querySelector('.lien-aujourdhui')?.addEventListener('click', () => {
    semaineAffichee = semaineCourante();
    redessiner();
  });

  vue.querySelectorAll('.carte.plat').forEach((carte) => {
    const jour = Number(carte.dataset.jour);
    const creneau = creneaux.find((c) => c.jour === jour);
    const ouvrir = () => ouvrirPlat(conteneur, semaine, creneau, redessiner);
    carte.querySelector('.choisir')?.addEventListener('click', ouvrir);
    carte.querySelector('.modifier')?.addEventListener('click', ouvrir);

    carte.querySelector('.proposer')?.addEventListener('click', () => generer('creneau', jour));

    // Cadenas : le générateur ne touche pas à un plat verrouillé.
    carte.querySelector('.cadenas')?.addEventListener('click', async () => {
      plan.plats[jour].verrouille = !plan.plats[jour].verrouille;
      await enregistrerPlan(plan);
      redessiner();
    });

    carte.querySelector('.retirer-plat')?.addEventListener('click', async () => {
      if (!confirm(`Retirer « ${plan.plats[jour].nom} » du ${JOURS[jour].toLowerCase()} soir ?`)) return;
      const plat = plan.plats[jour];
      if (plat.journalIds?.some((id) => id !== null && id !== undefined)) {
        // Déjà envoyé dans le suivi : on garde la trace pour retirer les repas prévus à la validation.
        plan.plats[jour] = { nom: '', ingredients: [], verrouille: false, journalIds: plat.journalIds };
        plan.aValider = true;
      } else {
        delete plan.plats[jour];
      }
      await enregistrerPlan(plan);
      redessiner();
    });
  });

  // ---- Génération automatique ----
  // mode 'vides' (Générer ma semaine), 'tout' (Tout régénérer) ou 'creneau' (Proposer sur une carte)
  async function generer(mode, jour) {
    if (!cible) {
      dernierMessage = "Remplis d'abord ton profil (onglet Profil) : le générateur a besoin de tes objectifs.";
      redessiner();
      return;
    }
    const recettes = await listerRecettes();
    const r = genererSemaine({ plan, creneaux, mode, jour, ingredients, recettes, cible, budget });
    plan.plats = r.plats;
    if (r.remplis.length) plan.aValider = true;
    await enregistrerPlan(plan);
    const morceaux = [];
    if (r.remplis.length && mode !== 'creneau') {
      morceaux.push(`${r.remplis.length} plat${r.remplis.length > 1 ? 's' : ''} proposé${r.remplis.length > 1 ? 's' : ''}. Modifie, verrouille ou relance, puis valide la semaine.`);
    }
    if (r.impossibles.length) {
      morceaux.push(`Impossible de remplir : ${r.impossibles.map((j) => `${JOURS[j].toLowerCase()} soir`).join(', ')}. `
        + 'Il faut des recettes (dîner ou déjeuner) ou, dans ta base, au moins une protéine et un féculent non exclus, '
        + 'sans répéter un plat ni la protéine de la veille.');
    }
    if (r.depassement > 0) {
      morceaux.push(`Même en choisissant les plats les moins chers, le budget est dépassé de ${formaterEuros(r.depassement)}.`);
    }
    dernierMessage = morceaux.join(' ') || null;
    redessiner();
  }
  vue.querySelector('#generer')?.addEventListener('click', () => generer('vides'));
  vue.querySelector('#regenerer')?.addEventListener('click', () => {
    if (confirm(`Remplacer ${remplacables.length} plat${remplacables.length > 1 ? 's' : ''} non verrouillé${remplacables.length > 1 ? 's' : ''} ?`)) generer('tout');
  });
  if (dernierMessage) {
    vue.querySelector('#message-generation').append(html(`<p class="info">${echapper(dernierMessage)}</p>`));
    dernierMessage = null;
  }

  // ---- Valider la semaine : les repas deviennent « prévus » dans le suivi du jour ----
  const blocValidation = vue.querySelector('#validation');
  const auMoinsUnPlat = creneaux.some((c) => platRempli(plan.plats[c.jour]));
  const dejaEnvoyee = Object.values(plan.plats).some((p) => p.journalIds?.some((id) => id !== null && id !== undefined));
  if (auMoinsUnPlat || plan.aValider) {
    let etat;
    if (plan.aValider) etat = dejaEnvoyee ? 'Modifications pas encore envoyées dans le suivi.' : 'Semaine pas encore validée.';
    else etat = '✓ Semaine validée : les repas sont dans le suivi du jour, en « prévu ».';
    blocValidation.append(html(`<div>
      <button type="button" class="bouton principal" id="valider">Valider la semaine</button>
      <p class="note" id="etat-validation">${etat}</p>
    </div>`));
    blocValidation.querySelector('#valider').addEventListener('click', async () => {
      // Le bilan est gardé dans une variable du module pour l'afficher après le redessin.
      dernierBilan = await validerSemaine(plan, creneaux, ingredients);
      redessiner();
    });
  }
  if (dernierBilan) {
    const b = dernierBilan;
    const morceaux = [
      b.creer && `${b.creer} repas ajouté${b.creer > 1 ? 's' : ''}`,
      b.maj && `${b.maj} mis à jour`,
      b.supprimer && `${b.supprimer} retiré${b.supprimer > 1 ? 's' : ''}`,
      b.garder && `${b.garder} déjà mangé${b.garder > 1 ? 's' : ''} ou sauté${b.garder > 1 ? 's' : ''} (inchangé${b.garder > 1 ? 's' : ''})`,
    ].filter(Boolean);
    blocValidation.prepend(html(`<p class="info">${morceaux.join(' · ') || 'Rien à changer.'}</p>`));
    dernierBilan = null;
  }
}

// Bilan de la dernière validation, affiché une fois au redessin suivant.
let dernierBilan = null;

// ======================= Édition d'un plat =======================

/** Recettes à proposer : celles de type dîner ou déjeuner d'abord. */
function recettesProposees(recettes) {
  const rang = (r) => (r.typeRepas === 'diner' || r.typeRepas === 'dejeuner' ? 0 : 1);
  return trierRecettes(recettes).sort((a, b) => rang(a) - rang(b));
}

async function ouvrirPlat(conteneur, semaine, creneau, retour) {
  const [plan, ingredients, recettes] = await Promise.all([chargerPlan(semaine), listerIngredients(), listerRecettes()]);
  const index = indexerIngredients(ingredients);
  const plat = { nom: '', ingredients: [], verrouille: false, ...plan.plats[creneau.jour] };

  // Lignes au format de l'éditeur ; à l'enregistrement on ne garde que { ingredientId, grammes }.
  const aliments = plat.ingredients
    .filter((l) => index.has(l.ingredientId))
    .map((l) => alimentDepuisIngredient(index.get(l.ingredientId), l.grammes));

  conteneur.innerHTML = '';
  window.scrollTo(0, 0);

  const vue = html(`<section>
    <button type="button" class="retour">${icone('gauche')}Retour</button>
    <h1>${JOURS[creneau.jour]} soir</h1>
    <p class="note">${sousTitre(creneau)} · ${PORTIONS_PAR_PLAT} portions</p>
    <div class="formulaire">
      <label for="nom">Nom du plat</label>
      <input id="nom" type="text" value="${echapper(plat.nom)}" placeholder="ex. Poulet curry riz" />
    </div>

    <button type="button" class="bouton" id="depuis-recette">${icone('livre')} Choisir une recette</button>
    <ul class="liste resultats" id="liste-recettes" hidden></ul>

    <h2>Ingrédients (${PORTIONS_PAR_PLAT} portions)</h2>
    <div id="lignes"></div>

    <div class="carte totaux">
      <div><strong>Plat entier :</strong> <span id="total"></span></div>
      <div><strong>Par repas :</strong> <span id="repas"></span></div>
      <div><strong>Coût du plat :</strong> <span id="cout"></span></div>
    </div>

    <ul class="erreurs" id="erreurs" hidden></ul>
    <button type="button" class="bouton principal" id="enregistrer">Enregistrer</button>
  </section>`);
  conteneur.append(vue);
  const $ = (s) => vue.querySelector(s);

  function majTotaux() {
    const total = totalRepas({ aliments });
    $('#total').textContent = formaterTotal(total);
    $('#repas').textContent = formaterTotal(parPortion(total, PORTIONS_PAR_PLAT));
    const c = coutLignes(aliments, index);
    $('#cout').textContent = `≈ ${formaterEuros(c.cout)}${c.sansPrix.length ? ` (${c.sansPrix.length} sans prix)` : ''}`;
  }
  const editeur = creerEditeurAliments({ ingredients, aliments, surChangement: majTotaux });
  $('#lignes').append(editeur.element);

  // ---- Choisir une recette : remplace les ingrédients (quantités ramenées à 2 portions) ----
  const ulRecettes = $('#liste-recettes');
  $('#depuis-recette').addEventListener('click', () => {
    ulRecettes.hidden = !ulRecettes.hidden;
    if (ulRecettes.hidden) return;
    ulRecettes.innerHTML = recettes.length
      ? recettesProposees(recettes)
          .map((r) => {
            const portion = parPortion(totalRecette(r, index).total, r.portions);
            return `<li data-id="${r.id}"><div class="infos"><strong>${echapper(r.nom)}</strong>
              <span>1 portion : ${Math.round(portion.kcal)} kcal · ${Math.round(portion.proteines)} g prot.</span></div>
              <span class="plus">${icone('plus')}</span></li>`;
          })
          .join('')
      : '<li class="vide">Aucune recette : crée-en dans Ingrédients → Recettes, ou compose le plat ci-dessous.</li>';
  });
  ulRecettes.addEventListener('click', (e) => {
    const li = e.target.closest('li[data-id]');
    if (!li) return;
    const recette = recettes.find((r) => r.id === Number(li.dataset.id));
    const lignes = ingredientsPourPlat(recette)
      .filter((l) => index.has(l.ingredientId))
      .map((l) => alimentDepuisIngredient(index.get(l.ingredientId), l.grammes));
    aliments.splice(0, aliments.length, ...lignes); // remplace le contenu sans changer de tableau
    plat.recetteId = recette.id;
    $('#nom').value = recette.nom;
    ulRecettes.hidden = true;
    editeur.redessiner();
    majTotaux();
  });

  $('#enregistrer').addEventListener('click', async () => {
    // Mêmes règles qu'un repas : au moins un ingrédient, des grammes partout.
    const erreurs = validerRepas({ typeRepas: 'diner', aliments });
    if (erreurs.length) {
      $('#erreurs').innerHTML = erreurs.map((m) => `<li>${echapper(m)}</li>`).join('');
      $('#erreurs').hidden = false;
      $('#erreurs').scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    // Plat modifié à la main : son identité (« cle » du générateur) suit désormais ses ingrédients.
    const { cle, ...sansCle } = plat;
    plan.plats[creneau.jour] = {
      ...sansCle,
      nom: $('#nom').value.trim() || 'Plat maison',
      ingredients: aliments.map((a) => ({ ingredientId: a.ingredientId, grammes: a.grammes })),
    };
    plan.aValider = true; // le suivi du jour sera mis à jour en validant la semaine
    await enregistrerPlan(plan);
    retour();
  });

  $('.retour').addEventListener('click', retour);
  majTotaux();
}
