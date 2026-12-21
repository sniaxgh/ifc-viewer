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
          const aussen = [b.aussenmass.laenge, b.aussenmass.breite, b.aussenmass.hoehe];
          for (const [i, k] of b.massketten.entries()) {
            expect(k.kettenmasse.reduce((a, c) => a + c, 0)).toBe(aussen[i]);
            expect(k.kettenmasse.every((m) => m > 0)).toBe(true);
          }
        });
      });
    }
  }

  it('Maßkette der Wand in Längsrichtung', async () => {
    const modell = await ladeModell(new Uint8Array(readFileSync(join(ordner, 'wand-durchbruch-ifc4.ifc'))));
    const f = modell.fertigteile[0];
    if (!f) throw new Error('Wand fehlt');
    const x = bemasse(f).massketten.find((k) => k.achse === 'x');
    // Anker bei 800 und 3200, Fenster 1500–2500.
    expect(x?.kettenmasse).toEqual([800, 700, 1000, 700, 800]);
  });
});
