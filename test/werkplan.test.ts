import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { bemasse } from '../src/core/bemassung';
import { ladeModell } from '../src/core/ifc-import';
import { werkplan } from '../src/core/werkplan';

const ordner = join(import.meta.dirname, 'fixtures');
const kopf = { datei: 'test.ifc', datum: '21.12.2026' };

async function plan(datei: string) {
  const modell = await ladeModell(new Uint8Array(readFileSync(join(ordner, datei))));
  const f = modell.fertigteile[0];
  if (!f) throw new Error('kein Fertigteil');
  return { f, wp: werkplan(f, bemasse(f), kopf) };
}

const zahlen = (svg: string): string[] => [...svg.matchAll(/<text[^>]*>(\d+)<\/text>/g)].map((m) => m[1] ?? '');

describe('Werkplan', () => {
  it('enthält drei Ansichten, Maßketten und Gesamtmaße der Wand', async () => {
    const { wp } = await plan('wand-durchbruch-ifc4.ifc');
    expect(wp.svg.match(/class="ansicht"/g)).toHaveLength(3);
    const z = zahlen(wp.svg);
    // Kette in x: 800 700 1000 700 800, Gesamt 4000; z-Gesamt 2800; y-Gesamt 200.
    for (const w of ['800', '700', '1000', '4000', '2800', '200']) expect(z).toContain(w);
    expect(wp.svg).toContain('Transportanker A1: 800 / 100 / 2750');
  });

  it('wählt einen Normmaßstab, bei dem alles aufs A3-Blatt passt', async () => {
    const { wp } = await plan('decke-einbauteile-ifc4.ifc');
    expect([20, 25, 50]).toContain(wp.massstab);
    expect(wp.svg).toContain(`1:${wp.massstab}`);
    for (const m of wp.svg.matchAll(/ (?:x|x1|x2)="(-?[\d.]+)"/g)) {
      const x = Number(m[1]);
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(420);
    }
  });

  it('kennzeichnet Aussparungen und escaped Namen aus der IFC-Datei', async () => {
    const { f } = await plan('decke-einbauteile-ifc4.ifc');
    const b = bemasse(f);
    const wp = werkplan({ ...f, name: 'D1 <script>&' }, b, kopf);
    expect(wp.svg).toContain('Aussparung: Aussparung 300 × 300 × 100');
    expect(wp.svg).toContain('D1 &lt;script&gt;&amp;');
    expect(wp.svg).not.toContain('<script>');
  });
});
