import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ordner = join(import.meta.dirname, 'fixtures');

interface SollFertigteil {
  name: string;
  aussenmass: [number, number, number];
}
interface SollDatei {
  datei: string;
  schema: string;
  fertigteile: SollFertigteil[];
}

describe('Test-Fixtures', () => {
  const soll = JSON.parse(readFileSync(join(ordner, 'sollmasse.json'), 'utf8')) as SollDatei[];

  it('jede Sollmaß-Datei hat eine IFC-Datei und umgekehrt', () => {
    const ifcDateien = readdirSync(ordner).filter((d) => d.endsWith('.ifc')).sort();
    expect(soll.map((s) => s.datei).sort()).toEqual(ifcDateien);
  });

  it('IFC-Kopf passt zum angegebenen Schema', () => {
    for (const s of soll) {
      const kopf = readFileSync(join(ordner, s.datei), 'utf8').slice(0, 2000);
      expect(kopf).toContain(`FILE_SCHEMA(('${s.schema}'))`);
    }
  });
});
