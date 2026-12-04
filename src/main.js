import './style.css';
import { registerSW } from 'virtual:pwa-register';
import { afficherProfil } from './vues/profil.js';
import { afficherParametres } from './vues/parametres.js';
import { afficherIngredients } from './vues/ingredients.js';
import { afficherJour } from './vues/jour.js';
import { afficherSemaine } from './vues/semaine.js';
import { quitterVue } from './vues/outils.js';
import { icone } from './vues/icones.js';
import { appliquerTheme, themeChoisi } from './theme.js';

appliquerTheme(themeChoisi());

// Service worker (fourni par vite-plugin-pwa) : mode hors ligne + mises à jour automatiques.
if ('serviceWorker' in navigator) registerSW({ immediate: true });

const vues = {
  jour: afficherJour,
  semaine: afficherSemaine,
  ingredients: afficherIngredients,
  profil: afficherProfil,
  parametres: afficherParametres,
};

const conteneur = document.getElementById('vue');
const boutons = document.querySelectorAll('.onglets button');

function ouvrir(nom) {
  quitterVue(); // libère la caméra si on quitte l'écran de scan
  boutons.forEach((b) => b.classList.toggle('actif', b.dataset.onglet === nom));
  conteneur.innerHTML = '';
  window.scrollTo(0, 0);
  vues[nom](conteneur);
}

// Chaque onglet reçoit son icône au-dessus du libellé (même nom que l'onglet).
boutons.forEach((b) => b.insertAdjacentHTML('afterbegin', icone(b.dataset.onglet)));
boutons.forEach((b) => b.addEventListener('click', () => ouvrir(b.dataset.onglet)));
ouvrir('jour');
