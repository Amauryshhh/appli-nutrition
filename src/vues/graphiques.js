// Petits graphiques en SVG, dessinés à la main (sans librairie : léger et hors ligne).
// Principe : on choisit une zone de dessin (largeur × hauteur en unités SVG), puis on
// convertit chaque valeur en coordonnées avec une règle de trois :
//   x = gauche + (valeur − min) ÷ (max − min) × largeur utile
// En SVG, l'axe y va vers le BAS : une grande valeur doit avoir un petit y.
import { versDate } from '../calculs/journal.js';

const L = 340; // largeur totale (unités SVG ; le dessin s'étire à la largeur de l'écran)
const H = 170; // hauteur totale
const MARGE = { gauche: 38, droite: 8, haut: 12, bas: 22 };
const largeurUtile = L - MARGE.gauche - MARGE.droite;
const hauteurUtile = H - MARGE.haut - MARGE.bas;

const formatCourt = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' });
const dateCourte = (date) => formatCourt.format(versDate(date));
const nombre = (n, decimales = 0) => n.toLocaleString('fr-FR', { maximumFractionDigits: decimales });

/**
 * Haut d'axe « rond » au-dessus de v, pour des repères lisibles (le milieu tombe juste) :
 * on garde 2 chiffres significatifs, arrondis au nombre pair supérieur.
 * Exemples : 3026 → 3200 (milieu 1600), 165 → 180 (milieu 90).
 */
export function maxRond(v) {
  const unite = 10 ** (Math.floor(Math.log10(v)) - 1);
  return Math.ceil(v / unite / 2) * 2 * unite;
}

/** Valeur → coordonnée y (en haut = max). */
const versY = (v, min, max) => MARGE.haut + (1 - (v - min) / (max - min)) * hauteurUtile;

function cadre(contenu, titreAccessible) {
  return `<svg class="graphique" viewBox="0 0 ${L} ${H}" role="img" aria-label="${titreAccessible}">${contenu}</svg>`;
}

/** Lignes de repère horizontales avec leur valeur à gauche. */
function reperes(min, max, decimales) {
  return [min, (min + max) / 2, max]
    .map((v) => {
      const y = versY(v, min, max);
      return `<line class="repere" x1="${MARGE.gauche}" x2="${L - MARGE.droite}" y1="${y}" y2="${y}" />
        <text class="etiquette" x="${MARGE.gauche - 4}" y="${y + 4}" text-anchor="end">${nombre(v, decimales)}</text>`;
    })
    .join('');
}

/** Dates de début et de fin sous l'axe horizontal. */
function datesAxe(debut, fin) {
  return `<text class="etiquette" x="${MARGE.gauche}" y="${H - 6}">${dateCourte(debut)}</text>
    <text class="etiquette" x="${L - MARGE.droite}" y="${H - 6}" text-anchor="end">${dateCourte(fin)}</text>`;
}

/**
 * Courbe du poids. points : [{ date, poidsKg }] triés ; debut / fin : bornes de l'axe des dates.
 */
export function graphiquePoids(points, debut, fin) {
  const poids = points.map((p) => p.poidsKg);
  // Marge de 1 kg au-dessus et en dessous, pour ne pas coller la courbe aux bords.
  const min = Math.floor(Math.min(...poids) - 1);
  let max = Math.ceil(Math.max(...poids) + 1);
  if ((max - min) % 2) max++; // écart pair : le repère du milieu tombe sur un kilo entier
  const duree = Math.max(1, versDate(fin) - versDate(debut));
  const versX = (date) => MARGE.gauche + ((versDate(date) - versDate(debut)) / duree) * largeurUtile;
  const coords = points.map((p) => [versX(p.date), versY(p.poidsKg, min, max)]);
  return cadre(
    `${reperes(min, max, 0)}${datesAxe(debut, fin)}
     <polyline class="courbe" points="${coords.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ')}" />
     ${coords.map(([x, y]) => `<circle class="point" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3" />`).join('')}`,
    'Évolution du poids',
  );
}

/**
 * Barres par semaine avec la ligne d'objectif en pointillés.
 * semaines : [{ semaine, valeur (ou null) }] ; une barre est verte si elle est à ±10 % de l'objectif.
 */
export function graphiqueBarres(semaines, objectif, titreAccessible) {
  const valeurs = semaines.map((s) => s.valeur).filter((v) => v !== null);
  const max = maxRond(Math.max(objectif ?? 0, ...valeurs, 1) * 1.05);
  const pas = largeurUtile / semaines.length;
  const largeurBarre = Math.max(2, pas * 0.7);
  const barres = semaines
    .map((s, i) => {
      if (s.valeur === null) return ''; // semaine sans saisie : pas de barre
      const y = versY(s.valeur, 0, max);
      const proche = objectif && Math.abs(s.valeur - objectif) <= objectif * 0.1;
      const x = MARGE.gauche + i * pas + (pas - largeurBarre) / 2;
      return `<rect class="barre ${proche ? 'barre-ok' : 'barre-ecart'}" x="${x.toFixed(1)}" y="${y.toFixed(1)}"
        width="${largeurBarre.toFixed(1)}" height="${(MARGE.haut + hauteurUtile - y).toFixed(1)}" rx="2" />`;
    })
    .join('');
  const ligneObjectif = objectif
    ? `<line class="objectif" x1="${MARGE.gauche}" x2="${L - MARGE.droite}" y1="${versY(objectif, 0, max)}" y2="${versY(objectif, 0, max)}" />`
    : '';
  return cadre(
    `${reperes(0, max, 0)}${datesAxe(semaines[0].semaine, semaines.at(-1).semaine)}${barres}${ligneObjectif}`,
    titreAccessible,
  );
}
