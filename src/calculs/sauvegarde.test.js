import { describe, it, expect } from 'vitest';
import {
  construireSauvegarde,
  verifierSauvegarde,
  resumeSauvegarde,
  nomFichier,
  depuisDerniereSauvegarde,
} from './sauvegarde.js';

const tables = {
  profil: [{ id: 1, sexe: 'homme', poidsKg: 75 }],
  parametres: [{ id: 1, proteinesParKg: 2 }],
  ingredients: [{ id: 3, nom: 'Riz', kcal: 130 }, { id: 7, nom: 'Poulet', kcal: 110 }],
  journal: [{ id: 1, date: '2026-12-02', aliments: [] }],
  recettes: [{ id: 2, nom: 'Poulet riz', ingredients: [{ ingredientId: 7, grammes: 150 }] }],
  plans: [{ semaine: '2026-11-30', plats: {}, aValider: false }],
  courses: [{ semaine: '2026-11-30', coches: [3] }],
  pesees: [{ date: '2026-12-01', poidsKg: 75.4 }],
};

describe('sauvegarde', () => {
  it('aller-retour : export → JSON → vérification redonne les mêmes données', () => {
    const fichier = construireSauvegarde(tables, 8, new Date('2026-12-02T10:00:00Z'));
    expect(fichier).toMatchObject({ app: 'appli-nutrition', versionFormat: 1, versionBase: 8, date: '2026-12-02T10:00:00.000Z' });
    const relu = JSON.parse(JSON.stringify(fichier));
    const r = verifierSauvegarde(relu, 8);
    expect(r.erreurs).toEqual([]);
    expect(r.donnees).toEqual(tables);
  });
  it("refuse un fichier qui n'est pas une sauvegarde", () => {
    for (const f of [null, 42, {}, { app: 'autre', donnees: {} }, { app: 'appli-nutrition' }]) {
      expect(verifierSauvegarde(f, 8).donnees).toBeNull();
    }
  });
  it("refuse une sauvegarde d'une version plus récente", () => {
    const f = construireSauvegarde(tables, 9);
    expect(verifierSauvegarde(f, 8).erreurs[0]).toMatch(/plus récente/);
  });
  it('refuse une table abîmée', () => {
    const f = construireSauvegarde({ ...tables, ingredients: [{ id: 1 }, { nom: 'sans id' }], plans: 'oups' }, 8);
    const r = verifierSauvegarde(f, 8);
    expect(r.donnees).toBeNull();
    expect(r.erreurs).toHaveLength(2);
  });
  it('table absente (ancienne sauvegarde) → vide', () => {
    const f = construireSauvegarde(tables, 7);
    delete f.donnees.courses;
    delete f.donnees.pesees; // sauvegarde faite avant l'ajout des pesées
    const r = verifierSauvegarde(f, 9);
    expect(r.donnees.courses).toEqual([]);
    expect(r.donnees.pesees).toEqual([]);
  });
  it('résumé', () => {
    expect(resumeSauvegarde(tables)).toBe('2 ingrédients · 1 recette · 1 repas · 1 semaine planifiée');
    expect(resumeSauvegarde({ ...tables, profil: [] })).toMatch(/pas de profil$/);
  });
});

describe('affichage', () => {
  it('nom du fichier daté', () => {
    expect(nomFichier(new Date(2026, 0, 5))).toBe('nutrition-2026-01-05.json');
  });
  it('depuis la dernière sauvegarde', () => {
    const maintenant = new Date(2026, 11, 14, 9);
    expect(depuisDerniereSauvegarde(null, maintenant)).toBe('jamais');
    expect(depuisDerniereSauvegarde(new Date(2026, 11, 14, 8).toISOString(), maintenant)).toBe("aujourd'hui");
    expect(depuisDerniereSauvegarde(new Date(2026, 11, 13, 23).toISOString(), maintenant)).toBe('hier');
    expect(depuisDerniereSauvegarde(new Date(2026, 11, 2, 12).toISOString(), maintenant)).toBe('il y a 12 jours');
  });
});
