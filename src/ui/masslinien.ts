import * as THREE from 'three';
import { type Achse, type Bemassung, type KettenArt } from '../core/bemassung';
import { planMass } from '../core/bemassung/format';

/** Farben wie im Werkplan: Durchbrüche blau, Einbauteile orange, Bewehrung grün, Gesamtmaß dunkelgrau. */
export const FARBEN: Record<KettenArt, string> = { durchbrueche: '#1d4ed8', einbauteile: '#b13a0a', bewehrung: '#15803d', gesamt: '#27272a' };
type P = readonly [number, number, number];

/** Wer bei Überdeckung sichtbar bleibt (siehe entwirren.ts): Gesamtmaß vor Teilmaß vor Kürzel. */
const PRIORITAET = { titel: 4, gesamt: 3, teilmass: 2, kuerzel: 1 } as const;

/**
 * Erzeugt Maßlinien und Maßzahlen für eine Bemaßung als three.js-Gruppe.
 * Je Achse zwei Linien: innen die Maßkette, außen das Gesamtmaß.
 */
export function masslinien(b: Bemassung): THREE.Group {
  const gruppe = new THREE.Group();
  const { laenge: L, breite: B, hoehe: H } = b.aussenmass;
  const abstand = Math.max(120, 0.06 * Math.max(L, B, H));
  const k = b.koordinatensystem;
  const welt = (p: P): THREE.Vector3 => new THREE.Vector3(
    k.ursprung[0] + k.x[0] * p[0] + k.y[0] * p[1] + k.z[0] * p[2],
    k.ursprung[1] + k.x[1] * p[0] + k.y[1] * p[1] + k.z[1] * p[2],
    k.ursprung[2] + k.x[2] * p[0] + k.y[2] * p[1] + k.z[2] * p[2],
  );

  // Lage der Maßlinien: Achse → (Punkt auf der Linie, Richtung nach außen).
  const lage: Record<Achse, { punkt: (t: number, ring: number) => P; aussen: P }> = {
    x: { punkt: (t, r) => [t, -abstand * r, 0], aussen: [0, -1, 0] },
    y: { punkt: (t, r) => [L + abstand * r, t, 0], aussen: [1, 0, 0] },
    z: { punkt: (t, r) => [-abstand * r, 0, t], aussen: [-1, 0, 0] },
  };

  const linien: Record<KettenArt, number[]> = { durchbrueche: [], einbauteile: [], bewehrung: [], gesamt: [] };
  const ringNr: Record<Achse, number> = { x: 0, y: 0, z: 0 };

  for (const kette of b.massketten) {
    const { punkt, aussen } = lage[kette.achse];
    // Ringe weiter auseinander, damit Kurzzeichen und Maßzahlen benachbarter Ketten sich nicht überdecken.
    const ring = 1 + 1.15 * ringNr[kette.achse]++;
    const farbe = FARBEN[kette.art];
    const strecke = (a: THREE.Vector3, c: THREE.Vector3): void => { linien[kette.art].push(a.x, a.y, a.z, c.x, c.y, c.z); };
    const raus = (p: P, faktor: number): P => [p[0] + aussen[0] * abstand * faktor, p[1] + aussen[1] * abstand * faktor, p[2] + aussen[2] * abstand * faktor];
    const werte = kette.punkte.map((p) => p.wert);
    const erster = werte[0] ?? 0, letzter = werte.at(-1) ?? 0;
    strecke(welt(punkt(erster, ring)), welt(punkt(letzter, ring)));
    // Name der Kette hinter dem Ende der Maßlinie, wie auf Fertigteilplänen („Transportanker“, „Gesamt“).
    const titel = beschriftung(kette.titel, abstand * 0.36, farbe);
    titel.userData['prioritaet'] = PRIORITAET.titel;
    titel.position.copy(welt(punkt(letzter + abstand * 0.3 + titel.scale.x / 2, ring)));
    gruppe.add(titel);

    for (const mp of kette.punkte) {
      const p = punkt(mp.wert, ring), q = punkt(mp.wert, 0);
      strecke(welt(q), welt(raus(p, 0.2)));
      const s = abstand * 0.12;
      strecke(welt([p[0] - s, p[1] - s, p[2] - s]), welt([p[0] + s, p[1] + s, p[2] + s]));
      if (mp.bezug !== undefined) {
        // Kurzzeichen des Teils innen an der Hilfslinie, zwischen Bauteil und Maßlinie.
        const marke = beschriftung(mp.bezug, abstand * 0.4, farbe, true);
        marke.userData['prioritaet'] = PRIORITAET.kuerzel;
        marke.position.copy(welt(raus(p, -0.45)));
        gruppe.add(marke);
      }
    }
    let versetzt = false;
    for (const [i, km] of kette.kettenmasse.entries()) {
      const a = werte[i] ?? 0, c = werte[i + 1] ?? 0;
      const m = punkt((a + c) / 2, ring);
      // Nur die Zahl: welches Teil gemeint ist, sagen Kettenname und Kürzel.
      const text = beschriftung(planMass(km.wert), abstand * 0.55, farbe);
      text.userData['prioritaet'] = kette.art === 'gesamt' ? PRIORITAET.gesamt : PRIORITAET.teilmass;
      // Passt die Zahl nicht zwischen die Striche, abwechselnd weiter nach außen rücken (wie im Werkplan).
      const eng = text.scale.x > Math.abs(c - a) * 0.9;
      text.position.copy(welt(raus(m, eng && versetzt ? 0.8 : 0.35)));
      versetzt = eng ? !versetzt : false;
      gruppe.add(text);
    }
  }

  for (const art of Object.keys(linien) as KettenArt[]) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(linien[art], 3));
    // Einbauteile gestrichelt, Bewehrung gepunktet: Ketten nicht nur über die Farbe unterscheidbar.
    const strich = art === 'einbauteile' ? { dashSize: abstand * 0.25, gapSize: abstand * 0.12 }
      : art === 'bewehrung' ? { dashSize: abstand * 0.06, gapSize: abstand * 0.08 } : undefined;
    const material = strich
      ? new THREE.LineDashedMaterial({ color: FARBEN[art], depthTest: false, ...strich })
      : new THREE.LineBasicMaterial({ color: FARBEN[art], depthTest: false });
    const segmente = new THREE.LineSegments(geo, material);
    segmente.computeLineDistances();
    gruppe.add(segmente);
  }
  gruppe.renderOrder = 10;
  return gruppe;
}
/** Maßzahl als Sprite, das immer zur Kamera zeigt und nicht verdeckt wird. */
function beschriftung(text: string, hoehe: number, farbe: string, marke = false): THREE.Sprite {
  const leinwand = document.createElement('canvas');
  const ctx = leinwand.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas 2D nicht verfügbar');
  const px = 48;
  ctx.font = `600 ${px}px -apple-system, "Segoe UI", sans-serif`;
  const breite = Math.ceil(ctx.measureText(text).width) + 16;
  leinwand.width = breite;
  leinwand.height = px + 12;
  ctx.font = `600 ${px}px -apple-system, "Segoe UI", sans-serif`;
  // Kurzzeichen als Marke mit farbigem Rand, Maßzahlen auf hellem Grund.
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.fillRect(0, 0, leinwand.width, leinwand.height);
  if (marke) {
    ctx.strokeStyle = farbe;
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, leinwand.width - 4, leinwand.height - 4);
  }
  ctx.fillStyle = farbe;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 8, leinwand.height / 2);
  const tex = pixelTextur(ctx, leinwand.width, leinwand.height);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false }));
  sprite.scale.set((hoehe * leinwand.width) / leinwand.height, hoehe, 1);
  sprite.renderOrder = 11;
  return sprite;
}

