/**
 * Bemaßung: reine Funktionen auf dem Fachmodell (ADR-001).
 * Begriffe siehe docs/GLOSSARY.md. Alle Werte in mm, auf 1 mm gerundet.
 */
import type { Element, Fertigteil, Netz } from '../model';
import { huelle, type Punkt } from './huelle';

export type Achse = 'x' | 'y' | 'z';

/** Bauteil-Koordinatensystem in Weltkoordinaten. Ursprung = Bezugskante. */
export interface BauteilKoordinatensystem {
  readonly ursprung: Punkt;
  /** Einheitsvektoren der Achsen x (Länge), y (Breite), z (Höhe). */
  readonly x: Punkt;
  readonly y: Punkt;
  readonly z: Punkt;
}

export interface Aussenmass {
  readonly laenge: number;
  readonly breite: number;
  readonly hoehe: number;
}

export interface DurchbruchMass {
  readonly id: number;
  readonly name: string;
  /** Lage im Bauteil-Koordinatensystem, auf den Grundkörper begrenzt. */
  readonly min: Punkt;
  readonly max: Punkt;
  readonly groesse: Punkt;
  /** true = Durchbruch, false = Aussparung. */
  readonly durchgehend: boolean;
}

export interface EinbauteilMass {
  readonly id: number;
  readonly name: string;
  /** Mittelpunkt im Bauteil-Koordinatensystem. */
  readonly mitte: Punkt;
}

/** Maßkette entlang einer Achse, beginnend an der Bezugskante (0) und endend am Außenmaß. */
export interface Masskette {
  readonly achse: Achse;
  readonly punkte: readonly number[];
  readonly kettenmasse: readonly number[];
}

export interface Bemassung {
  readonly fertigteilId: number;
  readonly koordinatensystem: BauteilKoordinatensystem;
  readonly aussenmass: Aussenmass;
  readonly durchbrueche: readonly DurchbruchMass[];
  readonly einbauteile: readonly EinbauteilMass[];
  readonly massketten: readonly Masskette[];
}

const TOLERANZ_MM = 1;

export function bemasse(f: Fertigteil): Bemassung {
  const winkel = hauptrichtung(f);
  const dreh = (p: Punkt): Punkt => drehe(p, -winkel);

  // Hülle des Grundkörpers im gedrehten System bestimmt Ursprung (Bezugskante) und Außenmaß.
  const [gMin, gMax] = huelle(transformiert(f.grundkoerper.netz, dreh));
  const lokal = (p: Punkt): Punkt => {
    const q = dreh(p);
    return [q[0] - gMin[0], q[1] - gMin[1], q[2] - gMin[2]];
  };
  const aussen: Punkt = [gMax[0] - gMin[0], gMax[1] - gMin[1], gMax[2] - gMin[2]];

  const durchbrueche = f.durchbrueche.map((d): DurchbruchMass => {
    const [a, b] = huelleLokal(d, lokal);
    const min = rund([Math.max(a[0], 0), Math.max(a[1], 0), Math.max(a[2], 0)]);
    const max = rund([Math.min(b[0], aussen[0]), Math.min(b[1], aussen[1]), Math.min(b[2], aussen[2])]);
    const groesse: Punkt = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
    const durchgehend = [0, 1, 2].some((i) => Math.abs((groesse[i] ?? 0) - Math.round(aussen[i] ?? 0)) <= TOLERANZ_MM);
    return { id: d.id, name: d.name, min, max, groesse, durchgehend };
  });

  const einbauteile = f.einbauteile.map((e): EinbauteilMass => {
    const [a, b] = huelleLokal(e, lokal);
    return { id: e.id, name: e.name, mitte: rund([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]) };
  });

  const achsen: readonly Achse[] = ['x', 'y', 'z'];
  const massketten = achsen.map((achse, i): Masskette => {
    const ende = Math.round(aussen[i] ?? 0);
    const werte = [
      0, ende,
      ...durchbrueche.flatMap((d) => [d.min[i] ?? 0, d.max[i] ?? 0]),
      ...einbauteile.map((e) => e.mitte[i] ?? 0),
    ];
    const punkte = [...new Set(werte)].sort((a, b) => a - b);
    return { achse, punkte, kettenmasse: punkte.slice(1).map((p, k) => p - (punkte[k] ?? 0)) };
  });

  const ursprungWelt = drehe(gMin, winkel);
  return {
    fertigteilId: f.id,
    koordinatensystem: {
      ursprung: ursprungWelt,
      x: drehe([1, 0, 0], winkel),
      y: drehe([0, 1, 0], winkel),
      z: [0, 0, 1],
    },
    aussenmass: { laenge: Math.round(aussen[0]), breite: Math.round(aussen[1]), hoehe: Math.round(aussen[2]) },
    durchbrueche,
    einbauteile,
    massketten,
  };
}

