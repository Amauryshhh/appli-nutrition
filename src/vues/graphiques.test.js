import { describe, it, expect } from 'vitest';
import { maxRond } from './graphiques.js';

describe('haut d’axe rond', () => {
  it('2 chiffres significatifs, pair', () => {
    expect(maxRond(3026)).toBe(3200);
    expect(maxRond(165)).toBe(180);
    expect(maxRond(2000)).toBe(2000);
    expect(maxRond(3.1)).toBeCloseTo(3.2);
  });
});
