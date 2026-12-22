import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { bemasse, waehleMasse } from '../src/core/bemassung';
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
    // x: Durchbrüche 1500 · 1000 Fenster · 1500, Einbauteile 800 · 2400 · 800, Gesamt 4000; z 2800; y 200.
    for (const w of ['1500', '800', '2400', '4000', '2800', '200']) expect(z).toContain(w);
    expect(wp.svg).toContain('A1 = Transportanker A1: 800 / 100 / 2750');
    expect(wp.svg).toContain('1000 Fenster');
    expect(wp.svg.match(/class="kette" data-art="einbauteile"/g)?.length).toBeGreaterThan(0);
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
    // Für Screenreader: SVG als Bild mit Titel und Beschreibung.
    expect(wp.svg).toContain('role="img"');
    expect(wp.svg).toContain('<title id="wp-titel">Werkplan D1 &lt;script&gt;&amp;</title>');
  });

  it('Listen stehen unter allen Maßketten der Seitenansicht, auch mit Bewehrung', async () => {
    const modell = await ladeModell(new Uint8Array(readFileSync(join(ordner, 'mehrere-fertigteile-ifc4.ifc'))));
    const f = modell.fertigteile.find((x) => x.name === 'Fertigteil W1');
    if (!f) throw new Error('W1 fehlt');
    const alles = waehleMasse(bemasse(f), { gruppen: new Set(['durchbrueche', 'einbauteile', 'bewehrung']) });
    const { svg } = werkplan(f, alles, kopf);
    const listenY = Number(/<g class="listen"><text x="[\d.]+" y="([\d.]+)"/.exec(svg)?.[1]);
    const listenX = Number(/<g class="listen"><text x="([\d.]+)"/.exec(svg)?.[1]);
    // Waagerechte Maßlinien rechts (Seitenansicht): alle oberhalb der Listen.
    const masse = svg.slice(svg.indexOf('<g class="masse">'), svg.indexOf('<g class="schriftfeld">'));
    const linienY = [...masse.matchAll(/<line x1="([\d.]+)" y1="([\d.]+)" x2="[\d.]+" y2="([\d.]+)"/g)]
      .filter((m) => Number(m[1]) >= listenX - 1 && m[2] === m[3]).map((m) => Number(m[2]));
    expect(linienY.length).toBeGreaterThan(0);
    expect(listenY).toBeGreaterThan(Math.max(...linienY) + 3);
    expect(svg).toContain('Bewehrung (Mitte x, y, z ab Bezugskante)');
  });
});