/**
 * Drehwinkel (um z) des Bauteil-Koordinatensystems.
 * Kandidaten: Platzierung und Richtungen aller waagerechten Kanten des Grundkörpers.
 * Gewählt wird die Drehung mit der kleinsten Grundfläche der Hülle; x zeigt dann
 * entlang der längeren Seite und möglichst in Richtung der Platzierung.
 */
function hauptrichtung(f: Fertigteil): number {
  const p = f.platzierung;
  const platzWinkel = Math.atan2(p[1], p[0]);
  const kandidaten = new Set<number>([normiere(platzWinkel)]);
  const { positions: pos, indices: idx } = f.grundkoerper.netz;
  for (let t = 0; t + 2 < idx.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const a = idx[t + k] ?? 0, b = idx[t + ((k + 1) % 3)] ?? 0;
      const dx = (pos[b * 3] ?? 0) - (pos[a * 3] ?? 0);
      const dy = (pos[b * 3 + 1] ?? 0) - (pos[a * 3 + 1] ?? 0);
      const dz = (pos[b * 3 + 2] ?? 0) - (pos[a * 3 + 2] ?? 0);
      if (Math.hypot(dx, dy) > 10 && Math.abs(dz) < 1e-3 * Math.hypot(dx, dy)) kandidaten.add(normiere(Math.atan2(dy, dx)));
    }
  }

  let besterWinkel = 0, besteFlaeche = Infinity;
  for (const w of kandidaten) {
    const [a, b] = huelle(transformiert(f.grundkoerper.netz, (q) => drehe(q, -w)));
    const flaeche = (b[0] - a[0]) * (b[1] - a[1]);
    if (flaeche < besteFlaeche - 1) { besteFlaeche = flaeche; besterWinkel = w; }
  }

  // Unter den vier gleichwertigen Ausrichtungen: x entlang der längeren Seite, nahe der Platzierung.
  const [a, b] = huelle(transformiert(f.grundkoerper.netz, (q) => drehe(q, -besterWinkel)));
  let w = besterWinkel + ((b[1] - a[1]) > (b[0] - a[0]) + TOLERANZ_MM ? Math.PI / 2 : 0);
  if (Math.cos(w - platzWinkel) < 0) w += Math.PI;
  return w;
}

/** Winkel auf [0, π/2) reduzieren: Rechteck-Hüllen wiederholen sich alle 90°. */
function normiere(w: number): number {
  const v = ((w % (Math.PI / 2)) + Math.PI / 2) % (Math.PI / 2);
  return Math.round(v * 1e9) / 1e9;
}

function drehe(p: Punkt, w: number): Punkt {
  const c = Math.cos(w), s = Math.sin(w);
  return [c * p[0] - s * p[1], s * p[0] + c * p[1], p[2]];
}

function transformiert(netz: Netz, t: (p: Punkt) => Punkt): Netz {
  const src = netz.positions;
  const out = new Float32Array(src.length);
  for (let i = 0; i + 2 < src.length; i += 3) {
    const q = t([src[i] ?? 0, src[i + 1] ?? 0, src[i + 2] ?? 0]);
    out[i] = q[0]; out[i + 1] = q[1]; out[i + 2] = q[2];
  }
  return { positions: out, indices: netz.indices };
}

function huelleLokal(el: Element, lokal: (p: Punkt) => Punkt): [Punkt, Punkt] {
  return huelle(transformiert(el.netz, lokal));
}

function rund(p: Punkt): Punkt {
  // + 0 macht aus −0 eine 0.
  return [Math.round(p[0]) + 0, Math.round(p[1]) + 0, Math.round(p[2]) + 0];
}
