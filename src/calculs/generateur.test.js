import { describe, it, expect } from 'vitest';
import {
  cibleParRepas,
  conforme,
  tirerPondere,
  proteinePrincipale,
  cleDuPlat,
  portionDuPlat,
  recetteUtilisable,
  platDepuisRecette,
  grammesAssemblage,
  platAssemble,
  proposerPlat,
  genererSemaine,
} from './generateur.js';
import { coutPlat, coutSemaine } from './budget.js';
import { indexerIngredients } from './recettes.js';
import { creneauxDeLaSemaine } from './planning.js';

/** Suite « aléatoire » reproductible (générateur congruentiel simple). */
function suite(graine = 1) {
  let x = graine;
  return () => {
    x = (x * 16807) % 2147483647;
    return (x - 1) / 2147483646;
  };
}

const ing = (id, nom, categorie, kcal, proteines, glucides, lipides, extra = {}) => ({
  id, nom, categorie, kcal, proteines, glucides, lipides, favori: false, exclu: false, ...extra,
});
const poulet = ing(1, 'Poulet', 'proteine', 120, 23, 0, 2.5);
const boeuf = ing(2, 'Bœuf haché 5 %', 'proteine', 130, 21, 0, 5);
const thon = ing(3, 'Thon', 'proteine', 115, 26, 0, 1);
const riz = ing(10, 'Riz cuit', 'feculent', 130, 2.5, 28, 0.3);
const pates = ing(11, 'Pâtes cuites', 'feculent', 150, 5, 30, 1);
const brocoli = ing(20, 'Brocoli', 'legume', 30, 3, 4, 0.4);
const huile = ing(30, 'Huile d\'olive', 'sauce', 900, 0, 0, 100);
const base = [poulet, boeuf, thon, riz, pates, brocoli, huile];
const index = indexerIngredients(base);

// Objectifs : 2500 kcal, 160 g de protéines → cible par repas = 35 %
const cible = cibleParRepas({ kcal: 2500, proteines: 160 });

describe('cible d\'un repas planifié', () => {
  it('30 % pour les repas non planifiés, le reste partagé entre dîner et déjeuner', () => {
    expect(cible.kcal).toBeCloseTo(875);
    expect(cible.proteines).toBeCloseTo(56);
    expect(cibleParRepas({ kcal: 2000, proteines: 100 }, 0.2).kcal).toBeCloseTo(800);
  });
  it('conforme : kcal à ± 5 % et au moins 90 % des protéines', () => {
    expect(conforme({ kcal: 900, proteines: 55 }, cible)).toBe(true);
    expect(conforme({ kcal: 950, proteines: 60 }, cible)).toBe(false); // trop de kcal
    expect(conforme({ kcal: 875, proteines: 40 }, cible)).toBe(false); // pas assez de protéines
    expect(conforme({ kcal: 875, proteines: 90 }, cible)).toBe(false); // beaucoup trop de protéines
  });
});

describe('outils', () => {
  it('tirage pondéré : un favori sort plus souvent', () => {
    const alea = suite(42);
    let favori = 0;
    for (let i = 0; i < 4000; i++) {
      if (tirerPondere(['a', 'b'], (x) => (x === 'a' ? 3 : 1), alea) === 'a') favori++;
    }
    expect(favori / 4000).toBeGreaterThan(0.7); // attendu ≈ 75 %
    expect(favori / 4000).toBeLessThan(0.8);
    expect(tirerPondere([], () => 1, alea)).toBeNull();
  });
  it('protéine principale = la protéine la plus lourde', () => {
    const plat = { ingredients: [{ ingredientId: 10, grammes: 400 }, { ingredientId: 2, grammes: 100 }, { ingredientId: 1, grammes: 250 }] };
    expect(proteinePrincipale(plat, index)).toBe(1);
    expect(proteinePrincipale({ ingredients: [{ ingredientId: 10, grammes: 100 }] }, index)).toBeNull();
  });
  it('clé d\'un plat : la recette, sinon ses ingrédients', () => {
    expect(cleDuPlat({ recetteId: 4, ingredients: [] })).toBe('r4');
    expect(cleDuPlat({ ingredients: [{ ingredientId: 10 }, { ingredientId: 1 }] })).toBe('i1-10');
    // Repas assemblés : la sauce ne compte pas (même plat avec une autre sauce = doublon)
    const avecHuile = platAssemble({ proteine: poulet, feculent: riz, legume: brocoli, sauce: huile }, cible);
    const sansSauce = platAssemble({ proteine: poulet, feculent: riz, legume: brocoli }, cible);
    expect(cleDuPlat(avecHuile)).toBe(cleDuPlat(sansSauce));
  });
});