/**
 * Überträgt die Beschriftung als Pixeldaten statt als Canvas-Element.
 * Manche Android-WebViews (z. B. BlueStacks, einige GPU-Treiber) liefern beim direkten
 * Hochladen einer Canvas-Fläche in WebGL eine leere Textur, dann fehlen alle Maßzahlen.
 * Ohne Mipmaps, weil das Erzeugen bei sRGB-Texturen auf manchen Treibern ebenfalls scheitert.
 */
function pixelTextur(ctx: CanvasRenderingContext2D, breite: number, hoehe: number): THREE.DataTexture {
  const quelle = ctx.getImageData(0, 0, breite, hoehe).data;
  const zeile = breite * 4;
  const pixel = new Uint8Array(quelle.length);
  // WebGL zählt Zeilen von unten, Canvas von oben.
  for (let y = 0; y < hoehe; y++) pixel.set(quelle.subarray(y * zeile, (y + 1) * zeile), (hoehe - 1 - y) * zeile);
  const tex = new THREE.DataTexture(pixel, breite, hoehe, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/** Gibt Geometrien, Materialien und Texturen einer Maßlinien-Gruppe frei. */
export function entsorgeMasslinien(gruppe: THREE.Object3D): void {
  for (const o of gruppe.children) {
    if (o instanceof THREE.Sprite) {
      const mat = o.material;
      mat.map?.dispose();
      mat.dispose();
    } else if (o instanceof THREE.LineSegments) {
      const l = o as THREE.LineSegments<THREE.BufferGeometry, THREE.Material>;
      l.geometry.dispose();
      l.material.dispose();
    }
  }
}
