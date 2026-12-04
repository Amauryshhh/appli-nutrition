import { chargerParametres, enregistrerParametres, reinitialiserParametres } from '../db.js';
import { lireNombre, formaterNombre, html } from './outils.js';
import { icone } from './icones.js';
import { THEMES, themeChoisi, choisirTheme } from '../theme.js';
import { JOURS } from '../calculs/planning.js';
import { creerBlocSauvegarde } from './sauvegarde.js';
import { deplacerRayon, nomDuRayon } from '../calculs/rayons.js';

// Chaque ligne : [chemin dans l'objet paramètres, libellé]
const LIGNES = [
  { titre: "Facteurs d'activité (× métabolisme de base)" },
  [['facteursActivite', 'sedentaire'], 'Sédentaire'],
  [['facteursActivite', 'leger'], 'Léger'],
  [['facteursActivite', 'modere'], 'Modéré'],
  [['facteursActivite', 'actif'], 'Actif'],
  [['facteursActivite', 'tres_actif'], 'Très actif'],
  { titre: 'Objectif (× dépense journalière)' },
  [['multiplicateursObjectif', 'seche'], 'Sèche'],
  [['multiplicateursObjectif', 'maintien'], 'Maintien'],
  [['multiplicateursObjectif', 'prise_de_masse'], 'Prise de masse'],
  { titre: 'Macros (g par kg de poids)' },
  [['proteinesParKg'], 'Protéines'],
  [['lipidesParKg'], 'Lipides'],
  { titre: 'Menus de la semaine' },
  [['pourcentNonPlanifie'], 'Part des kcal pour petit-déj + collations (%)', 95],
];

const lire = (obj, chemin) => chemin.reduce((o, c) => o[c], obj);
function ecrire(obj, chemin, valeur) {
  const dernier = chemin.at(-1);
  const parent = chemin.slice(0, -1).reduce((o, c) => o[c], obj);
  parent[dernier] = valeur;
}

export async function afficherParametres(conteneur) {
  const params = await chargerParametres();

  const vue = html(`<section>
    <h1>Paramètres</h1>

    <h2>Apparence</h2>
    <div class="choix" id="theme">
      ${THEMES.map(([code, nom]) => `<button type="button" data-theme="${code}" class="${code === themeChoisi() ? 'actif' : ''}">${nom}</button>`).join('')}
    </div>

    <h2>Calcul des objectifs</h2>
    <p class="note">Les glucides prennent les calories qui restent après les protéines et les lipides.</p>
    <form class="formulaire" autocomplete="off">
      ${LIGNES.map((l, i) =>
        l.titre
          ? `<h2>${l.titre}</h2>`
          : `<div class="ligne">
               <label for="p${i}">${l[1]}</label>
               <input id="p${i}" data-index="${i}" type="text" inputmode="decimal"
                      value="${formaterNombre(lire(params, l[0]))}" />
             </div>`,
      ).join('')}
    </form>
    <button type="button" class="bouton secondaire" id="defaut">Revenir aux valeurs par défaut</button>
    <p class="note" id="statut"></p>

    <h2>Jours de cuisine (le soir)</h2>
    <p class="note">Le plat du soir sert aussi le déjeuner du lendemain.</p>
    <div class="choix choix-multi jours" id="jours">
      ${JOURS.map((j, i) => `<button type="button" data-jour="${i}" class="${params.joursCuisine.includes(i) ? 'actif' : ''}">${j.slice(0, 3)}.</button>`).join('')}
    </div>
    <p class="note" id="statut-jours"></p>

    <h2>Ordre des rayons</h2>
    <p class="note">Range-les dans l'ordre de ton magasin : la liste de courses suivra cet ordre.</p>
    <ul class="liste ordre-rayons" id="rayons"></ul>
  </section>`);
  vue.append(creerBlocSauvegarde());
  conteneur.append(vue);

  const statut = vue.querySelector('#statut');

  // Apparence : appliquée tout de suite, gardée sur le téléphone.
  vue.querySelector('#theme').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-theme]');
    if (!b) return;
    choisirTheme(b.dataset.theme);
    vue.querySelectorAll('#theme button').forEach((x) => x.classList.toggle('actif', x === b));
  });

  vue.querySelectorAll('input[data-index]').forEach((input) =>
    input.addEventListener('input', async () => {
      const n = lireNombre(input.value);
      // On n'enregistre que des valeurs positives : un champ vide ne casse pas les calculs.
      const max = LIGNES[input.dataset.index][2]; // limite haute éventuelle (ex. un pourcentage)
      if (n === undefined || n <= 0 || (max && n > max)) {
        statut.textContent = 'Valeur invalide, non enregistrée';
        return;
      }
      ecrire(params, LIGNES[input.dataset.index][0], n);
      await enregistrerParametres(params);
      statut.textContent = 'Enregistré ✓';
    }),
  );

  // Jours de cuisine : chaque bouton s'active / se désactive (au moins un jour).
  vue.querySelector('#jours').addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const jour = Number(b.dataset.jour);
    const jours = params.joursCuisine.includes(jour)
      ? params.joursCuisine.filter((j) => j !== jour)
      : [...params.joursCuisine, jour].sort((a, c) => a - c);
    if (jours.length === 0) {
      vue.querySelector('#statut-jours').textContent = 'Garde au moins un jour de cuisine.';
      return;
    }
    params.joursCuisine = jours;
    b.classList.toggle('actif');
    await enregistrerParametres(params);
    vue.querySelector('#statut-jours').textContent = 'Enregistré ✓';
  });

  // Ordre des rayons : boutons ↑ ↓ ; chaque clic est enregistré tout de suite.
  const ulRayons = vue.querySelector('#rayons');
  const dessinerRayons = () => {
    const n = params.ordreRayons.length;
    ulRayons.innerHTML = params.ordreRayons
      .map((code, i) => `<li><span class="nom-rayon">${nomDuRayon(code)}</span>
        <button type="button" data-code="${code}" data-sens="-1" aria-label="Monter" ${i === 0 ? 'disabled' : ''}>${icone('haut')}</button>
        <button type="button" data-code="${code}" data-sens="1" aria-label="Descendre" ${i === n - 1 ? 'disabled' : ''}>${icone('bas')}</button></li>`)
      .join('');
  };
  dessinerRayons();
  ulRayons.addEventListener('click', async (e) => {
    const b = e.target.closest('button[data-code]');
    if (!b) return;
    params.ordreRayons = deplacerRayon(params.ordreRayons, b.dataset.code, Number(b.dataset.sens));
    await enregistrerParametres(params);
    dessinerRayons();
  });

  vue.querySelector('#defaut').addEventListener('click', async () => {
    if (!confirm('Remettre tous les coefficients par défaut ?')) return;
    await reinitialiserParametres();
    conteneur.innerHTML = '';
    afficherParametres(conteneur);
  });
}
