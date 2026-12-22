import { describe, expect, it } from 'vitest';
import { bemasse } from '../src/core/bemassung';
import type { Element, Fertigteil, Matrix4 } from '../src/core/model';

/** Quader lx × ly × lz, um z gedreht und verschoben, als Netz in Weltkoordinaten. */
function quader(id: number, name: string, ecke: [number, number, number], l: [number, number, number], winkelGrad: number): Element {
  const w = (winkelGrad * Math.PI) / 180, c = Math.cos(w), s = Math.sin(w);
  const pos: number[] = [];
  for (const z of [0, l[2]]) for (const [x, y] of [[0, 0], [l[0], 0], [l[0], l[1]], [0, l[1]]] as const) {
    const lx = ecke[0] + x, ly = ecke[1] + y;
    pos.push(c * lx - s * ly + 7000, s * lx + c * ly - 3000, ecke[2] + z);
  }
  const idx = [0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6, 0, 4, 5, 0, 5, 1, 1, 5, 6, 1, 6, 2, 2, 6, 7, 2, 7, 3, 3, 7, 4, 3, 4, 0];
  return { id, ifcTyp: 'IfcBeam', name, netz: { positions: new Float32Array(pos), indices: new Uint32Array(idx) } };
}

const EINHEIT: Matrix4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

describe('Bauteil-Koordinatensystem aus der Geometrie', () => {
  it('erkennt einen gedrehten Träger auch ohne passende Platzierung', () => {
    const f: Fertigteil = {
      id: 1, name: 'Träger', platzierung: EINHEIT,
      grundkoerper: quader(1, 'Träger', [0, 0, 0], [8000, 300, 600], 37),
      durchbrueche: [],
      einbauteile: [quader(2, 'Hülse', [1975, 125, 550], [50, 50, 50], 37)],
    };
    const b = bemasse(f);
    expect(b.aussenmass).toEqual({ laenge: 8000, breite: 300, hoehe: 600 });
    expect(b.einbauteile[0]?.mitte).toEqual([2000, 150, 575]);
  });

  it('legt x immer entlang der längeren Seite', () => {
    const f: Fertigteil = {
      id: 1, name: 'Platte', platzierung: EINHEIT,
      grundkoerper: quader(1, 'Platte', [0, 0, 0], [1200, 5000, 160], 0),
      durchbrueche: [], einbauteile: [],
    };
    expect(bemasse(f).aussenmass).toEqual({ laenge: 5000, breite: 1200, hoehe: 160 });
  });
});

describe('Kurzzeichen', () => {
  it('nimmt Positionsnummern aus dem Namen, sonst kurze Namen, sonst laufende Nummer', async () => {
    const { kurzzeichen } = await import('../src/core/bemassung');
    expect(kurzzeichen('Transportanker A1', 'E', 0)).toBe('A1');
    expect(kurzzeichen('Fenster', 'D', 0)).toBe('Fenster');
    expect(kurzzeichen('Rechteckige Öffnung im Steg', 'D', 2)).toBe('D3');
  });

  it('eine Maßkette je Einbauteil-Art, benannt nach der Art', () => {
    const f: Fertigteil = {
      id: 1, name: 'Wand', platzierung: EINHEIT,
      grundkoerper: quader(1, 'Wand', [0, 0, 0], [4000, 200, 2800], 0),
      durchbrueche: [],
      einbauteile: [
        quader(2, 'Transportanker TA1', [775, 75, 2700], [50, 50, 100], 0),
        quader(3, 'Transportanker TA2', [3175, 75, 2700], [50, 50, 100], 0),
        quader(4, 'Dornhülse 1', [1975, 75, 1000], [50, 50, 50], 0),
      ],
    };
    const x = bemasse(f).massketten.filter((k) => k.achse === 'x');
    expect(x.map((k) => k.titel)).toEqual(['Transportanker', 'Dornhülse', 'Gesamt']);
    expect(x[0]?.punkte.map((p) => p.bezug)).toEqual([undefined, 'TA1', 'TA2', undefined]);
    expect(x[1]?.punkte.map((p) => p.wert)).toEqual([0, 2000, 4000]);
  });
});
