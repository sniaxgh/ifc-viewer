import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { bemasse } from '../src/core/bemassung';
import { ladeModell } from '../src/core/ifc-import';

/**
 * Boundary-Test: IFC-Datei rein, Bemaßung raus, verglichen mit den Sollmaßen
 * aus scripts/make_fixtures.py. Abnahmekriterium: höchstens 1 mm Abweichung.
 */
const ordner = join(import.meta.dirname, 'fixtures');

type P = [number, number, number];
interface SollFertigteil {
  name: string;
  aussenmass: P;
  durchbrueche: { name: string; min: P; max: P; durchgehend: boolean }[];
  einbauteile: { name: string; mitte: P }[];
}
interface SollDatei { datei: string; fertigteile: SollFertigteil[] }

const soll = JSON.parse(readFileSync(join(ordner, 'sollmasse.json'), 'utf8')) as SollDatei[];

function nahe(ist: readonly number[], erwartet: readonly number[]): void {
  expect(ist).toHaveLength(erwartet.length);
  for (const [i, e] of erwartet.entries()) expect(Math.abs((ist[i] ?? NaN) - e)).toBeLessThanOrEqual(1);
}

describe('Bemaßung gegen Sollmaße', () => {
  for (const s of soll) {
    for (const sf of s.fertigteile) {
      describe(`${s.datei} · ${sf.name}`, async () => {
        const modell = await ladeModell(new Uint8Array(readFileSync(join(ordner, s.datei))));
        const f = modell.fertigteile.find((x) => x.name === sf.name);
        if (!f) throw new Error(`${sf.name} nicht gefunden`);
        const b = bemasse(f);

        it('Außenmaß L × B × H', () => {
          nahe([b.aussenmass.laenge, b.aussenmass.breite, b.aussenmass.hoehe], sf.aussenmass);
        });

        it('Durchbrüche: Lage, Größe, durchgehend', () => {
          for (const sd of sf.durchbrueche) {
            const d = b.durchbrueche.find((x) => x.name === sd.name);
            expect(d, sd.name).toBeDefined();
            if (!d) continue;
            nahe(d.min, sd.min);
            nahe(d.max, sd.max);
            expect(d.durchgehend, sd.name).toBe(sd.durchgehend);
          }
        });

        it('Einbauteile: Mittelpunkt ab Bezugskante', () => {
          for (const se of sf.einbauteile) {
            const e = b.einbauteile.find((x) => x.name === se.name);
            expect(e, se.name).toBeDefined();
            if (e) nahe(e.mitte, se.mitte);
          }
        });

        it('Maßketten summieren sich zum Außenmaß', () => {
          const aussen = { x: b.aussenmass.laenge, y: b.aussenmass.breite, z: b.aussenmass.hoehe };
          for (const k of b.massketten) {
            expect(k.kettenmasse.reduce((a, c) => a + c.wert, 0)).toBe(aussen[k.achse]);
            expect(k.kettenmasse.every((m) => m.wert > 0)).toBe(true);
          }
        });

        it('jedes Teil ist in einer Kette seiner Art benannt', () => {
          const bezuege = (art: string): string => b.massketten.filter((k) => k.art === art)
            .flatMap((k) => [...k.punkte.map((p) => p.bezug), ...k.kettenmasse.map((m) => m.bezug)]).join(',');
          for (const d of b.durchbrueche) expect(bezuege('durchbrueche')).toContain(d.kurz);
          for (const e of b.einbauteile) expect(bezuege('einbauteile')).toContain(e.kurz);
        });
      });
    }
  }

  it('Maßketten der Wand in Längsrichtung sind nach Bezug getrennt', async () => {
    const modell = await ladeModell(new Uint8Array(readFileSync(join(ordner, 'wand-durchbruch-ifc4.ifc'))));
    const f = modell.fertigteile[0];
    if (!f) throw new Error('Wand fehlt');
    const x = bemasse(f).massketten.filter((k) => k.achse === 'x');
    expect(x.map((k) => k.art)).toEqual(['durchbrueche', 'einbauteile', 'gesamt']);
    // Fenster 1500–2500: die 1000 ist die Fensterbreite.
    expect(x[0]?.kettenmasse).toEqual([{ wert: 1500 }, { wert: 1000, bezug: 'Fenster' }, { wert: 1500 }]);
    // Anker bei 800 und 3200.
    expect(x[1]?.punkte).toEqual([{ wert: 0 }, { wert: 800, bezug: 'A1' }, { wert: 3200, bezug: 'A2' }, { wert: 4000 }]);
    expect(x[2]?.kettenmasse).toEqual([{ wert: 4000 }]);
  });
});
