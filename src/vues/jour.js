import { repasDuJour, chargerObjectifs, changerStatut } from '../db.js';
import {
  TYPES_REPAS,
  totalRepas,
  totalJour,
  progression,
  dateLocale,
  decalerJour,
  versDate,
} from '../calculs/journal.js';
import { echapper, html } from './outils.js';
import { icone } from './icones.js';
import { ouvrirComposition } from './composer.js';

// Jour affiché (gardé en mémoire quand on revient de l'écran de composition).
let jourAffiche = null;

const BARRES = [
  ['kcal', 'Calories', 'kcal'],
  ['proteines', 'Protéines', 'g'],
  ['glucides', 'Glucides', 'g'],
  ['lipides', 'Lipides', 'g'],
];

const formatDate = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });

function titreDuJour(date) {
  const aujourdhui = dateLocale();
  if (date === aujourdhui) return "Aujourd'hui";
  if (date === decalerJour(aujourdhui, -1)) return 'Hier';
  if (date === decalerJour(aujourdhui, 1)) return 'Demain';
  return dateLongue(date);
}

/** Description courte d'un repas : « Riz (100 g), Poulet (150 g) » ou le nom de la saisie rapide. */
function description(repas) {
  if (repas.saisieRapide) return repas.saisieRapide.nom || 'Saisie rapide';
  return repas.aliments.map((a) => `${a.nom} (${Math.round(a.grammes)} g)`).join(', ');
}

const STATUTS = { prevu: 'prévu', saute: 'sauté' };

const nombre = (n) => Math.round(n).toLocaleString('fr-FR');

/** « jeudi 4 décembre », avec une majuscule. */
function dateLongue(date) {
  const texte = formatDate.format(versDate(date));
  return texte.charAt(0).toUpperCase() + texte.slice(1);
}

/** Largeur d'une barre (0 à 100 %) et classe « trop » si l'objectif est dépassé de plus de 5 %. */
function barre(mange, objectif, grande = false) {
  const trop = mange > objectif * 1.05 ? ' trop' : '';
  return `<div class="barre${grande ? ' grande' : ''}"><div class="remplissage${trop}"
    style="width:${progression(mange, objectif) * 100}%"></div></div>`;
}

/**
 * Carte du haut : ce qu'il reste à manger en kcal (le chiffre le plus utile pour composer
 * les repas non planifiés), puis une mini-barre par macro avec « mangé / objectif » et le reste.
 */
function resume(mange, objectifs) {
  const resteKcal = objectifs.kcal - mange.kcal;
  const macros = BARRES.slice(1).map(([cle, libelle, unite]) => {
    const reste = objectifs[cle] - mange[cle];
    return `<div class="macro">
      <span class="libelle">${libelle}</span>
      ${barre(mange[cle], objectifs[cle])}
      <span class="valeur">${nombre(mange[cle])} <small>/ ${nombre(objectifs[cle])} ${unite}</small></span>
      <small class="${reste < 0 ? 'depasse' : ''}">${reste < 0 ? `${nombre(-reste)} ${unite} en trop` : `reste ${nombre(reste)} ${unite}`}</small>
    </div>`;
  }).join('');
  return `<div class="carte resume">
    <span class="libelle">${resteKcal < 0 ? 'Objectif dépassé' : 'Reste à manger'}</span>
    <p class="grand-chiffre"><strong class="${resteKcal < 0 ? 'depasse' : ''}">${nombre(Math.abs(resteKcal))}</strong>
      kcal${resteKcal < 0 ? ' en trop' : ''} <span>· ${nombre(mange.kcal)} / ${nombre(objectifs.kcal)}</span></p>
    ${barre(mange.kcal, objectifs.kcal, true)}
    <div class="macros-jour">${macros}</div>
  </div>`;
}

