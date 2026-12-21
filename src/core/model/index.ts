/**
 * Fachliches Datenmodell. Reine Typen ohne Abhängigkeiten.
 * Begriffe: siehe docs/GLOSSARY.md. Alle Längen in Millimetern.
 */

/** Punkt oder Vektor in Millimetern. */
export interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/**
 * 4×4-Matrix, spaltenweise (wie three.js und web-ifc), Translation in Millimetern.
 * Bildet lokale Koordinaten in Weltkoordinaten ab.
 */
export type Matrix4 = readonly [
  number, number, number, number,
  number, number, number, number,
  number, number, number, number,
  number, number, number, number,
];

/** Dreiecksnetz in Weltkoordinaten (mm). `positions` = x,y,z je Ecke; `indices` = 3 je Dreieck. */
export interface Netz {
  readonly positions: Float32Array;
  readonly indices: Uint32Array;
}

/** Ein Element mit Geometrie aus der IFC-Datei. */
export interface Element {
  /** IFC-ExpressID, eindeutig innerhalb einer Datei. */
  readonly id: number;
  readonly ifcTyp: string;
  readonly name: string;
  readonly netz: Netz;
}

/** Durchbruch oder Aussparung; ob durchgehend, bestimmt die Bemaßung aus der Geometrie. */
export type Durchbruch = Element;

export type Einbauteil = Element;

export interface Fertigteil {
  readonly id: number;
  readonly name: string;
  /** Platzierung des Fertigteils; Grundlage für das Bauteil-Koordinatensystem. */
  readonly platzierung: Matrix4;
  readonly grundkoerper: Element;
  readonly durchbrueche: readonly Durchbruch[];
  readonly einbauteile: readonly Einbauteil[];
}

export interface Modell {
  readonly schema: string;
  readonly fertigteile: readonly Fertigteil[];
  /** Elemente mit Geometrie, die keinem Fertigteil zugeordnet sind (nur zur Anzeige). */
  readonly sonstige: readonly Element[];
}
