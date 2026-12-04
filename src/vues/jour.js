// Écran Jour : le semainier (un anneau par jour), les jauges de ce qu'il reste à manger,
// puis les 4 repas en grille. Toucher un repas ouvre une feuille avec ses actions.
import { repasEntre, chargerObjectifs, changerStatut } from '../db.js';
import { TYPES_REPAS, totalRepas, totalJour, progression, dateLocale, decalerJour, versDate } from '../calculs/journal.js';
import { lundiDeLaSemaine } from '../calculs/planning.js';
import { semainier } from '../calculs/semainier.js';
import { echapper, html } from './outils.js';
import { icone } from './icones.js';
import { ouvrirFeuille } from './feuille.js';
import { ouvrirComposition } from './composer.js';

// Jour affiché (gardé en mémoire quand on revient de l'écran de composition).
let jourAffiche = null;

const JAUGES = [
  ['kcal', 'Calories', 'kcal'],
  ['proteines', 'Protéines', 'g'],
  ['glucides', 'Glucides', 'g'],
  ['lipides', 'Lipides', 'g'],
];
const LETTRES = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];

const formatDate = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
const nombre = (n) => Math.round(n).toLocaleString('fr-FR');

/** « Jeudi 4 décembre », avec une majuscule. */
function dateLongue(date) {
  const texte = formatDate.format(versDate(date));
  return texte.charAt(0).toUpperCase() + texte.slice(1);
}

function titreDuJour(date) {
  const aujourdhui = dateLocale();
  if (date === aujourdhui) return "Aujourd'hui";
  if (date === decalerJour(aujourdhui, -1)) return 'Hier';
  if (date === decalerJour(aujourdhui, 1)) return 'Demain';
  return dateLongue(date);
}

/** Nom court d'un repas : son nom, sinon ses aliments (« Riz, Poulet »). */
function nomRepas(r) {
  if (r.nom) return r.nom;
  if (r.saisieRapide) return r.saisieRapide.nom || 'Saisie rapide';
  return r.aliments.map((a) => a.nom).join(', ');
}

/**
 * Petit anneau d'un jour. Même astuce que l'anneau du Profil : un trait pointillé
 * « longueur visible, reste caché » dessine un arc proportionnel à `part`.
 */
function anneauJour({ etat, part }) {
  const tour = 2 * Math.PI * 15;
  return `<svg viewBox="0 0 36 36" class="anneau-jour etat-${etat}" aria-hidden="true">
    <circle class="piste" cx="18" cy="18" r="15" />
    ${part > 0 ? `<circle class="arc" cx="18" cy="18" r="15" transform="rotate(-90 18 18)"
      stroke-dasharray="${(part * tour).toFixed(1)} ${tour.toFixed(1)}" />` : ''}
  </svg>`;
}

const ETATS = { vide: 'rien de validé', partiel: 'en cours', atteint: 'objectif atteint', depasse: 'objectif dépassé' };

function bandeSemaine(jours, date) {
  const aujourdhui = dateLocale();
  return `<div class="semainier">
    <button type="button" class="chevron" data-semaine="-7" aria-label="Semaine précédente">${icone('gauche')}</button>
    ${jours.map((j, i) => `<button type="button" class="jour-semainier${j.date === date ? ' choisi' : ''}${j.date === aujourdhui ? ' aujourdhui' : ''}"
        data-date="${j.date}" aria-label="${dateLongue(j.date)}, ${ETATS[j.etat]}">
        <span class="lettre">${LETTRES[i]}</span>${anneauJour(j)}<span class="numero">${Number(j.date.slice(8))}</span>
      </button>`).join('')}
    <button type="button" class="chevron" data-semaine="7" aria-label="Semaine suivante">${icone('droite')}</button>
  </div>`;
}

/**
 * Jauges : « mangé / objectif » à droite de chaque barre (en orange si l'objectif est dépassé).
 * En haut de la carte : les kcal qu'il reste à manger (ou en trop).
 */
function jauges(mange, objectifs) {
  const resteKcal = objectifs.kcal - mange.kcal;
  return `<div class="carte jauges">
    <div class="tete-jauges">${resteKcal < 0
      ? `<span>Objectif dépassé</span><strong class="trop">+${nombre(-resteKcal)} kcal</strong>`
      : `<span>Il te reste</span><strong>${nombre(resteKcal)} kcal</strong>`}</div>
    ${JAUGES.map(([cle, libelle, unite]) => {
      const trop = mange[cle] > objectifs[cle];
      return `<div class="jauge${trop ? ' trop' : ''}">
        <span class="libelle">${libelle}</span>
        <span class="valeur-jauge"><strong>${nombre(mange[cle])}</strong> <small>/ ${nombre(objectifs[cle])} ${unite}</small></span>
        <div class="barre grande"><div class="remplissage${trop ? ' trop' : ''}" style="width:${progression(mange[cle], objectifs[cle]) * 100}%"></div></div>
      </div>`;
    }).join('')}
  </div>`;
}

/**
 * Une case de la grille pour un type de repas (vide, prévu, validé ou sauté).
 * Toutes les cases ont la même hauteur et ne montrent que le type et les kcal :
 * le détail (plat, aliments) est dans la feuille qui s'ouvre au toucher.
 */