export async function afficherJour(conteneur) {
  jourAffiche ??= dateLocale();
  const date = jourAffiche;
  const [repas, objectifs] = await Promise.all([repasDuJour(date), chargerObjectifs()]);
  const mange = totalJour(repas);

  const vue = html(`<section>
    <div class="entete-jour">
      <button type="button" class="fleche" data-decalage="-1" aria-label="Jour précédent">${icone('gauche')}</button>
      <div class="titre-jour">
        ${titreDuJour(date) === dateLongue(date) ? '' : `<p class="surtitre">${dateLongue(date)}</p>`}
        <h1>${titreDuJour(date)}</h1>
      </div>
      <button type="button" class="fleche" data-decalage="1" aria-label="Jour suivant">${icone('droite')}</button>
    </div>
    ${date === dateLocale() ? '' : `<button type="button" class="lien-aujourdhui">Revenir à aujourd'hui</button>`}

    ${objectifs ? resume(mange, objectifs) : `<div class="carte"><p class="vide">Remplis ton profil (onglet Profil) pour voir tes objectifs.</p></div>`}

    ${TYPES_REPAS.map(([type, libelle]) => {
      const duType = repas.filter((r) => r.typeRepas === type);
      const kcalType = totalJour(duType).kcal;
      return `<div class="groupe-repas">
        <div class="titre-groupe">
          <h2>${libelle}</h2>
          <span>${kcalType ? `${Math.round(kcalType)} kcal` : ''}</span>
          <button type="button" class="ajouter" data-type="${type}" aria-label="Ajouter : ${libelle}">${icone('plus')}</button>
        </div>
        <ul class="liste repas">
          ${duType.map((r) => `<li data-id="${r.id}" class="${r.statut !== 'valide' ? 'non-valide' : ''}">
            <div class="infos">
              <strong>${echapper(r.nom || description(r))}</strong>
              ${r.nom ? `<span>${echapper(description(r))}</span>` : ''}
              ${STATUTS[r.statut] ? `<span class="badge">${STATUTS[r.statut]}</span>` : ''}
              ${r.statut === 'prevu' ? `<div class="actions-repas">
                <button type="button" data-statut="valide">${icone('valider')} Valider</button>
                <button type="button" data-statut="saute">Sauté</button></div>` : ''}
              ${r.statut === 'saute' ? `<div class="actions-repas">
                <button type="button" data-statut="prevu">Annuler « sauté »</button></div>` : ''}
            </div>
            <span class="kcal-repas">${Math.round(totalRepas(r).kcal)} kcal</span>
          </li>`).join('')}
        </ul>
      </div>`;
    }).join('')}
  </section>`);
  conteneur.append(vue);

  const redessiner = () => {
    conteneur.innerHTML = '';
    window.scrollTo(0, 0);
    afficherJour(conteneur);
  };

  // Historique : jour précédent / suivant
  vue.querySelectorAll('.fleche').forEach((b) =>
    b.addEventListener('click', () => {
      jourAffiche = decalerJour(jourAffiche, Number(b.dataset.decalage));
      redessiner();
    }),
  );
  vue.querySelector('.lien-aujourdhui')?.addEventListener('click', () => {
    jourAffiche = dateLocale();
    redessiner();
  });

  // Nouveau repas d'un type donné
  vue.querySelectorAll('.ajouter').forEach((b) =>
    b.addEventListener('click', () =>
      ouvrirComposition(conteneur, { date, typeRepas: b.dataset.type }, redessiner),
    ),
  );

  // Toucher un repas : le modifier. Toucher un bouton Valider / Sauté : changer son statut.
  vue.querySelectorAll('.repas li[data-id]').forEach((li) =>
    li.addEventListener('click', async (e) => {
      const id = Number(li.dataset.id);
      const bouton = e.target.closest('button[data-statut]');
      if (bouton) {
        await changerStatut(id, bouton.dataset.statut);
        // On garde la position dans la page : on redessine sans remonter en haut.
        const y = window.scrollY;
        conteneur.innerHTML = '';
        await afficherJour(conteneur);
        window.scrollTo(0, y);
        return;
      }
      ouvrirComposition(conteneur, { id }, redessiner);
    }),
  );
}
