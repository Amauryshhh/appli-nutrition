// Écran Profil : l'anneau des objectifs en haut, l'objectif (sèche / maintien / masse),
// puis une grille de cases. Toucher une case ouvre une feuille pour modifier cette seule valeur.
import { chargerProfil, enregistrerProfil, chargerParametres, listerPesees, enregistrerPesee } from '../db.js';
import { dateLocale } from '../calculs/journal.js';
import { tendancePoids } from '../calculs/historique.js';
import { afficherEvolution } from './evolution.js';
import { calculerObjectifs, partsCaloriques, ajusterPoids } from '../calculs/objectifs.js';
import { lireNombre, formaterNombre, html } from './outils.js';
import { ouvrirFeuille } from './feuille.js';

const NIVEAUX = [
  ['sedentaire', 'Sédentaire', 'Peu ou pas de sport'],
  ['leger', 'Léger', '1 à 3 séances par semaine'],
  ['modere', 'Modéré', '3 à 5 séances par semaine'],
  ['actif', 'Actif', '6 à 7 séances par semaine'],
  ['tres_actif', 'Très actif', 'Sport intense et travail physique'],
];
const OBJECTIFS = [['seche', 'Sèche'], ['maintien', 'Maintien'], ['prise_de_masse', 'Prise de masse']];
const SEXES = [['homme', 'Homme'], ['femme', 'Femme']];

// Cases numériques : clé dans le profil → [libellé, unité, min, max]
const NUMERIQUES = {
  age: ['Âge', 'ans', 10, 120],
  tailleCm: ['Taille', 'cm', 100, 250],
  repasParJour: ['Repas par jour', '', 1, 10],
  budgetSemaine: ['Budget', '€ / sem.', 1, 1000],
};

const nombre = (n) => Math.round(n).toLocaleString('fr-FR');
const nomDe = (liste, code) => liste.find(([c]) => c === code)?.[1];

/**
 * Anneau en SVG : un cercle découpé en 3 arcs (protéines, glucides, lipides).
 * Astuce : un trait pointillé (stroke-dasharray) « longueur visible, longueur cachée » dessine
 * un arc ; stroke-dashoffset le fait commencer plus loin sur le cercle.
 */
function anneau(objectifs) {
  const r = 50;
  const tour = 2 * Math.PI * r; // circonférence
  const parts = partsCaloriques(objectifs);
  const ecart = 2; // petit blanc entre deux arcs
  let debut = 0;
  const arcs = ['proteines', 'glucides', 'lipides']
    .map((cle) => {
      const longueur = Math.max(0, parts[cle] * tour - ecart);
      const arc = `<circle class="arc-${cle}" cx="60" cy="60" r="${r}" stroke-dasharray="${longueur.toFixed(1)} ${tour.toFixed(1)}"
        stroke-dashoffset="${(-debut).toFixed(1)}" />`;
      debut += parts[cle] * tour;
      return arc;
    })
    .join('');
  return `<div class="anneau">
      <svg viewBox="0 0 120 120" aria-hidden="true"><g transform="rotate(-90 60 60)">${arcs}</g></svg>
      <div class="centre-anneau"><strong>${nombre(objectifs.kcal)}</strong><span>kcal / jour</span></div>
    </div>
    <ul class="legende-anneau">
      <li class="leg-proteines"><strong>${objectifs.proteines} g</strong> protéines</li>
      <li class="leg-glucides"><strong>${objectifs.glucides} g</strong> glucides</li>
      <li class="leg-lipides"><strong>${objectifs.lipides} g</strong> lipides</li>
    </ul>`;
}