describe('plat depuis une recette', () => {
  const recette = {
    id: 7, nom: 'Poulet riz', typeRepas: 'diner', portions: 4,
    ingredients: [{ ingredientId: 1, grammes: 600 }, { ingredientId: 10, grammes: 800 }],
  };
  it('quantités multipliées pour atteindre les kcal de la cible', () => {
    const plat = platDepuisRecette(recette, index, cible);
    expect(plat.recetteId).toBe(7);
    const portion = portionDuPlat(plat, index);
    expect(Math.abs(portion.kcal - cible.kcal) / cible.kcal).toBeLessThan(0.01);
    // Les proportions de la recette sont gardées (600 / 800)
    expect(plat.ingredients[0].grammes / plat.ingredients[1].grammes).toBeCloseTo(0.75, 2);
  });
  it('recette inutilisable : exclu, ingrédient supprimé, petit-déjeuner', () => {
    expect(recetteUtilisable(recette, index)).toBe(true);
    expect(recetteUtilisable(recette, indexerIngredients([{ ...poulet, exclu: true }, riz]))).toBe(false);
    expect(recetteUtilisable(recette, indexerIngredients([riz]))).toBe(false);
    expect(recetteUtilisable({ ...recette, typeRepas: 'petit_dej' }, index)).toBe(false);
  });
});

describe('repas assemblé', () => {
  it('protéines et kcal atteintes (système 2 × 2)', () => {
    const plat = platAssemble({ proteine: poulet, feculent: riz, legume: brocoli, sauce: huile }, cible);
    expect(plat.nom).toBe('Poulet + Riz cuit + Brocoli');
    const portion = portionDuPlat(plat, index);
    expect(conforme(portion, cible)).toBe(true);
    // 2 portions : légume 2 × 150 g
    expect(plat.ingredients.find((l) => l.ingredientId === 20).grammes).toBe(300);
    // Sauce : entre 1 et 2 doses (10 à 20 g par portion)
    const sauce = plat.ingredients.find((l) => l.ingredientId === 30).grammes / 2;
    expect(sauce).toBeGreaterThanOrEqual(10);
    expect(sauce).toBeLessThanOrEqual(20);
  });
  it('très grosse cible : féculent au maximum, protéines gardées, sauce puis protéine complètent', () => {
    const grosse = cibleParRepas({ kcal: 3200, proteines: 150 }); // 1120 kcal, 52,5 g de protéines par repas
    const plat = platAssemble({ proteine: poulet, feculent: riz, legume: brocoli, sauce: huile }, grosse);
    const portion = portionDuPlat(plat, index);
    expect(plat.ingredients.find((l) => l.ingredientId === 10).grammes / 2).toBe(400);
    expect(portion.proteines).toBeGreaterThanOrEqual(grosse.proteines * 0.9);
    expect(Math.abs(portion.kcal - grosse.kcal) / grosse.kcal).toBeLessThanOrEqual(0.05);
    // (Avec un poulet très maigre, les protéines dépassent 150 % : le générateur préférera
    // alors une autre combinaison, plus équilibrée, s'il en trouve une.)
  });
  it('petite cible : dose de sauce de base', () => {
    const petite = cibleParRepas({ kcal: 1800, proteines: 120 });
    const g = grammesAssemblage({ proteine: poulet, feculent: riz, legume: brocoli, sauce: huile }, petite);
    expect(g.sauce).toBe(10);
    expect(conforme(portionDuPlat(platAssemble({ proteine: poulet, feculent: riz, legume: brocoli, sauce: huile }, petite), index), petite)).toBe(true);
  });
  it('quantités bornées si la cible est irréaliste', () => {
    const g = grammesAssemblage({ proteine: poulet, feculent: riz }, { kcal: 3000, proteines: 300 });
    expect(g.proteine).toBe(300);
    expect(g.feculent).toBe(400);
  });
});

