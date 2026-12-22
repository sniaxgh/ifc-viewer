import { describe, expect, it } from 'vitest';
import { sichtbareEtiketten } from '../src/ui/entwirren';

const e = (x: number, y: number, prioritaet: number, breite = 40, hoehe = 16) => ({ x, y, breite, hoehe, prioritaet });

describe('Beschriftungen entwirren', () => {
  it('lässt getrennte Beschriftungen alle sichtbar', () => {
    expect(sichtbareEtiketten([e(0, 0, 1), e(100, 0, 1), e(0, 50, 1)])).toEqual([true, true, true]);
  });

  it('blendet bei Überlappung die unwichtigere aus, egal in welcher Reihenfolge', () => {
    expect(sichtbareEtiketten([e(0, 0, 1), e(10, 5, 3)])).toEqual([false, true]);
    expect(sichtbareEtiketten([e(10, 5, 3), e(0, 0, 1)])).toEqual([true, false]);
  });

  it('bei gleicher Priorität gewinnt die erste, eine Kette dichter Kürzel dünnt sich aus', () => {
    const kette = [0, 10, 20, 30, 40, 50, 60].map((x) => e(x * 2, 0, 1));
    const s = sichtbareEtiketten(kette);
    expect(s[0]).toBe(true);
    // Keine zwei sichtbaren überlappen sich.
    const sicht = kette.filter((_, i) => s[i]);
    for (const a of sicht) for (const b of sicht) if (a !== b) expect(Math.abs(a.x - b.x)).toBeGreaterThanOrEqual(40);
  });
});