function caseRepas(type, libelle, duType) {
  if (!duType.length) {
    return `<button type="button" class="case-repas vide" data-type="${type}" aria-label="Ajouter : ${libelle}">
      <span class="libelle">${libelle}</span><span class="rond-plus">${icone('plus')}</span>
    </button>`;
  }
  const valides = duType.filter((r) => r.statut === 'valide');
  const prevus = duType.filter((r) => r.statut === 'prevu');
  // Les kcal affichées : celles des repas validés, sinon celles prévues (en grisé).
  const kcal = valides.length ? totalJour(valides).kcal : prevus.reduce((s, r) => s + totalRepas(r).kcal, 0);
  const tousSautes = !valides.length && !prevus.length;
  const etat = prevus.length ? 'prevu' : tousSautes ? 'saute' : 'valide';
  return `<button type="button" class="case-repas ${etat}" data-type="${type}" aria-label="${libelle}${etat === 'prevu' ? ', à valider' : ''}">
    <span class="libelle">${libelle}</span>
    <strong class="kcal">${tousSautes ? 'Sauté' : `${nombre(kcal)} <small>kcal</small>`}</strong>
  </button>`;
}

/** Détail d'un repas dans la feuille : macros, aliments, boutons selon son statut. */
function detailRepas(r, avecNom) {
  const t = totalRepas(r);
  const actions = {
    prevu: `<button type="button" class="bouton principal" data-statut="valide" data-id="${r.id}">${icone('valider')} Valider</button>
      <div class="actions-secondaires">
        <button type="button" class="bouton" data-modifier="${r.id}">Modifier</button>
        <button type="button" class="bouton" data-statut="saute" data-id="${r.id}">Sauté</button>
      </div>`,
    valide: `<button type="button" class="bouton" data-modifier="${r.id}">Modifier</button>`,
    saute: `<button type="button" class="bouton" data-statut="prevu" data-id="${r.id}">Annuler « sauté »</button>`,
  }[r.statut];
  return `<div class="detail-repas ${r.statut}">
    <p class="nom-detail"><strong>${avecNom ? echapper(nomRepas(r)) : ''}</strong><span>${nombre(t.kcal)} kcal</span></p>
    <p class="macros-detail"><span>P ${nombre(t.proteines)} g</span><span>G ${nombre(t.glucides)} g</span><span>L ${nombre(t.lipides)} g</span></p>
    ${r.aliments?.length ? `<ul class="aliments-detail">${r.aliments.map((a) => `<li><span>${echapper(a.nom)}</span><span>${Math.round(a.grammes)} g</span></li>`).join('')}</ul>` : ''}
    ${actions ?? ''}
  </div>`;
}

export async function afficherJour(conteneur) {
  jourAffiche ??= dateLocale();
  const date = jourAffiche;
  const lundi = lundiDeLaSemaine(date);
  const [repasSemaine, objectifs] = await Promise.all([repasEntre(lundi, decalerJour(lundi, 6)), chargerObjectifs()]);
  const repas = repasSemaine.filter((r) => r.date === date);
  const mange = totalJour(repas);
  const titre = titreDuJour(date);

  const vue = html(`<section class="jour">
    ${titre === dateLongue(date) ? '' : `<p class="surtitre">${dateLongue(date)}</p>`}
    <h1 class="titre-jour-seul">${titre}</h1>
    ${bandeSemaine(semainier(date, repasSemaine, objectifs?.kcal), date)}
    ${date === dateLocale() ? '' : `<button type="button" class="lien-aujourdhui">Revenir à aujourd'hui</button>`}

    ${objectifs ? jauges(mange, objectifs) : `<div class="carte"><p class="vide">Remplis ton profil (onglet Profil) pour voir tes objectifs.</p></div>`}

    <div class="grille-repas">
      ${TYPES_REPAS.map(([type, libelle]) => caseRepas(type, libelle, repas.filter((r) => r.typeRepas === type))).join('')}
    </div>
  </section>`);
  conteneur.append(vue);

  // Redessine l'écran ; on garde la position dans la page (sauf si on change de jour).
  const redessiner = async (garderPosition = true) => {
    const y = garderPosition ? window.scrollY : 0;
    conteneur.innerHTML = '';
    await afficherJour(conteneur);
    window.scrollTo(0, y);
  };
  const changerJour = (nouveau) => {
    jourAffiche = nouveau;
    redessiner(false);
  };
  const composer = (options) => ouvrirComposition(conteneur, options, () => redessiner(false));

  vue.querySelector('.semainier').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.semaine) changerJour(decalerJour(date, Number(b.dataset.semaine)));
    else if (b.dataset.date && b.dataset.date !== date) changerJour(b.dataset.date);
  });
  vue.querySelector('.lien-aujourdhui')?.addEventListener('click', () => changerJour(dateLocale()));

  vue.querySelector('.grille-repas').addEventListener('click', (e) => {
    const b = e.target.closest('.case-repas');
    if (!b) return;
    const type = b.dataset.type;
    const duType = repas.filter((r) => r.typeRepas === type);
    if (!duType.length) composer({ date, typeRepas: type });
    else feuilleRepas(type, duType);
  });

  // Feuille d'un type de repas : chaque repas avec ses actions, et « Ajouter » en bas.
  function feuilleRepas(type, duType) {
    const libelle = TYPES_REPAS.find(([t]) => t === type)[1];
    const { element, fermer } = ouvrirFeuille({
      titre: duType.length === 1 ? `${libelle} · ${echapper(nomRepas(duType[0]))}` : libelle,
      focus: false,
      fermerTexte: 'Fermer',
      contenu: `${duType.map((r) => detailRepas(r, duType.length > 1)).join('')}
        <button type="button" class="ajouter-repas" data-ajouter>${icone('plus')} Ajouter</button>`,
    });
    element.querySelector('.contenu-feuille').addEventListener('click', async (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.statut) {
        await changerStatut(Number(b.dataset.id), b.dataset.statut);
        fermer();
        redessiner();
      } else if (b.dataset.modifier) {
        fermer();
        composer({ id: Number(b.dataset.modifier) });
      } else if (b.hasAttribute('data-ajouter')) {
        fermer();
        composer({ date, typeRepas: type });
      }
    });
  }
}