/** Mini-courbe des pesées des 4 dernières semaines (polyligne dans une boîte 100 × 26). */
function miniCourbe(pesees) {
  const debut = Date.now() - 28 * 86_400_000;
  const pts = pesees.filter((p) => new Date(p.date).getTime() >= debut);
  if (pts.length < 2) return '';
  const kg = pts.map((p) => p.poidsKg);
  const min = Math.min(...kg);
  const ecart = Math.max(0.5, Math.max(...kg) - min);
  const coords = pts
    .map((p, i) => `${((i / (pts.length - 1)) * 100).toFixed(1)},${(23 - ((p.poidsKg - min) / ecart) * 20).toFixed(1)}`)
    .join(' ');
  return `<svg class="mini-courbe" viewBox="0 0 100 26" preserveAspectRatio="none" aria-hidden="true"><polyline points="${coords}" /></svg>`;
}

/** Une case de la grille ; une valeur absente s'affiche « À remplir ». */
function caseProfil(champ, libelle, valeur, unite = '', { extra = '', classe = '' } = {}) {
  const vide = valeur === undefined || valeur === null || valeur === '';
  return `<button type="button" class="case-profil ${classe} ${vide ? 'a-remplir' : ''}" data-champ="${champ}">
    <span class="libelle">${libelle}</span>
    <strong>${vide ? 'À remplir' : `${valeur}${unite ? ` <small>${unite}</small>` : ''}`}</strong>
    ${extra}
  </button>`;
}

