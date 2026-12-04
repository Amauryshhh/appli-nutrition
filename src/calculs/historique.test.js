import { describe, it, expect } from 'vitest';
import { lundisDeLaPeriode, moyennesParSemaine, peseesDeLaPeriode, tendancePoids, texteTendance } from './historique.js';

// Repas en saisie rapide : plus simple pour écrire les tests.
const repas = (date, kcal, proteines, statut = 'valide') => ({ date, statut, saisieRapide: { kcal, proteines, glucides: 0, lipides: 0 } });

describe('lundis de la période', () => {
  it('du plus ancien au plus récent', () => {
    expect(lundisDeLaPeriode('2026-11-30', 3)).toEqual(['2026-11-16', '2026-11-23', '2026-11-30']);
  });
});

describe('moyennes par semaine', () => {
  const journal = [
    repas('2026-11-30', 2000, 100),
    repas('2026-11-30', 500, 40), // même jour : additionné → 2500
    repas('2026-12-01', 1500, 80),
    repas('2026-12-02', 3000, 200, 'prevu'), // ne compte pas
    repas('2026-12-03', 1000, 50, 'saute'), // ne compte pas → jour ignoré
  ];
  const [s] = moyennesParSemaine(journal, ['2026-11-30']);
  it('moyenne des jours saisis seulement (jours vides ignorés)', () => {
    expect(s.jours).toBe(2);
    expect(s.kcal).toBe(2000); // (2500 + 1500) / 2
    expect(s.proteines).toBe(110); // (140 + 80) / 2
  });
  it('semaine sans saisie → null', () => {
    expect(moyennesParSemaine(journal, ['2026-11-23'])[0]).toEqual({ semaine: '2026-11-23', jours: 0, kcal: null, proteines: null });
  });
});

describe('poids', () => {
  const pesees = [
    { date: '2026-11-30', poidsKg: 80 },
    { date: '2026-11-02', poidsKg: 81.2 },
    { date: '2026-11-16', poidsKg: 80.6 },
    { date: '2026-11-09', poidsKg: 80.9 },
    { date: '2026-11-23', poidsKg: 80.3 },
  ];
  it('pesées de la période, triées', () => {
    expect(peseesDeLaPeriode(pesees, '2026-11-09', '2026-11-23').map((p) => p.date)).toEqual(['2026-11-09', '2026-11-16', '2026-11-23']);
  });
  it('tendance à la baisse : −0,3 kg par semaine', () => {
    expect(tendancePoids(pesees, '2026-11-30')).toBeCloseTo(-0.3);
    expect(texteTendance(-0.3)).toBe('Tendance : −0,3 kg par semaine');
  });
  it('tendance à la hausse et stable', () => {
    const hausse = [{ date: '2026-11-02', poidsKg: 70 }, { date: '2026-11-16', poidsKg: 71 }];
    expect(tendancePoids(hausse, '2026-11-20')).toBeCloseTo(0.5);
    expect(texteTendance(0.5)).toBe('Tendance : +0,5 kg par semaine');
    expect(texteTendance(0.04)).toBe('Tendance : stable');
  });
  it('pas de tendance : moins de 2 pesées, ou sur moins d’une semaine', () => {
    expect(tendancePoids([{ date: '2026-11-30', poidsKg: 80 }], '2026-11-30')).toBeNull();
    expect(tendancePoids([{ date: '2026-11-28', poidsKg: 80 }, { date: '2026-11-30', poidsKg: 79 }], '2026-11-30')).toBeNull();
    expect(texteTendance(null)).toMatch(/Pas assez/);
  });
  it('seules les 4 dernières semaines comptent', () => {
    const vieilles = [{ date: '2026-01-01', poidsKg: 100 }, ...pesees];
    expect(tendancePoids(vieilles, '2026-11-30')).toBeCloseTo(-0.3);
  });
});
