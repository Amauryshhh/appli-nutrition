import { describe, it, expect } from 'vitest';
import {
  lundiDeLaSemaine,
  creneauxDeLaSemaine,
  ingredientsPourPlat,
  alimentsDUnRepas,
  operationsValidation,
} from './planning.js';
import { indexerIngredients } from './recettes.js';

describe('semaine', () => {
  it('lundi de la semaine', () => {
    expect(lundiDeLaSemaine('2026-12-07')).toBe('2026-12-07'); // lundi
    expect(lundiDeLaSemaine('2026-12-10')).toBe('2026-12-07'); // jeudi
    expect(lundiDeLaSemaine('2026-12-13')).toBe('2026-12-07'); // dimanche
    expect(lundiDeLaSemaine('2027-01-01')).toBe('2026-12-28'); // vendredi, changement d'année
  });

  it('4 plats du lundi soir au jeudi soir = 8 repas', () => {
    const c = creneauxDeLaSemaine('2026-12-07');
    expect(c.map((x) => x.date)).toEqual(['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10']);
    expect(c[0].repas).toEqual([
      { date: '2026-12-07', typeRepas: 'diner' },
      { date: '2026-12-08', typeRepas: 'dejeuner' },
    ]);
    // Le plat du jeudi soir sert le déjeuner du vendredi
    expect(c[3].repas[1]).toEqual({ date: '2026-12-11', typeRepas: 'dejeuner' });
  });

  it('jours de cuisine réglables (triés, sans doublon)', () => {
    const c = creneauxDeLaSemaine('2026-12-07', [6, 2, 2]);
    expect(c.map((x) => x.jour)).toEqual([2, 6]);
    // Dimanche soir → déjeuner du lundi suivant
    expect(c[1].repas[1]).toEqual({ date: '2026-12-14', typeRepas: 'dejeuner' });
  });
});

const riz = { id: 1, nom: 'Riz', kcal: 130, proteines: 2.5, glucides: 28, lipides: 0.3 };
const poulet = { id: 2, nom: 'Poulet', kcal: 120, proteines: 23, glucides: 0, lipides: 2.5 };
const index = indexerIngredients([riz, poulet]);

describe('quantités du plat', () => {
  it('recette de 4 portions → plat de 2 portions = moitié des grammes', () => {
    const recette = { portions: 4, ingredients: [{ ingredientId: 1, grammes: 500 }, { ingredientId: 2, grammes: 3 }] };
    expect(ingredientsPourPlat(recette)).toEqual([
      { ingredientId: 1, grammes: 250 },
      { ingredientId: 2, grammes: 2 }, // 1,5 arrondi à 2
    ]);
  });
  it('un repas = une portion = la moitié du plat', () => {
    const plat = { ingredients: [{ ingredientId: 1, grammes: 400 }, { ingredientId: 2, grammes: 300 }] };
    expect(alimentsDUnRepas(plat, index).map((a) => a.grammes)).toEqual([200, 150]);
  });
});

describe('valider la semaine', () => {
  const creneaux = creneauxDeLaSemaine('2026-12-07', [0, 1]);
  const plat = { nom: 'Poulet riz', ingredients: [{ ingredientId: 1, grammes: 400 }, { ingredientId: 2, grammes: 300 }] };

  it('première validation : 2 repas prévus créés par plat rempli', () => {
    const ops = operationsValidation({ plats: { 0: plat } }, creneaux, new Map(), index);
    expect(ops.map((o) => [o.action, o.jour, o.k])).toEqual([
      ['creer', 0, 0],
      ['creer', 0, 1],
    ]);
    expect(ops[1].entree).toMatchObject({
      date: '2026-12-08', typeRepas: 'dejeuner', nom: 'Poulet riz', statut: 'prevu', origine: 'plan',
    });
    expect(ops[1].entree.aliments.map((a) => a.grammes)).toEqual([200, 150]);
  });

  it('nouvelle validation : prévus mis à jour, mangés et sautés conservés', () => {
    const journal = new Map([
      [10, { id: 10, statut: 'valide' }],
      [11, { id: 11, statut: 'prevu', saisieRapide: { kcal: 1 } }],
    ]);
    const ops = operationsValidation({ plats: { 0: { ...plat, journalIds: [10, 11] } } }, creneaux, journal, index);
    expect(ops.map((o) => [o.action, o.id])).toEqual([
      ['garder', 10],
      ['maj', 11],
    ]);
    expect(ops[1].entree.id).toBe(11);
    expect(ops[1].entree.saisieRapide).toBeUndefined();
  });

  it('entrée supprimée du journal : recréée', () => {
    const ops = operationsValidation({ plats: { 0: { ...plat, journalIds: [10, 11] } } }, creneaux, new Map(), index);
    expect(ops.map((o) => o.action)).toEqual(['creer', 'creer']);
  });

  it('plat retiré : ses repas encore prévus sont supprimés, pas ceux déjà mangés', () => {
    const journal = new Map([
      [20, { id: 20, statut: 'prevu' }],
      [21, { id: 21, statut: 'saute' }],
    ]);
    const plan = { plats: { 1: { nom: '', ingredients: [], journalIds: [20, 21] } } };
    expect(operationsValidation(plan, creneaux, journal, index)).toEqual([
      { action: 'supprimer', jour: 1, k: 0, id: 20 },
    ]);
  });
});