describe('proposer un plat', () => {
  const sans = { cles: new Set(), proteines: new Set() };
  it('jamais d\'exclu', () => {
    const avecExclus = base.map((i) => (i.id === 1 || i.id === 2 ? { ...i, exclu: true } : i));
    for (let g = 1; g < 30; g++) {
      const plat = proposerPlat({ ingredients: avecExclus, recettes: [], cible, interdits: sans, aleatoire: suite(g) });
      expect(proteinePrincipale(plat, index)).toBe(3);
    }
  });
  it('protéine interdite (jour voisin) évitée', () => {
    for (let g = 1; g < 30; g++) {
      const plat = proposerPlat({
        ingredients: base, recettes: [], cible, interdits: { cles: new Set(), proteines: new Set([1, 2]) }, aleatoire: suite(g),
      });
      expect(proteinePrincipale(plat, index)).toBe(3);
    }
  });
  it('base insuffisante : null', () => {
    expect(proposerPlat({ ingredients: [poulet, brocoli], recettes: [], cible, interdits: sans, aleatoire: suite() })).toBeNull();
  });
});

describe('générer la semaine', () => {
  const creneaux = creneauxDeLaSemaine('2026-12-07');

  it('4 plats, tous différents, jamais la même protéine deux jours de suite', () => {
    for (let g = 1; g < 20; g++) {
      const { plats, remplis, impossibles } = genererSemaine({
        plan: { plats: {} }, creneaux, ingredients: base, recettes: [], cible, aleatoire: suite(g),
      });
      expect(remplis).toEqual([0, 1, 2, 3]);
      expect(impossibles).toEqual([]);
      const cles = remplis.map((j) => cleDuPlat(plats[j]));
      expect(new Set(cles).size).toBe(4);
      for (let j = 0; j < 3; j++) {
        expect(proteinePrincipale(plats[j], index)).not.toBe(proteinePrincipale(plats[j + 1], index));
      }
    }
  });

  const monChoix = { nom: 'Mon plat', ingredients: [{ ingredientId: 2, grammes: 300 }, { ingredientId: 11, grammes: 400 }] };

  it('« Générer » ne remplit que les créneaux vides', () => {
    const { plats, remplis } = genererSemaine({
      plan: { plats: { 1: monChoix } }, creneaux, ingredients: base, recettes: [], cible, aleatoire: suite(3),
    });
    expect(remplis).toEqual([0, 2, 3]);
    expect(plats[1]).toEqual(monChoix);
    // Voisins de mon plat au bœuf : pas de bœuf lundi ni mercredi
    expect(proteinePrincipale(plats[0], index)).not.toBe(2);
    expect(proteinePrincipale(plats[2], index)).not.toBe(2);
  });

  it('« Tout régénérer » garde les plats verrouillés et le lien vers le journal', () => {
    const plan = {
      plats: {
        0: { ...monChoix, verrouille: true },
        1: { ...monChoix, nom: 'Autre', journalIds: [5, 6] },
      },
    };
    const { plats, remplis } = genererSemaine({ plan, creneaux, mode: 'tout', ingredients: base, recettes: [], cible, aleatoire: suite(4) });
    expect(remplis).toEqual([1, 2, 3]);
    expect(plats[0]).toEqual(plan.plats[0]);
    expect(plats[1].journalIds).toEqual([5, 6]);
    expect(plats[1].genere).toBe(true);
    expect(plan.plats[1].nom).toBe('Autre'); // le plan reçu n'est pas modifié
  });

  it('« Proposer » sur un créneau donne un autre plat, mais ne touche pas à un plat verrouillé', () => {
    const plan = { plats: { 2: monChoix } };
    const r = genererSemaine({ plan, creneaux, mode: 'creneau', jour: 2, ingredients: base, recettes: [], cible, aleatoire: suite(5) });
    expect(r.remplis).toEqual([2]);
    expect(cleDuPlat(r.plats[2])).not.toBe(cleDuPlat(monChoix));
    const verrouille = { plats: { 2: { ...monChoix, verrouille: true } } };
    expect(genererSemaine({ plan: verrouille, creneaux, mode: 'creneau', jour: 2, ingredients: base, recettes: [], cible }).remplis).toEqual([]);
  });

  it('recettes utilisées quand il y en a, sans doublon', () => {
    const recettes = [
      { id: 1, nom: 'A', typeRepas: 'diner', portions: 2, ingredients: [{ ingredientId: 1, grammes: 300 }, { ingredientId: 10, grammes: 300 }] },
      { id: 2, nom: 'B', typeRepas: 'dejeuner', portions: 2, ingredients: [{ ingredientId: 3, grammes: 300 }, { ingredientId: 11, grammes: 300 }] },
    ];
    const { plats } = genererSemaine({ plan: { plats: {} }, creneaux, ingredients: base, recettes, cible, aleatoire: suite(8) });
    const ids = Object.values(plats).map((p) => p.recetteId).filter(Boolean);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('budget', () => {
  // Même base, avec des prix : saumon très cher, œufs bon marché
  const saumon = ing(4, 'Saumon', 'proteine', 200, 20, 0, 13, { prixKg: 40 });
  const oeufs = ing(5, 'Œufs', 'proteine', 140, 12.5, 0.7, 9.8, { prixKg: 5 });
  const rizPrix = { ...riz, prixKg: 2 };
  const patesPrix = { ...pates, prixKg: 2 };
  const brocoliPrix = { ...brocoli, prixKg: 4 };
  const huilePrix = { ...huile, prixKg: 9 };
  const basePrix = [saumon, oeufs, rizPrix, patesPrix, brocoliPrix, huilePrix];
  const indexPrix = indexerIngredients(basePrix);
  const creneaux = creneauxDeLaSemaine('2026-12-07', [0, 2]); // lundi et mercredi : pas voisins
  const sans = { cles: new Set(), proteines: new Set() };

  it('plat trop cher pour sa part du budget : écarté', () => {
    for (let g = 1; g < 20; g++) {
      const plat = proposerPlat({ ingredients: basePrix, recettes: [], cible, interdits: sans, aleatoire: suite(g), budgetPlat: 6 });
      expect(proteinePrincipale(plat, indexPrix)).toBe(5); // jamais le saumon
      expect(coutPlat(plat, indexPrix).cout).toBeLessThanOrEqual(6);
    }
  });

  it('semaine sous le budget quand c\'est possible', () => {
    for (let g = 1; g < 20; g++) {
      const r = genererSemaine({ plan: { plats: {} }, creneaux, ingredients: basePrix, recettes: [], cible, budget: 12, aleatoire: suite(g) });
      expect(r.depassement).toBe(0);
      expect(coutSemaine(r.plats, creneaux, indexPrix).cout).toBeLessThanOrEqual(12);
    }
  });

  it('budget impossible : plats moins chers quand même, dépassement signalé', () => {
    const r = genererSemaine({ plan: { plats: {} }, creneaux, ingredients: basePrix, recettes: [], cible, budget: 1, aleatoire: suite(3) });
    expect(r.remplis).toEqual([0, 2]);
    expect(r.depassement).toBeGreaterThan(0);
    for (const j of [0, 2]) expect(proteinePrincipale(r.plats[j], indexPrix)).toBe(5);
  });

  it('ingrédients bon marché tirés plus souvent', () => {
    const alea = suite(11);
    let oeufsTires = 0;
    for (let i = 0; i < 300; i++) {
      const plat = proposerPlat({ ingredients: basePrix, recettes: [], cible, interdits: sans, aleatoire: alea, essais: 1 });
      if (proteinePrincipale(plat, indexPrix) === 5) oeufsTires++;
    }
    expect(oeufsTires / 300).toBeGreaterThan(0.65); // coefficients 2 contre 0,5 → ≈ 80 %
  });

  it('ingrédients déjà prévus dans la semaine réutilisés plus souvent (sauf la protéine)', () => {
    const memePrix = [oeufs, { ...riz, prixKg: 2 }, { ...pates, prixKg: 2 }, brocoliPrix];
    const alea = suite(12);
    let rizTire = 0;
    for (let i = 0; i < 300; i++) {
      const plat = proposerPlat({
        ingredients: memePrix, recettes: [], cible, interdits: sans, aleatoire: alea, essais: 1, dejaUtilises: new Set([10]),
      });
      if (plat.ingredients.some((l) => l.ingredientId === 10)) rizTire++;
    }
    expect(rizTire / 300).toBeGreaterThan(0.55); // poids 2 contre 1 → ≈ 67 %
  });
});
