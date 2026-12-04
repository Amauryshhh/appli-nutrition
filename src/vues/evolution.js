// Écran « Mon évolution » (ouvert depuis le Profil) : poids, kcal et protéines par semaine.
import { listerPesees, repasEntre, chargerObjectifs } from '../db.js';
import { lundiDeLaSemaine } from '../calculs/planning.js';
import { dateLocale } from '../calculs/journal.js';
import {
  lundisDeLaPeriode,
  moyennesParSemaine,
  peseesDeLaPeriode,
  tendancePoids,
  texteTendance,
} from '../calculs/historique.js';
import { graphiquePoids, graphiqueBarres } from './graphiques.js';
import { formaterNombre, html } from './outils.js';
import { icone } from './icones.js';

const PERIODES = [4, 12, 26]; // en semaines
let periode = 12; // gardée entre deux ouvertures

/** Moyenne des moyennes hebdomadaires, pondérée par le nombre de jours saisis. */
function moyennePeriode(semaines, cle) {
  const jours = semaines.reduce((n, s) => n + s.jours, 0);
  if (!jours) return null;
  return semaines.reduce((t, s) => t + (s[cle] ?? 0) * s.jours, 0) / jours;
}

export async function afficherEvolution(conteneur, retour) {
  const aujourdhui = dateLocale();
  const lundis = lundisDeLaPeriode(lundiDeLaSemaine(aujourdhui), periode);
  const debut = lundis[0];
  const [pesees, journal, objectifs] = await Promise.all([listerPesees(), repasEntre(debut, aujourdhui), chargerObjectifs()]);

  const points = peseesDeLaPeriode(pesees, debut, aujourdhui);
  const semaines = moyennesParSemaine(journal, lundis);
  const joursSaisis = semaines.reduce((n, s) => n + s.jours, 0);
  // Jours écoulés de la période (la semaine en cours n'est pas finie).
  const joursPossibles = (periode - 1) * 7 + ((new Date().getDay() + 6) % 7) + 1;

  // Un bloc « barres » (kcal ou protéines), avec sa moyenne sur la période.
  const blocBarres = (cle, titre, unite, objectif) => {
    const moyenne = moyennePeriode(semaines, cle);
    return `<div class="carte bloc-graphique">
      <h2>${titre}</h2>
      ${joursSaisis
        ? `${graphiqueBarres(semaines.map((s) => ({ semaine: s.semaine, valeur: s[cle] })), objectif, titre)}
           <p class="note">Moyenne : <strong>${formaterNombre(Math.round(moyenne))} ${unite}/jour</strong>
           ${objectif ? ` · objectif ${formaterNombre(Math.round(objectif))} ${unite}` : ''}</p>`
        : '<p class="vide">Aucun repas validé sur cette période.</p>'}
    </div>`;
  };

  const vue = html(`<section>
    <button type="button" class="retour">${icone('gauche')}Retour</button>
    <h1>Mon évolution</h1>
    <div class="choix periodes">
      ${PERIODES.map((n) => `<button type="button" data-semaines="${n}" class="${n === periode ? 'actif' : ''}">${n} sem.</button>`).join('')}
    </div>

    <div class="carte bloc-graphique">
      <h2>Poids</h2>
      ${points.length
        ? `<p class="tendance">${texteTendance(tendancePoids(pesees, aujourdhui))}</p>
           ${graphiquePoids(points, debut, aujourdhui)}`
        : '<p class="vide">Aucune pesée sur cette période : enregistre-la dans le Profil.</p>'}
    </div>

    ${blocBarres('kcal', 'Calories', 'kcal', objectifs?.kcal)}
    ${blocBarres('proteines', 'Protéines', 'g', objectifs?.proteines)}

    <p class="note">Jours saisis : ${joursSaisis} / ${joursPossibles}. Seuls les repas validés comptent,
      et un jour sans saisie est ignoré (pas compté comme 0). Barre verte : à ±10 % de l'objectif ;
      pointillés : objectif actuel.</p>
  </section>`);
  conteneur.append(vue);

  vue.querySelector('.periodes').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-semaines]');
    if (!b) return;
    periode = Number(b.dataset.semaines);
    conteneur.innerHTML = '';
    afficherEvolution(conteneur, retour);
  });
  vue.querySelector('.retour').addEventListener('click', retour);
}
