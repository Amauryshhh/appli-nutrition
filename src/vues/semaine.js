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

const jourCourt = new Intl.DateTimeFormat('fr-FR', { weekday: 'short' });

/** « lun. soir → mar. midi » : les deux repas servis par un plat cuisiné. */
function repereCreneau(creneau) {
  const j = (date) => jourCourt.format(versDate(date));
  return `${j(creneau.repas[0].date)} soir → ${j(creneau.repas[1].date)} midi`;
}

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
    // Jauge : coût de la semaine par rapport au budget (orange si dépassé).
    const depasse = budget && cout.cout > budget;
    const n = cout.sansPrix.length;
    ligneCout = `<div class="carte budget ${depasse ? 'cout-depasse' : ''}">
      <div class="ligne-budget"><span>${budget ? 'Budget' : 'Coût estimé'}</span>
        <span><strong>${formaterEuros(cout.cout)}</strong>${budget ? ` <small>/ ${formaterEuros(budget)}</small>` : ''}</span></div>
      ${budget ? `<div class="barre"><div class="remplissage ${depasse ? 'trop' : ''}" style="width:${Math.min(100, (cout.cout / budget) * 100)}%"></div></div>` : ''}
      ${depasse || n ? `<small class="${depasse ? 'depasse' : ''}">${depasse ? `+${formaterEuros(cout.cout - budget)} au-dessus` : ''}${depasse && n ? ' · ' : ''}${n ? `<span class="discret">${n} sans prix</span>` : ''}</small>` : ''}
    </div>`;
  }

  const vue = html(`<section>
    <div class="entete-jour">
      <button type="button" class="fleche" data-decalage="-7" aria-label="Semaine précédente">${icone('gauche')}</button>
      <h1>Semaine du ${formatSemaine.format(versDate(semaine))}</h1>
      <button type="button" class="fleche" data-decalage="7" aria-label="Semaine suivante">${icone('droite')}</button>
    </div>
    ${semaine === semaineCourante() ? '' : '<button type="button" class="lien-aujourdhui">Revenir à cette semaine</button>'}

    <div class="generation">
      ${vides.length ? `<button type="button" class="bouton principal" id="generer">${icone('magie')} Générer ma semaine</button>` : ''}
      ${remplacables.length ? `<button type="button" class="bouton" id="regenerer">${icone('rafraichir')} Tout régénérer</button>` : ''}
    </div>
    <div id="message-generation"></div>
    ${ligneCout}

    ${creneaux.map((c) => {
      const plat = plan.plats[c.jour];
      if (!platRempli(plat)) {
        return `<div class="carte plat vide-plat" data-jour="${c.jour}">
          <h2>${repereCreneau(c)}</h2>
          <div class="actions-vide">
            <button type="button" class="choisir">${icone('plus')} Choisir</button>
            <button type="button" class="proposer">${icone('magie')} Proposer</button>
          </div></div>`;
      }
      const repas = parPortion(totalRecette(plat, index).total, PORTIONS_PAR_PLAT);
      // Toute la carte s'ouvre au toucher (modifier) ; les petits boutons icônes font le reste.
      return `<div class="carte plat" data-jour="${c.jour}" role="button" aria-label="Modifier ${echapper(plat.nom)}">
        <h2>${repereCreneau(c)}</h2>
        <strong class="nom-plat">${echapper(plat.nom)}</strong>
        <div class="bas-plat">
        <div class="pastilles-plat">
          <span>${Math.round(repas.kcal)} kcal</span><span>${Math.round(repas.proteines)} g prot.</span>
          <span>${formaterEuros(coutPlat(plat, index).cout)}</span>
        </div>
        <div class="actions-plat">
          ${plat.verrouille ? '' : `<button type="button" class="proposer" aria-label="Proposer un autre plat">${icone('rafraichir')}</button>`}
          <button type="button" class="cadenas ${plat.verrouille ? 'actif' : ''}" aria-label="${plat.verrouille ? 'Déverrouiller' : 'Verrouiller'}">${icone(plat.verrouille ? 'cadenas' : 'ouvert')}</button>
          <button type="button" class="retirer-plat" aria-label="Retirer">${icone('poubelle')}</button>
        </div>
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
    // Toucher une carte remplie (hors de ses boutons) ouvre le plat.
    if (!carte.classList.contains('vide-plat')) {
      carte.addEventListener('click', (e) => {
        if (!e.target.closest('button')) ouvrir();
      });
    }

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
      morceaux.push(`${r.remplis.length} plat${r.remplis.length > 1 ? 's' : ''} proposé${r.remplis.length > 1 ? 's' : ''}.`);
    }
    if (r.impossibles.length) {
      morceaux.push(`Rien trouvé pour : ${r.impossibles.map((j) => `${JOURS[j].toLowerCase()} soir`).join(', ')}. `
        + 'Ajoute des recettes, ou des protéines et féculents.');
    }
    if (r.depassement > 0) {
      morceaux.push(`Budget dépassé de ${formaterEuros(r.depassement)}, même au moins cher.`);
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
  // Bouton seulement s'il y a quelque chose à envoyer ; sinon une simple mention « validée ».
  if (plan.aValider) {
    blocValidation.append(html(`<div>
      <button type="button" class="bouton principal" id="valider">${icone('valider')} Valider la semaine</button>
      ${dejaEnvoyee ? '<p class="note centre">Modifications pas encore dans le suivi</p>' : ''}
    </div>`));
    blocValidation.querySelector('#valider').addEventListener('click', async () => {
      // Le bilan est gardé dans une variable du module pour l'afficher après le redessin.
      dernierBilan = await validerSemaine(plan, creneaux, ingredients);
      redessiner();
    });
  } else if (auMoinsUnPlat) {
    blocValidation.append(html(`<p class="etat-valide">${icone('valider')} Semaine validée</p>`));
  }
  if (dernierBilan) {
    const b = dernierBilan;
    const morceaux = [
      b.creer && `${b.creer} repas ajouté${b.creer > 1 ? 's' : ''}`,
      b.maj && `${b.maj} mis à jour`,
      b.supprimer && `${b.supprimer} retiré${b.supprimer > 1 ? 's' : ''}`,
      b.garder && `${b.garder} inchangé${b.garder > 1 ? 's' : ''}`,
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
