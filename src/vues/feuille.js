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
 * - focus : mettre tout de suite le curseur dans le champ (ouvre le clavier). Faux pour la
 *   pesée, qui se règle d'abord avec les boutons − / +.
 * - fermerTexte : texte du bouton du bas (« Annuler » par défaut, « Fermer » pour une feuille sans saisie).
 * Renvoie { element, fermer } pour brancher ses propres écouteurs sur le contenu.
 */
export function ouvrirFeuille({ titre, contenu, valider, focus = true, fermerTexte = 'Annuler' }) {
  const voile = html(`<div class="voile">
    <div class="feuille" role="dialog" aria-modal="true" aria-label="${titre}">
      <div class="poignee"></div>
      <h3>${titre}</h3>
      <div class="contenu-feuille">${contenu}</div>
      <p class="erreur-feuille" hidden></p>
      ${valider ? '<button type="button" class="bouton principal" data-action="valider">Enregistrer</button>' : ''}
      <button type="button" class="annuler-feuille" data-action="annuler">${fermerTexte}</button>
    </div>
  </div>`);
  document.body.append(voile);
  document.body.classList.add('feuille-ouverte'); // bloque le défilement de la page derrière
  // Laisse le navigateur dessiner la position de départ, puis lance l'animation de montée.
  requestAnimationFrame(() => requestAnimationFrame(() => voile.classList.add('ouvert')));

  // Clavier de l'iPhone : il s'affiche PAR-DESSUS la page sans la réduire, et cacherait la
  // feuille collée en bas. visualViewport donne la partie vraiment visible de l'écran
  // (au-dessus du clavier) : on cale le voile dessus, la feuille remonte avec lui.
  const vv = window.visualViewport;
  const suivreClavier = () => {
    voile.style.top = `${vv.offsetTop}px`;
    voile.style.height = `${vv.height}px`;
    // Clavier ouvert : la marge de la barre d'accueil de l'iPhone est inutile.
    voile.classList.toggle('clavier', window.innerHeight - vv.height > 100);
  };
  if (vv) {
    vv.addEventListener('resize', suivreClavier);
    vv.addEventListener('scroll', suivreClavier);
    suivreClavier();
  }

  const fermer = () => {
    if (vv) {
      vv.removeEventListener('resize', suivreClavier);
      vv.removeEventListener('scroll', suivreClavier);
    }
    document.activeElement?.blur(); // referme le clavier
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
  if (focus) voile.querySelector('input')?.focus({ preventScroll: true });
  return { element: voile.querySelector('.feuille'), fermer };
}
