// Apparence de l'appli : 'auto' (suit le réglage de l'iPhone), 'clair' ou 'sombre'.
// Le choix est gardé dans le stockage du navigateur (localStorage) du téléphone, et pas dans
// la base : il doit être lu tout de suite au démarrage, avant le premier affichage
// (un petit script dans index.html fait la même chose, pour éviter un flash blanc).
const CLE = 'theme';
export const THEMES = [
  ['auto', 'Automatique'],
  ['clair', 'Clair'],
  ['sombre', 'Sombre'],
];

export function themeChoisi() {
  try {
    return localStorage.getItem(CLE) || 'auto';
  } catch {
    return 'auto'; // stockage indisponible (navigation privée) : on suit l'iPhone
  }
}

/** Enregistre et applique le thème : l'attribut data-theme sur <html> choisit les couleurs (style.css). */
export function choisirTheme(theme) {
  try {
    localStorage.setItem(CLE, theme);
  } catch {
    /* tant pis : le choix vaudra pour cette session seulement */
  }
  appliquerTheme(theme);
}

export function appliquerTheme(theme) {
  const racine = document.documentElement;
  if (theme === 'auto') delete racine.dataset.theme;
  else racine.dataset.theme = theme;
  // Couleur de la barre d'état en haut de l'écran, accordée au fond.
  const sombre = theme === 'sombre' || (theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => {
    m.setAttribute('content', sombre ? '#000000' : '#f6f6f4');
    m.removeAttribute('media');
  });
}
