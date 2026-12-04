import { describe, it, expect } from 'vitest';
import { listeDeCourses, coutRestant, formaterQuantite } from './courses.js';
import { indexerIngredients } from './recettes.js';
import { creneauxDeLaSemaine } from './planning.js';

const index = indexerIngredients([
  { id: 1, nom: 'Poulet', categorie: 'proteine', prixKg: 10 },
  { id: 2, nom: 'Riz', categorie: 'feculent', prixKg: 2 },
  { id: 3, nom: 'Courgette', categorie: 'legume' }, // sans prix
  { id: 4, nom: 'Brocoli', categorie: 'legume', prixKg: 4 },
  { id: 5, nom: 'Huile', categorie: 'sauce', prixKg: 8 },
]);
const creneaux = creneauxDeLaSemaine('2026-12-07'); // lundi → jeudi

describe('liste de courses', () => {
  const plats = {
    0: { ingredients: [{ ingredientId: 1, grammes: 300 }, { ingredientId: 2, grammes: 200 }, { ingredientId: 3, grammes: 300 }] },
    1: { ingredients: [{ ingredientId: 1, grammes: 250 }, { ingredientId: 4, grammes: 300 }, { ingredientId: 99, grammes: 50 }] },
    2: { ingredients: [] },
    6: { ingredients: [{ ingredientId: 5, grammes: 1000 }] }, // dimanche : pas un jour de cuisine
  };
  const liste = listeDeCourses(plats, creneaux, index);

  it('additionne un ingrédient présent dans plusieurs plats', () => {
    const poulet = liste.rayons[1].lignes[0];
    expect(poulet).toMatchObject({ ingredientId: 1, grammes: 550 });
    expect(poulet.cout).toBeCloseTo(5.5);
  });
  it('rangée par rayon du magasin, vides retirés, lignes triées par nom', () => {
    expect(liste.rayons.map((r) => r.rayon)).toEqual(['fruits_legumes', 'boucherie', 'epicerie_salee']);
    expect(liste.rayons[0].lignes.map((l) => l.nom)).toEqual(['Brocoli', 'Courgette']);
  });
  it('suit l’ordre des rayons choisi, et le rayon choisi à la main', () => {
    const idx = indexerIngredients([...index.values()].map((i) => (i.id === 1 ? { ...i, rayon: 'surgeles' } : i)));
    const l = listeDeCourses(plats, creneaux, idx, ['epicerie_salee', 'surgeles']);
    expect(l.rayons.map((r) => r.rayon)).toEqual(['epicerie_salee', 'surgeles', 'fruits_legumes']);
  });
  it('ignore les ingrédients supprimés et les jours hors cuisine', () => {
    const ids = liste.rayons.flatMap((r) => r.lignes.map((l) => l.ingredientId));
    expect(ids).not.toContain(99);
    expect(ids).not.toContain(5);
  });
  it('coût total et ingrédients sans prix', () => {
    // 5,5 (poulet) + 0,4 (riz) + 1,2 (brocoli)
    expect(liste.cout).toBeCloseTo(7.1);
    expect(liste.sansPrix).toEqual([3]);
    expect(liste.rayons[0].lignes[1].cout).toBeNull();
  });
  it('reste à acheter = coût des lignes non cochées', () => {
    expect(coutRestant(liste, new Set([1]))).toBeCloseTo(1.6);
    expect(coutRestant(liste, new Set())).toBeCloseTo(7.1);
  });
  it('plan vide → liste vide', () => {
    expect(listeDeCourses({}, creneaux, index)).toEqual({ rayons: [], cout: 0, coutAchats: 0, sansPrix: [] });
  });
});

describe('affichage des quantités', () => {
  it('grammes puis kilos', () => {
    expect(formaterQuantite(350)).toBe('350 g');
    expect(formaterQuantite(1240)).toBe('1,2 kg');
    expect(formaterQuantite(2000)).toBe('2 kg');
  });
});
