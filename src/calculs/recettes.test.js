import { describe, it, expect } from 'vitest';
import {
  indexerIngredients,
  totalRecette,
  parPortion,
  alimentsPourPortions,
  validerRecette,
  trierRecettes,
} from './recettes.js';

const riz = { id: 1, nom: 'Riz cuit', kcal: 130, proteines: 2.5, glucides: 28, lipides: 0.3 };
const poulet = { id: 2, nom: 'Poulet', kcal: 120, proteines: 23, glucides: 0, lipides: 2.5 };
const huile = { id: 3, nom: 'Huile d\'olive', kcal: 900, proteines: 0, glucides: 0, lipides: 100 };
const index = indexerIngredients([riz, poulet, huile]);

// Recette pour 2 portions
const recette = {
  nom: 'Poulet riz',
  typeRepas: 'diner',
  portions: 2,
  ingredients: [
    { ingredientId: 1, grammes: 400 },
    { ingredientId: 2, grammes: 300 },
    { ingredientId: 3, grammes: 15 },
  ],
};

describe('total d\'une recette', () => {
  it('somme des ingrédients pour la recette entière', () => {
    const { total, manquants } = totalRecette(recette, index);
    // kcal : 130×4 + 120×3 + 900×0,15 = 520 + 360 + 135
    expect(total.kcal).toBeCloseTo(1015);
    expect(total.proteines).toBeCloseTo(10 + 69);
    expect(total.lipides).toBeCloseTo(1.2 + 7.5 + 15);
    expect(manquants).toBe(0);
  });
  it('par portion = total ÷ portions', () => {
    const { total } = totalRecette(recette, index);
    expect(parPortion(total, 2).kcal).toBeCloseTo(507.5);
    expect(parPortion(total, 0).kcal).toBeCloseTo(1015); // portions invalides : on ne divise pas
  });
  it('ingrédient supprimé de la base : compté comme manquant, ignoré dans le total', () => {
    const sansHuile = indexerIngredients([riz, poulet]);
    const { total, manquants } = totalRecette(recette, sansHuile);
    expect(manquants).toBe(1);
    expect(total.kcal).toBeCloseTo(880);
  });
});

describe('recette → lignes de repas', () => {
  it('une portion : grammes divisés par le nombre de portions, valeurs copiées', () => {
    const aliments = alimentsPourPortions(recette, index, 1);
    expect(aliments.map((a) => a.grammes)).toEqual([200, 150, 8]); // 7,5 g arrondi à 8
    expect(aliments[1]).toEqual({
      ingredientId: 2,
      nom: 'Poulet',
      grammes: 150,
      valeurs: { kcal: 120, proteines: 23, glucides: 0, lipides: 2.5 },
    });
  });
  it('deux portions = la recette entière', () => {
    expect(alimentsPourPortions(recette, index, 2).map((a) => a.grammes)).toEqual([400, 300, 15]);
  });
  it('petite quantité : au moins 1 g', () => {
    const r = { portions: 4, ingredients: [{ ingredientId: 3, grammes: 1 }] };
    expect(alimentsPourPortions(r, index)[0].grammes).toBe(1);
  });
  it('ingrédient supprimé : ignoré', () => {
    expect(alimentsPourPortions(recette, indexerIngredients([riz]))).toHaveLength(1);
  });
});

describe('validation', () => {
  it('recette correcte', () => {
    expect(validerRecette(recette)).toEqual([]);
  });
  it('erreurs', () => {
    const erreurs = validerRecette({ nom: ' ', typeRepas: '', portions: 1.5, ingredients: [] });
    expect(erreurs).toEqual([
      'Le nom est obligatoire.',
      'Choisis le type de repas.',
      'Le nombre de portions doit être un nombre entier (1 ou plus).',
      'Ajoute au moins un ingrédient.',
    ]);
  });
  it('grammes manquants', () => {
    const r = { ...recette, ingredients: [{ ingredientId: 1, grammes: undefined }] };
    expect(validerRecette(r)).toEqual(['Indique une quantité en grammes pour chaque ingrédient.']);
  });
});

it('tri alphabétique français', () => {
  const noms = trierRecettes([{ nom: 'Omelette' }, { nom: 'Épinards' }, { nom: 'chili' }]).map((r) => r.nom);
  expect(noms).toEqual(['chili', 'Épinards', 'Omelette']);
});
