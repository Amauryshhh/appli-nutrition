import { describe, it, expect } from 'vitest';
import { etatJour, semainier } from './semainier.js';

const repas = (date, kcal, statut = 'valide') => ({ date, statut, saisieRapide: { kcal, proteines: 0, glucides: 0, lipides: 0 } });

describe('état d’un jour', () => {
  it('rien de validé → vide', () => {
    expect(etatJour(0, 2500)).toEqual({ etat: 'vide', part: 0 });
  });
  it('en dessous de 90 % → partiel, anneau rempli à proportion', () => {
    expect(etatJour(1250, 2500)).toEqual({ etat: 'partiel', part: 0.5 });
  });
  it('entre 90 % et 110 % → atteint', () => {
    expect(etatJour(2250, 2500).etat).toBe('atteint');
    expect(etatJour(2750, 2500).etat).toBe('atteint');
  });
  it('au-delà de 110 % → dépassé', () => {
    expect(etatJour(2800, 2500)).toEqual({ etat: 'depasse', part: 1 });
  });
  it('pas d’objectif (profil incomplet) → vide', () => {
    expect(etatJour(2000, undefined).etat).toBe('vide');
  });
});

describe('semainier', () => {
  // Le 2026-12-03 est un jeudi : la semaine va du lundi 30 novembre au dimanche 6 décembre.
  const journal = [
    repas('2026-11-30', 2500),
    repas('2026-12-01', 2000),
    repas('2026-12-01', 1000), // même jour : 3000 → dépassé
    repas('2026-12-02', 2500, 'prevu'), // prévu : ne compte pas
  ];
  const s = semainier('2026-12-03', journal, 2500);
  it('7 jours, du lundi au dimanche', () => {
    expect(s.map((j) => j.date)).toEqual([
      '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06',
    ]);
  });
  it('état de chaque jour', () => {
    expect(s.map((j) => j.etat)).toEqual(['atteint', 'depasse', 'vide', 'vide', 'vide', 'vide', 'vide']);
  });
});
