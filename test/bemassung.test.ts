import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { bemasse, STANDARD_AUSWAHL, waehleMasse } from '../src/core/bemassung';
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
          // Namen können sich wiederholen (Bewehrung „d 10“): Teil mit gleichem Namen und nächster Lage.
          for (const se of sf.einbauteile) {
            const abstand = (m: readonly number[]): number => Math.hypot(...m.map((v, i) => v - (se.mitte[i] ?? 0)));
            const e = b.einbauteile.filter((x) => x.name === se.name).sort((p, q) => abstand(p.mitte) - abstand(q.mitte))[0];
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
          for (const e of b.einbauteile) expect(bezuege(e.gruppe)).toContain(e.kurz);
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

  it('Bewehrung ist eine eigene Gruppe mit B-Nummern und standardmäßig aus', async () => {
    const modell = await ladeModell(new Uint8Array(readFileSync(join(ordner, 'mehrere-fertigteile-ifc4.ifc'))));
    const f = modell.fertigteile.find((x) => x.name === 'Fertigteil W1');
    if (!f) throw new Error('W1 fehlt');
    const b = bemasse(f);
    const staebe = b.einbauteile.filter((e) => e.gruppe === 'bewehrung');
    expect(staebe.map((e) => e.kurz)).toEqual(['B1', 'B2', 'B3']);
    expect(b.einbauteile.find((e) => e.name === 'Transportanker A1')?.gruppe).toBe('einbauteile');
    expect(b.massketten.filter((k) => k.achse === 'x').map((k) => k.art)).toEqual(['durchbrueche', 'einbauteile', 'bewehrung', 'gesamt']);
    const standard = waehleMasse(b, STANDARD_AUSWAHL);
    expect(standard.massketten.filter((k) => k.achse === 'x').map((k) => k.art)).toEqual(['durchbrueche', 'einbauteile', 'gesamt']);
    expect(standard.einbauteile.map((e) => e.kurz)).toEqual(['A1']);
  });

  it('Klick auf ein Teil: nur dieses Teil wird bemaßt, Außenmaß bleibt', async () => {
    const modell = await ladeModell(new Uint8Array(readFileSync(join(ordner, 'decke-einbauteile-ifc4.ifc'))));
    const f = modell.fertigteile[0];
    if (!f) throw new Error('Decke fehlt');
    const b = bemasse(f);
    const e2 = b.einbauteile.find((e) => e.kurz === 'E2');
    if (!e2) throw new Error('E2 fehlt');
    const nur = waehleMasse(b, { gruppen: STANDARD_AUSWAHL.gruppen, teilIds: new Set([e2.id]) });
    expect(nur.durchbrueche).toEqual([]);
    expect(nur.einbauteile.map((e) => e.kurz)).toEqual(['E2']);
    expect(nur.aussenmass).toEqual(b.aussenmass);
    const x = nur.massketten.filter((k) => k.achse === 'x');
    expect(x.map((k) => k.art)).toEqual(['einbauteile', 'gesamt']);
    expect(x[0]?.punkte).toEqual([{ wert: 0 }, { wert: 3000, bezug: 'E2' }, { wert: 6000 }]);
    // Mehrere Teile: auch aus verschiedenen Gruppen, alle anderen nicht.
    const schacht = b.durchbrueche.find((d) => d.name === 'Schacht');
    if (!schacht) throw new Error('Schacht fehlt');
    const zwei = waehleMasse(b, { gruppen: new Set(), teilIds: new Set([e2.id, schacht.id]) });
    expect(zwei.einbauteile.map((e) => e.kurz)).toEqual(['E2']);
    expect(zwei.durchbrueche.map((d) => d.name)).toEqual(['Schacht']);
    expect(zwei.massketten.filter((k) => k.achse === 'x').map((k) => k.art)).toEqual(['durchbrueche', 'einbauteile', 'gesamt']);
    // Ohne Gruppen bleibt nur das Gesamtmaß.
    const leer = waehleMasse(b, { gruppen: new Set() });
    expect(leer.massketten.map((k) => k.art)).toEqual(['gesamt', 'gesamt', 'gesamt']);
  });
});
