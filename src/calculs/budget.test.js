import { describe, it, expect } from 'vitest';
import { coutLignes, coutPlat, coutSemaine, formaterEuros, coefficientPrix } from './budget.js';
import { indexerIngredients } from './recettes.js';
import { creneauxDeLaSemaine } from './planning.js';

const index = indexerIngredients([
  { id: 1, nom: 'Poulet', prixKg: 10 },
  { id: 2, nom: 'Riz', prixKg: 2 },
  { id: 3, nom: 'Épices' }, // sans prix
]);

describe('coût', () => {
  it('grammes ÷ 1000 × prix au kg', () => {
    // 300 g de poulet à 10 €/kg + 400 g de riz à 2 €/kg = 3 + 0,8
    expect(coutLignes([{ ingredientId: 1, grammes: 300 }, { ingredientId: 2, grammes: 400 }], index).cout).toBeCloseTo(3.8);
  });
  it('ingrédients sans prix signalés, ingrédients supprimés ignorés', () => {
    const r = coutPlat({ ingredients: [{ ingredientId: 3, grammes: 5 }, { ingredientId: 99, grammes: 100 }, { ingredientId: 2, grammes: 500 }] }, index);
    expect(r.cout).toBeCloseTo(1);
    expect(r.sansPrix).toEqual([3]);
  });
  it('coût de la semaine : seulement les créneaux remplis', () => {
    const creneaux = creneauxDeLaSemaine('2026-12-07');
    const plats = {
      0: { ingredients: [{ ingredientId: 1, grammes: 300 }, { ingredientId: 3, grammes: 5 }] },
      1: { ingredients: [{ ingredientId: 2, grammes: 500 }, { ingredientId: 3, grammes: 5 }] },
      2: { ingredients: [] },
      6: { ingredients: [{ ingredientId: 1, grammes: 1000 }] }, // dimanche : pas un jour de cuisine
    };
    const r = coutSemaine(plats, creneaux, index);
    expect(r.cout).toBeCloseTo(4);
    expect(r.sansPrix).toEqual([3]);
  });
  it('affichage en euros', () => {
    expect(formaterEuros(4.2).replace(/\s/g, ' ')).toBe('4,20 €');
  });
});

describe('coefficient bon marché', () => {
  const proteines = [{ prixKg: 6 }, { prixKg: 10 }, { prixKg: 14 }, {}]; // moyenne 10 €/kg
  it('moins cher que la moyenne → plus de chances, plus cher → moins', () => {
    expect(coefficientPrix({ prixKg: 6 }, proteines)).toBeCloseTo(10 / 6);
    expect(coefficientPrix({ prixKg: 14 }, proteines)).toBeCloseTo(10 / 14);
  });
  it('borné entre 0,5 et 2 ; sans prix ou sans comparaison → 1', () => {
    expect(coefficientPrix({ prixKg: 1 }, proteines)).toBe(2);
    expect(coefficientPrix({ prixKg: 40 }, proteines)).toBe(0.5);
    expect(coefficientPrix({}, proteines)).toBe(1);
    expect(coefficientPrix({ prixKg: 5 }, [{ prixKg: 5 }])).toBe(1);
  });
});