export async function afficherProfil(conteneur) {
  const [profil, params, pesees] = await Promise.all([chargerProfil(), chargerParametres(), listerPesees()]);
  const objectifs = calculerObjectifs(profil, params);
  const aujourdhui = dateLocale();
  const peseAujourdhui = pesees.at(-1)?.date === aujourdhui;
  const tendance = tendancePoids(pesees, aujourdhui);
  const signe = tendance > 0 ? '+' : tendance < 0 ? '−' : '';
  const texteTendance = tendance === null ? 'Voir le détail' : `${signe}${formaterNombre(Math.abs(Math.round(tendance * 10) / 10))} kg / sem.`;
  const optionnel = (v) => (v === undefined ? undefined : formaterNombre(v));

  const vue = html(`<section class="profil">
    <h1>Mon profil</h1>
    <div class="carte carte-anneau">
      ${objectifs ? anneau(objectifs) : '<p class="vide">Remplis les cases ci-dessous pour calculer tes objectifs.</p>'}
    </div>

    <div class="choix" id="objectif">
      ${OBJECTIFS.map(([v, l]) => `<button type="button" data-valeur="${v}" class="${v === profil.objectif ? 'actif' : ''}">${l}</button>`).join('')}
    </div>

    <div class="cases-profil">
      ${caseProfil('poids', 'Poids', optionnel(profil.poidsKg), 'kg', {
        classe: 'principale',
        extra: `<span class="detail-case">${peseAujourdhui ? 'Pesé aujourd’hui' : 'Peser aujourd’hui'}</span>`,
      })}
      <button type="button" class="case-profil" data-champ="evolution">
        <span class="libelle">Évolution</span>${miniCourbe(pesees)}<span class="detail-case">${texteTendance}</span>
      </button>
      ${caseProfil('age', 'Âge', profil.age, 'ans')}
      ${caseProfil('tailleCm', 'Taille', profil.tailleCm, 'cm')}
      ${caseProfil('niveauActivite', 'Activité', nomDe(NIVEAUX, profil.niveauActivite))}
      ${caseProfil('sexe', 'Sexe', nomDe(SEXES, profil.sexe))}
      ${caseProfil('repasParJour', 'Repas par jour', profil.repasParJour)}
      ${caseProfil('budgetSemaine', 'Budget', optionnel(profil.budgetSemaine), '€ / sem.')}
    </div>
    ${objectifs ? `<p class="note petit centre">Métabolisme de base ${nombre(objectifs.mb)} kcal · dépense ${nombre(objectifs.dj)} kcal</p>` : ''}
  </section>`);
  conteneur.append(vue);

  const redessiner = async () => {
    const y = window.scrollY;
    conteneur.innerHTML = '';
    await afficherProfil(conteneur);
    window.scrollTo(0, y);
  };
  const sauver = async () => {
    await enregistrerProfil(profil);
    await redessiner();
  };

  // Objectif : un toucher suffit, l'anneau se recalcule.
  vue.querySelector('#objectif').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-valeur]');
    if (!b) return;
    profil.objectif = b.dataset.valeur;
    sauver();
  });

  vue.querySelector('.cases-profil').addEventListener('click', (e) => {
    const champ = e.target.closest('[data-champ]')?.dataset.champ;
    if (!champ) return;
    if (champ === 'evolution') ouvrirEvolution();
    else if (champ === 'poids') feuillePesee();
    else if (champ === 'niveauActivite') feuilleChoix('Activité', 'niveauActivite', NIVEAUX);
    else if (champ === 'sexe') feuilleChoix('Sexe', 'sexe', SEXES);
    else feuilleNombre(champ);
  });

  function ouvrirEvolution() {
    conteneur.innerHTML = '';
    window.scrollTo(0, 0);
    afficherEvolution(conteneur, () => {
      conteneur.innerHTML = '';
      window.scrollTo(0, 0);
      afficherProfil(conteneur);
    });
  }

  // Pesée du jour : gros boutons − / + (100 g) et champ modifiable au clavier.
  // Enregistrer la pesée met aussi à jour le poids du profil (voir enregistrerPesee dans db.js).
  function feuillePesee() {
    const depart = profil.poidsKg ?? 70;
    const { element } = ouvrirFeuille({
      titre: 'Pesée du jour',
      focus: false, // − / + d'abord ; toucher le chiffre ouvre le clavier si besoin
      contenu: `<div class="reglage-poids">
          <button type="button" class="pas" data-pas="-0.1" aria-label="Moins 100 g">−</button>
          <label><input id="kg" type="text" inputmode="decimal" value="${formaterNombre(depart)}" aria-label="Poids en kg" /><span>kg</span></label>
          <button type="button" class="pas" data-pas="0.1" aria-label="Plus 100 g">+</button>
        </div>`,
      valider: async () => {
        const kg = lireNombre(element.querySelector('#kg').value);
        if (!(kg >= 20 && kg <= 400)) return 'Entre un poids entre 20 et 400 kg.';
        await enregistrerPesee(aujourdhui, kg);
        redessiner();
      },
    });
    element.querySelectorAll('.pas').forEach((b) =>
      b.addEventListener('click', () => {
        const champ = element.querySelector('#kg');
        const kg = lireNombre(champ.value) ?? depart;
        champ.value = formaterNombre(ajusterPoids(kg, Number(b.dataset.pas)));
      }),
    );
  }

  // Liste de choix (activité, sexe) : le toucher applique et ferme, pas besoin d'Enregistrer.
  function feuilleChoix(titre, cle, options) {
    const { element, fermer } = ouvrirFeuille({
      titre,
      contenu: `<div class="options-feuille">
        ${options.map(([v, l, detail]) => `<button type="button" data-valeur="${v}" class="${v === profil[cle] ? 'actif' : ''}">
          <strong>${l}</strong>${detail ? `<small>${detail}</small>` : ''}</button>`).join('')}
      </div>`,
    });
    element.querySelector('.options-feuille').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-valeur]');
      if (!b) return;
      profil[cle] = b.dataset.valeur;
      fermer();
      sauver();
    });
  }

  // Nombre (âge, taille, repas, budget). Un champ vidé efface la valeur (ex. pas de budget).
  function feuilleNombre(cle) {
    const [libelle, unite, min, max] = NUMERIQUES[cle];
    const { element } = ouvrirFeuille({
      titre: libelle,
      contenu: `<label class="champ-feuille"><input id="valeur" type="text" inputmode="decimal"
        value="${formaterNombre(profil[cle])}" aria-label="${libelle}" />${unite ? `<span>${unite}</span>` : ''}</label>`,
      valider: async () => {
        const texte = element.querySelector('#valeur').value.trim();
        const n = lireNombre(texte);
        if (texte && !(n >= min && n <= max)) return `Entre une valeur entre ${min} et ${max}.`;
        profil[cle] = texte ? n : undefined;
        await sauver();
      },
    });
  }
}
