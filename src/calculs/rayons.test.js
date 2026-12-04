import { describe, it, expect } from 'vitest';
import { RAYONS, rayonAutomatique, rayonDe, ordonnerRayons, deplacerRayon } from './rayons.js';

describe('rayon automatique', () => {
  const cas = [
    [{ nom: 'Œufs frais', categorie: 'proteine' }, 'cremerie'],
    [{ nom: 'Blanc de poulet', categorie: 'proteine' }, 'boucherie'],
    [{ nom: 'Thon au naturel', categorie: 'proteine' }, 'epicerie_salee'],
    [{ nom: 'Pomme de terre cuite', categorie: 'feculent' }, 'fruits_legumes'],
    [{ nom: 'Pomme, pulpe, crue', categorie: 'autre' }, 'fruits_legumes'],
    [{ nom: 'Riz basmati cuit', categorie: 'feculent' }, 'epicerie_salee'],
    [{ nom: 'Courgette', categorie: 'legume' }, 'fruits_legumes'],
    [{ nom: 'Haricots verts surgelés', categorie: 'legume' }, 'surgeles'],
    [{ nom: 'Yaourt nature', categorie: 'autre' }, 'cremerie'],
    [{ nom: 'Vinaigre balsamique', categorie: 'sauce' }, 'epicerie_salee'], // « vin » ≠ « vinaigre »
    [{ nom: 'Jus d’orange', categorie: 'autre' }, 'boissons'],
    [{ nom: 'Sauce tomate', categorie: 'sauce' }, 'epicerie_salee'], // pas au rayon légumes
    [{ nom: 'Tomate cerise', categorie: 'legume' }, 'fruits_legumes'],
    [{ nom: 'Truc inconnu', categorie: 'autre' }, 'autre'],
  ];
  it.each(cas)('%o → %s', (ing, attendu) => {
    expect(rayonAutomatique(ing)).toBe(attendu);
  });
  it('un rayon choisi à la main passe avant le rayon automatique', () => {
    expect(rayonDe({ nom: 'Blanc de poulet', categorie: 'proteine', rayon: 'surgeles' })).toBe('surgeles');
    expect(rayonDe({ nom: 'Blanc de poulet', categorie: 'proteine', rayon: 'nimporte' })).toBe('boucherie');
  });
});

describe('ordre des rayons', () => {
  const tous = RAYONS.map(([c]) => c);
  it('complète un ordre partiel et ignore les codes inconnus', () => {
    expect(ordonnerRayons(undefined)).toEqual(tous);
    const o = ordonnerRayons(['surgeles', 'inconnu', 'cremerie', 'surgeles']);
    expect(o.slice(0, 2)).toEqual(['surgeles', 'cremerie']);
    expect(o).toHaveLength(tous.length);
  });
  it('monter / descendre d’un cran, sans sortir de la liste', () => {
    expect(deplacerRayon(tous, 'boucherie', -1).slice(0, 2)).toEqual(['boucherie', 'fruits_legumes']);
    expect(deplacerRayon(tous, 'fruits_legumes', -1)).toEqual(tous);
    expect(deplacerRayon(tous, 'autre', 1)).toEqual(tous);
  });
});
