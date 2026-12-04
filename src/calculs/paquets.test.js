import { describe, it, expect } from 'vitest';
import { paquetsNecessaires, textePaquets } from './paquets.js';
import { listeDeCourses, coutRestant } from './courses.js';
import { indexerIngredients } from './recettes.js';
import { creneauxDeLaSemaine } from './planning.js';
import { tailleDuPaquet, produitVersIngredient } from './openfoodfacts.js';

describe('paquets nécessaires', () => {
  it('arrondi au paquet supérieur', () => {
    expect(paquetsNecessaires(820, 500)).toEqual({ paquets: 2, grammesAchetes: 1000, reste: 180 });
    expect(paquetsNecessaires(300, 500)).toEqual({ paquets: 1, grammesAchetes: 500, reste: 200 });
  });
  it('tolérance de 5 % : pas de paquet en plus pour quelques grammes', () => {
    expect(paquetsNecessaires(505, 500).paquets).toBe(1);
    expect(paquetsNecessaires(525, 500).paquets).toBe(1); // pile 5 %
    expect(paquetsNecessaires(530, 500).paquets).toBe(2);
    expect(paquetsNecessaires(505, 500).reste).toBe(0); // jamais de reste négatif
  });
  it('sans taille de paquet (ou sans besoin) → null', () => {
    expect(paquetsNecessaires(820, undefined)).toBeNull();
    expect(paquetsNecessaires(820, 0)).toBeNull();
    expect(paquetsNecessaires(0, 500)).toBeNull();
  });
  it('texte', () => {
    expect(textePaquets(1)).toBe('1 paquet');
    expect(textePaquets(3)).toBe('3 paquets');
  });
});

describe('liste de courses en paquets', () => {
  const index = indexerIngredients([
    { id: 1, nom: 'Riz', categorie: 'feculent', prixKg: 2, grammesParPaquet: 500 },
    { id: 2, nom: 'Poulet', categorie: 'proteine', prixKg: 10 }, // au poids
    { id: 3, nom: 'Épices', categorie: 'sauce', grammesParPaquet: 50 }, // sans prix
  ]);
  const plats = {
    0: { ingredients: [{ ingredientId: 1, grammes: 400 }, { ingredientId: 2, grammes: 300 }, { ingredientId: 3, grammes: 5 }] },
    1: { ingredients: [{ ingredientId: 1, grammes: 420 }] },
  };
  const liste = listeDeCourses(plats, creneauxDeLaSemaine('2026-12-07'), index);
  const ligne = (id) => liste.rayons.flatMap((r) => r.lignes).find((l) => l.ingredientId === id);

  it('ligne avec paquet : 820 g de riz → 2 paquets de 500 g', () => {
    expect(ligne(1).paquet).toEqual({ taille: 500, paquets: 2, grammesAchetes: 1000, reste: 180 });
    expect(ligne(1).cout).toBeCloseTo(1.64); // consommé
    expect(ligne(1).coutAchat).toBeCloseTo(2); // payé
  });
  it('ligne sans paquet : au poids, achat = consommé', () => {
    expect(ligne(2).paquet).toBeNull();
    expect(ligne(2).coutAchat).toBeCloseTo(3);
  });
  it('coût consommé, coût des achats, reste à acheter', () => {
    expect(liste.cout).toBeCloseTo(4.64);
    expect(liste.coutAchats).toBeCloseTo(5);
    expect(coutRestant(liste, new Set([1]))).toBeCloseTo(3);
    expect(ligne(3).coutAchat).toBeNull();
  });
});

describe('taille du paquet depuis Open Food Facts', () => {
  it('product_quantity en g ou ml', () => {
    expect(tailleDuPaquet({ product_quantity: '500', product_quantity_unit: 'g' })).toBe(500);
    expect(tailleDuPaquet({ product_quantity: 1000, product_quantity_unit: 'ml' })).toBe(1000);
  });
  it('texte quantity', () => {
    expect(tailleDuPaquet({ quantity: '1,5 kg' })).toBe(1500);
    expect(tailleDuPaquet({ quantity: '4 x 125 g' })).toBe(500);
    expect(tailleDuPaquet({ quantity: '33 cl' })).toBe(330);
    expect(tailleDuPaquet({ quantity: '6 œufs' })).toBeUndefined();
    expect(tailleDuPaquet({})).toBeUndefined();
  });
  it('préremplit la fiche scannée', () => {
    const r = produitVersIngredient({ status: 1, product: { product_name: 'Pâtes', quantity: '500 g', nutriments: {} } }, '123');
    expect(r.grammesParPaquet).toBe(500);
  });
});
