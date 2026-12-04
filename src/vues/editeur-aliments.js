// Éditeur de lignes « ingrédient + grammes », partagé par « Composer un repas » et les recettes :
// la liste des lignes (grammes modifiables, bouton ✕) et la recherche pour en ajouter.
import { filtrerIngredients, macrosPourQuantite } from '../calculs/ingredients.js';
import { alimentDepuisIngredient } from '../calculs/journal.js';
import { lireNombre, formaterNombre, echapper, html } from './outils.js';
import { icone } from './icones.js';

const GRAMMES_PAR_DEFAUT = 100;
const NB_RESULTATS = 8; // résultats de recherche affichés au maximum

/**
 * ingredients : ma base (pour la recherche).
 * aliments : tableau de lignes { ingredientId, nom, grammes, valeurs } MODIFIÉ SUR PLACE.
 * surChangement : appelée à chaque modification (pour recalculer les totaux).
 * Renvoie { element, redessiner } : element à insérer dans la page, redessiner() après
 * une modification faite de l'extérieur (ex. ajout des ingrédients d'une recette).
 */
export function creerEditeurAliments({ ingredients, aliments, surChangement = () => {} }) {
  const element = html(`<div class="editeur-aliments">
    <ul class="lignes-repas"></ul>
    <label class="champ-recherche">${icone('recherche')}<input type="search" class="recherche" placeholder="Ajouter un ingrédient" aria-label="Ajouter un ingrédient" /></label>
    <ul class="liste resultats"></ul>
  </div>`);
  const ulLignes = element.querySelector('.lignes-repas');
  const champRecherche = element.querySelector('.recherche');
  const ulResultats = element.querySelector('.resultats');

  // kcal de chaque ligne, mises à jour sans redessiner les champs (le clavier reste ouvert)
  function majKcal() {
    ulLignes.querySelectorAll('li').forEach((li, i) => {
      const a = aliments[i];
      li.querySelector('.kcal-ligne').textContent =
        `${Math.round(macrosPourQuantite(a.valeurs, a.grammes ?? 0).kcal)} kcal`;
    });
  }

  function dessinerLignes() {
    ulLignes.innerHTML = aliments
      .map(
        (a, i) => `<li data-index="${i}">
          <span class="nom">${echapper(a.nom)}</span>
          <input type="text" inputmode="decimal" class="grammes" value="${formaterNombre(a.grammes)}" aria-label="Grammes" />
          <span class="unite">g</span>
          <span class="kcal-ligne"></span>
          <button type="button" class="retirer" aria-label="Retirer">${icone('fermer')}</button>
        </li>`,
      )
      .join('');
    majKcal();
  }

  ulLignes.addEventListener('input', (e) => {
    if (!e.target.classList.contains('grammes')) return;
    const i = Number(e.target.closest('li').dataset.index);
    aliments[i].grammes = lireNombre(e.target.value);
    majKcal();
    surChangement();
  });
  ulLignes.addEventListener('click', (e) => {
    if (!e.target.closest('.retirer')) return;
    aliments.splice(Number(e.target.closest('li').dataset.index), 1);
    dessinerLignes();
    surChangement();
  });

  function dessinerResultats() {
    const texte = champRecherche.value.trim();
    if (!texte) {
      ulResultats.innerHTML = ingredients.length
        ? ''
        : '<li class="vide">Ta base est vide : ajoute d\'abord des ingrédients dans l\'onglet Ingrédients.</li>';
      return;
    }
    const trouves = filtrerIngredients(ingredients, { recherche: texte }).slice(0, NB_RESULTATS);
    ulResultats.innerHTML = trouves.length
      ? trouves
          .map((ing) => `<li data-id="${ing.id}">
            <div class="infos"><strong>${echapper(ing.nom)}</strong>
            <span>${formaterNombre(ing.kcal)} kcal / 100 g</span></div>
            <span class="plus">${icone('plus')}</span></li>`)
          .join('')
      : '<li class="vide">Aucun ingrédient trouvé.</li>';
  }
  champRecherche.addEventListener('input', dessinerResultats);

  ulResultats.addEventListener('click', (e) => {
    const li = e.target.closest('li[data-id]');
    if (!li) return;
    const ing = ingredients.find((x) => x.id === Number(li.dataset.id));
    aliments.push(alimentDepuisIngredient(ing, GRAMMES_PAR_DEFAUT));
    champRecherche.value = '';
    dessinerResultats();
    dessinerLignes();
    surChangement();
    // Sélectionne les grammes de la nouvelle ligne : on tape directement la quantité.
    const champ = ulLignes.querySelector('li:last-child .grammes');
    champ.focus();
    champ.select();
  });

  dessinerLignes();
  dessinerResultats();
  return { element, redessiner: dessinerLignes };
}
