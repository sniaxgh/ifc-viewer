import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { huelle } from '../src/core/bemassung/huelle';
import { ladeModell } from '../src/core/ifc-import';

const ordner = join(import.meta.dirname, 'fixtures');

interface SollFertigteil {
  name: string;
  durchbrueche: { name: string }[];
  einbauteile: { name: string }[];
}
interface SollDatei {
  datei: string;
  schema: string;
  fertigteile: SollFertigteil[];
}
const soll = JSON.parse(readFileSync(join(ordner, 'sollmasse.json'), 'utf8')) as SollDatei[];

const lade = (datei: string) => ladeModell(new Uint8Array(readFileSync(join(ordner, datei))));

describe('IFC-Import', () => {
  for (const s of soll) {
    it(`${s.datei}: erkennt Fertigteile, Durchbrüche und Einbauteile`, async () => {
      const modell = await lade(s.datei);
      expect(modell.schema).toBe(s.schema);
      expect(modell.fertigteile.map((f) => f.name)).toEqual(s.fertigteile.map((f) => f.name));
      for (const [i, sf] of s.fertigteile.entries()) {
        const f = modell.fertigteile[i];
        expect(f?.durchbrueche.map((d) => d.name).sort()).toEqual(sf.durchbrueche.map((d) => d.name).sort());
        expect(f?.einbauteile.map((e) => e.name).sort()).toEqual(sf.einbauteile.map((e) => e.name).sort());
      }
      expect(modell.sonstige).toEqual([]);
    });
  }

  it('liefert Millimeter und Z-oben', async () => {
    const modell = await lade('decke-einbauteile-ifc4.ifc');
    const decke = modell.fertigteile[0];
    if (!decke) throw new Error('Decke fehlt');
    const [min, max] = huelle(decke.grundkoerper.netz);
    expect(min.map(Math.round)).toEqual([0, 0, 3000]);
    expect(max.map(Math.round)).toEqual([6000, 2400, 3200]);
    expect(decke.platzierung.slice(12, 15)).toEqual([0, 0, 3000]);
  });

  it('übernimmt Drehung und Lage der Platzierung', async () => {
    const modell = await lade('wand-gedreht-ifc4.ifc');
    const p = modell.fertigteile[0]?.platzierung;
    if (!p) throw new Error('Wand fehlt');
    expect(p[0]).toBeCloseTo(Math.cos(Math.PI / 6), 6);
    expect(p[1]).toBeCloseTo(Math.sin(Math.PI / 6), 6);
    expect(p.slice(12, 15)).toEqual([10000, 5000, 0]);
  });

  it('zieht Durchbrüche vom Grundkörper ab', async () => {
    const modell = await lade('wand-durchbruch-ifc4.ifc');
    const wand = modell.fertigteile[0]?.grundkoerper.netz;
    // Ein Quader hat höchstens 24 Ecken (4 je Fläche); mit Loch sind es deutlich mehr.
    expect((wand?.positions.length ?? 0) / 3).toBeGreaterThan(24);
  });
});
