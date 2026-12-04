// Conversion d'un besoin en grammes en paquets entiers, pour la liste de courses.
// La taille d'un paquet (grammesParPaquet) est facultative : sans elle, on reste en grammes.

// Tolérance : s'il ne manque que 5 % ou moins, on n'achète pas un paquet de plus.
// Exemple : 505 g nécessaires, paquets de 500 g → 1 paquet (il manque 5 g, soit 1 %).
export const TOLERANCE_PAQUET = 0.05;

/**
 * Paquets à acheter pour un besoin donné : { paquets, grammesAchetes, reste }
 * (reste = ce qui restera après la semaine), ou null si la taille du paquet est inconnue.
 *
 * Calcul : un nombre k de paquets suffit si besoin ≤ k × taille × (1 + tolérance),
 * donc k = besoin ÷ (taille × 1,05), arrondi à l'entier supérieur (au moins 1).
 */
export function paquetsNecessaires(grammes, taillePaquet) {
  if (!(taillePaquet > 0) || !(grammes > 0)) return null;
  // Le « − 1e-9 » évite qu'une erreur d'arrondi (2,0000000001) fasse ajouter un paquet.
  const paquets = Math.max(1, Math.ceil(grammes / (taillePaquet * (1 + TOLERANCE_PAQUET)) - 1e-9));
  const grammesAchetes = paquets * taillePaquet;
  return { paquets, grammesAchetes, reste: Math.max(0, grammesAchetes - grammes) };
}

/** « 1 paquet », « 3 paquets » */
export const textePaquets = (n) => `${n} paquet${n > 1 ? 's' : ''}`;
