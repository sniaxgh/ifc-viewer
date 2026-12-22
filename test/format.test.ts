import { describe, expect, it } from 'vitest';
import { planMass } from '../src/core/bemassung/format';

describe('Maßzahlen in Plan-Schreibweise', () => {
  it('wie auf der Vorlage: m/cm mit hochgestellten mm', () => {
    expect(planMass(2795)).toBe('2.79⁵');
    expect(planMass(685)).toBe('68⁵');
    expect(planMass(200)).toBe('20');
    expect(planMass(1300)).toBe('1.30');
    expect(planMass(1365)).toBe('1.36⁵');
    expect(planMass(2510)).toBe('2.51');
    expect(planMass(6000)).toBe('6.00');
    expect(planMass(105)).toBe('10⁵');
    expect(planMass(5)).toBe('0⁵');
    expect(planMass(12345)).toBe('12.34⁵');
  });
});
