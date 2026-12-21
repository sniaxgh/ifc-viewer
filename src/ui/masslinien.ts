import * as THREE from 'three';
import type { Achse, Bemassung } from '../core/bemassung';

const FARBE = 0x1d4ed8;
type P = readonly [number, number, number];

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
  const gesamt: Record<Achse, number> = { x: L, y: B, z: H };

  const linien: number[] = [];
  const strecke = (a: THREE.Vector3, c: THREE.Vector3): void => { linien.push(a.x, a.y, a.z, c.x, c.y, c.z); };

  for (const kette of b.massketten) {
    const { punkt, aussen } = lage[kette.achse];
    const ringe: { ring: number; punkte: readonly number[] }[] = [{ ring: 2, punkte: [0, gesamt[kette.achse]] }];
    if (kette.punkte.length > 2) ringe.unshift({ ring: 1, punkte: kette.punkte });
    for (const { ring, punkte } of ringe) {
      const erster = punkte[0] ?? 0, letzter = punkte.at(-1) ?? 0;
      strecke(welt(punkt(erster, ring)), welt(punkt(letzter, ring)));
      for (const t of punkte) {
        // Hilfslinie vom Bauteil bis knapp über die Maßlinie, plus Schrägstrich als Begrenzung.
        const p = punkt(t, ring), q = punkt(t, 0);
        const ueber: P = [p[0] + aussen[0] * abstand * 0.2, p[1] + aussen[1] * abstand * 0.2, p[2] + aussen[2] * abstand * 0.2];
        strecke(welt(q), welt(ueber));
        const s = abstand * 0.12;
        strecke(welt([p[0] - s, p[1] - s, p[2] - s]), welt([p[0] + s, p[1] + s, p[2] + s]));
      }
      for (let i = 1; i < punkte.length; i++) {
        const a = punkte[i - 1] ?? 0, c = punkte[i] ?? 0;
        const m = punkt((a + c) / 2, ring);
        const text = beschriftung(String(c - a), abstand * 0.45);
        text.position.copy(welt([m[0] + aussen[0] * abstand * 0.35, m[1] + aussen[1] * abstand * 0.35, m[2] + aussen[2] * abstand * 0.35]));
        gruppe.add(text);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(linien, 3));
  gruppe.add(new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: FARBE, depthTest: false })));
  gruppe.renderOrder = 10;
  return gruppe;
}

/** Maßzahl als Sprite, das immer zur Kamera zeigt und nicht verdeckt wird. */
function beschriftung(text: string, hoehe: number): THREE.Sprite {
  const leinwand = document.createElement('canvas');
  const ctx = leinwand.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D nicht verfügbar');
  const px = 48;
  ctx.font = `600 ${px}px -apple-system, "Segoe UI", sans-serif`;
  const breite = Math.ceil(ctx.measureText(text).width) + 16;
  leinwand.width = breite;
  leinwand.height = px + 12;
  ctx.font = `600 ${px}px -apple-system, "Segoe UI", sans-serif`;
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillRect(0, 0, leinwand.width, leinwand.height);
  ctx.fillStyle = '#1d4ed8';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 8, leinwand.height / 2);
  const tex = new THREE.CanvasTexture(leinwand);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false }));
  sprite.scale.set((hoehe * leinwand.width) / leinwand.height, hoehe, 1);
  sprite.renderOrder = 11;
  return sprite;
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
