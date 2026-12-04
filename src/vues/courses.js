// Écran « Liste de courses » d'une semaine (ouvert depuis l'onglet Semaine).
import { chargerPlan, chargerParametres, listerIngredients, chargerCoches, enregistrerCoches } from '../db.js';
import { creneauxDeLaSemaine } from '../calculs/planning.js';
import { indexerIngredients } from '../calculs/recettes.js';
import { listeDeCourses, coutRestant, formaterQuantite } from '../calculs/courses.js';
import { textePaquets } from '../calculs/paquets.js';
import { formaterEuros } from '../calculs/budget.js';
import { versDate } from '../calculs/journal.js';
import { echapper, html } from './outils.js';
import { icone } from './icones.js';

const formatSemaine = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' });

export async function afficherCourses(conteneur, semaine, retour) {
  const [plan, params, ingredients, coches] = await Promise.all([
    chargerPlan(semaine),
    chargerParametres(),
    listerIngredients(),
    chargerCoches(semaine),
  ]);
  const creneaux = creneauxDeLaSemaine(semaine, params.joursCuisine);
  const liste = listeDeCourses(plan.plats, creneaux, indexerIngredients(ingredients), params.ordreRayons);
  const nbLignes = liste.rayons.reduce((n, r) => n + r.lignes.length, 0);
  const nbCoches = liste.rayons.reduce((n, r) => n + r.lignes.filter((l) => coches.has(l.ingredientId)).length, 0);

  // Une ligne = une grosse case à cocher (tout le bandeau est cliquable).
  // Avec une taille de paquet : « 2 paquets » à droite, et sous le nom
  // « de 500 g · besoin 820 g · 180 g en plus ». Le prix affiché est celui payé en caisse.
  const ligne = (l) => {
    const coche = coches.has(l.ingredientId);
    const p = l.paquet;
    const quantite = p ? textePaquets(p.paquets) : formaterQuantite(l.grammes);
    const detail = p
      ? `de ${formaterQuantite(p.taille)} · besoin ${formaterQuantite(l.grammes)}${p.reste >= 1 ? ` · ${formaterQuantite(p.reste)} en plus` : ''}`
      : '';
    return `<li><label class="article ${coche ? 'coche' : ''}">
      <input type="checkbox" data-id="${l.ingredientId}" ${coche ? 'checked' : ''} />
      <span class="nom-article">${echapper(l.nom)}${detail ? `<small class="detail-article">${detail}</small>` : ''}</span>
      <span class="qte-article">${quantite}${l.coutAchat !== null ? ` · ${formaterEuros(l.coutAchat)}` : ''}</span>
    </label></li>`;
  };
  // Restes = ce qui est payé mais pas mangé cette semaine (paquets entamés).
  const restes = liste.coutAchats - liste.cout;

  const n = liste.sansPrix.length;
  const vue = html(`<section>
    <button type="button" class="retour">${icone('gauche')}Retour</button>
    <h1>Courses · semaine du ${formatSemaine.format(versDate(semaine))}</h1>
    ${plan.aValider ? '<p class="info">La semaine a été modifiée sans être revalidée : la liste suit quand même les plats actuels.</p>' : ''}
    ${nbLignes === 0
      ? '<p class="vide">Aucun plat prévu cette semaine : choisis ou génère tes plats dans l’onglet Semaine.</p>'
      : `<div class="carte cout">
          <strong>Coût des achats : ${formaterEuros(liste.coutAchats)}</strong><br>
          ${restes >= 0.01 ? `<small>dont ≈ ${formaterEuros(restes)} de restes pour plus tard (paquets entamés)</small><br>` : ''}
          Reste à acheter : ${formaterEuros(coutRestant(liste, coches))} · ${nbCoches}/${nbLignes} articles
          ${n ? `<br><small>${n} ingrédient${n > 1 ? 's' : ''} sans prix au kg : coût sous-estimé.</small>` : ''}
        </div>
        <p class="note">Quantités pour les ${creneaux.length} plats de la semaine (2 portions chacun).</p>
        ${liste.rayons.map((r) => {
          // Les articles cochés descendent en bas de leur rayon.
          const lignes = [...r.lignes].sort((a, b) => coches.has(a.ingredientId) - coches.has(b.ingredientId));
          return `<h2>${r.titre}</h2><ul class="courses">${lignes.map(ligne).join('')}</ul>`;
        }).join('')}
        ${nbCoches ? '<button type="button" class="bouton" id="decocher">Tout décocher</button>' : ''}`}
  </section>`);
  conteneur.append(vue);

  const redessiner = () => {
    const y = window.scrollY; // garder la position : on coche en descendant la liste
    conteneur.innerHTML = '';
    afficherCourses(conteneur, semaine, retour).then(() => window.scrollTo(0, y));
  };

  vue.querySelectorAll('input[type="checkbox"]').forEach((caseACocher) =>
    caseACocher.addEventListener('change', async () => {
      const id = Number(caseACocher.dataset.id);
      if (caseACocher.checked) coches.add(id);
      else coches.delete(id);
      await enregistrerCoches(semaine, coches);
      redessiner();
    }),
  );
  vue.querySelector('#decocher')?.addEventListener('click', async () => {
    if (!confirm('Décocher tous les articles ?')) return;
    await enregistrerCoches(semaine, new Set());
    redessiner();
  });
  vue.querySelector('.retour').addEventListener('click', retour);
}
