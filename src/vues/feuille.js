// « Feuille » qui monte du bas de l'écran, comme sur iOS, pour modifier une seule valeur.
// Un voile sombre couvre l'écran derrière ; toucher le voile ou « Annuler » referme sans rien changer.
import { html } from './outils.js';

/**
 * Ouvre une feuille.
 * - titre : texte en haut ;
 * - contenu : HTML du milieu (champ, boutons de choix…) ;
 * - valider (facultatif) : fonction appelée par « Enregistrer » avec la feuille ; elle renvoie
 *   un message d'erreur (texte) pour garder la feuille ouverte, ou rien pour la fermer.
 *   Sans valider, il n'y a pas de bouton Enregistrer (choix qui s'applique au toucher).
 * Renvoie { element, fermer } pour brancher ses propres écouteurs sur le contenu.
 */
export function ouvrirFeuille({ titre, contenu, valider }) {
  const voile = html(`<div class="voile">
    <div class="feuille" role="dialog" aria-modal="true" aria-label="${titre}">
      <div class="poignee"></div>
      <h3>${titre}</h3>
      <div class="contenu-feuille">${contenu}</div>
      <p class="erreur-feuille" hidden></p>
      ${valider ? '<button type="button" class="bouton principal" data-action="valider">Enregistrer</button>' : ''}
      <button type="button" class="annuler-feuille" data-action="annuler">Annuler</button>
    </div>
  </div>`);
  document.body.append(voile);
  document.body.classList.add('feuille-ouverte'); // bloque le défilement de la page derrière
  // Laisse le navigateur dessiner la position de départ, puis lance l'animation de montée.
  requestAnimationFrame(() => requestAnimationFrame(() => voile.classList.add('ouvert')));

  const fermer = () => {
    voile.classList.remove('ouvert');
    document.body.classList.remove('feuille-ouverte');
    setTimeout(() => voile.remove(), 250);
  };

  voile.addEventListener('click', async (e) => {
    if (e.target === voile || e.target.closest('[data-action="annuler"]')) return fermer();
    if (e.target.closest('[data-action="valider"]')) {
      const erreur = await valider(voile.querySelector('.feuille'));
      if (erreur) {
        const p = voile.querySelector('.erreur-feuille');
        p.textContent = erreur;
        p.hidden = false;
        return;
      }
      fermer();
    }
  });

  // Met le curseur dans le champ, s'il y en a un (le clavier de l'iPhone s'ouvre).
  voile.querySelector('input')?.focus({ preventScroll: true });
  return { element: voile.querySelector('.feuille'), fermer };
}
