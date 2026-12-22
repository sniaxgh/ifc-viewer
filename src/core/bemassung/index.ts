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
  /** Kurzzeichen für Maßketten und Pläne, z. B. „Fenster“ oder „D1“. */
  readonly kurz: string;
  /** Lage im Bauteil-Koordinatensystem, auf den Grundkörper begrenzt. */
  readonly min: Punkt;
  readonly max: Punkt;
  readonly groesse: Punkt;
  /** true = Durchbruch, false = Aussparung. */
  readonly durchgehend: boolean;
}

/** Gruppen von Teilen, die getrennt bemaßt und ein- oder ausgeblendet werden können. */
export type TeilGruppe = 'durchbrueche' | 'einbauteile' | 'bewehrung';

export interface EinbauteilMass {
  readonly id: number;
  readonly name: string;
  /** Bewehrung (Stäbe, Matten, Spannglieder) oder sonstiges Einbauteil. */
  readonly gruppe: 'einbauteile' | 'bewehrung';
  /** Art des Teils für die eigene Maßkette, z. B. „Transportanker“ oder „Elektrodose“. */
  readonly kategorie: string;
  /** Kurzzeichen für Maßketten und Pläne, z. B. „A1“ oder „E3“. */
  readonly kurz: string;
  /** Mittelpunkt im Bauteil-Koordinatensystem. */
  readonly mitte: Punkt;
}

/**
 * Wofür eine Maßkette steht. Jede Kette bezieht sich auf genau eine Art von Teilen,
 * damit man beim Lesen nicht raten muss, welches Maß zu welchem Teil gehört.
 */
export type KettenArt = TeilGruppe | 'gesamt';

export const KETTEN_TITEL: Record<KettenArt, string> = {
  durchbrueche: 'Durchbrüche',
  einbauteile: 'Einbauteile',
  bewehrung: 'Bewehrung',
  gesamt: 'Gesamt',
};

/** IFC-Klassen, die als Bewehrung gelten (IFC2x3 und IFC4). */
const BEWEHRUNG = new Set(['IFCREINFORCINGBAR', 'IFCREINFORCINGMESH', 'IFCREINFORCINGELEMENT', 'IFCTENDON', 'IFCTENDONANCHOR', 'IFCTENDONCONDUIT']);

export function istBewehrung(ifcTyp: string): boolean {
  return BEWEHRUNG.has(ifcTyp.toUpperCase());
}

/**
 * Welche Maße gezeigt werden. Mit `teilIds` werden nur diese Teile bemaßt (Teile anklicken),
 * sonst alle Teile der gewählten Gruppen. Außenmaße stehen immer da.
 */
export interface MassAuswahl {
  readonly gruppen: ReadonlySet<TeilGruppe>;
  readonly teilIds?: ReadonlySet<number>;
}

/** Standard: Bewehrung aus, weil Stäbe sonst die Maße der Einbauteile überdecken. */
export const STANDARD_AUSWAHL: MassAuswahl = { gruppen: new Set<TeilGruppe>(['durchbrueche', 'einbauteile']) };

/** Ein Punkt einer Maßkette; `bezug` nennt das Teil, dessen Lage er markiert (Kurzzeichen). */
export interface Masspunkt {
  readonly wert: number;
  readonly bezug?: string;
}

/** Ein Abschnitt einer Maßkette; `bezug` nennt das Teil, dessen Größe er angibt. */
export interface Kettenmass {
  readonly wert: number;
  readonly bezug?: string;
}

/** Maßkette entlang einer Achse, von der Bezugskante (0) bis zum Außenmaß. */
export interface Masskette {
  readonly achse: Achse;
  readonly art: KettenArt;
  /** Name der Kette, steht am Ende der Maßlinie: „Durchbrüche“, „Transportanker“, „Gesamt“ … */
  readonly titel: string;
  readonly punkte: readonly Masspunkt[];
  readonly kettenmasse: readonly Kettenmass[];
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
    return { id: d.id, name: d.name, kurz: '', min, max, groesse, durchgehend };
  }).map((d, i) => ({ ...d, kurz: kurzzeichen(d.name, 'D', i) }));

  const zaehler = { einbauteile: 0, bewehrung: 0 };
  const einbauteile = f.einbauteile.map((e): EinbauteilMass => {
    const [a, b] = huelleLokal(e, lokal);
    const gruppe = istBewehrung(e.ifcTyp) ? 'bewehrung' : 'einbauteile';
    const index = zaehler[gruppe]++;
    // Bewehrung heißt oft nur „d 8“: als Kurzzeichen taugt das nicht, weil viele Stäbe gleich heißen.
    const kurz = gruppe === 'bewehrung' ? positionsnummer(e.name) ?? `B${index + 1}` : kurzzeichen(e.name, 'E', index);
    return { id: e.id, name: e.name, gruppe, kategorie: gruppe === 'bewehrung' ? 'Bewehrung' : kategorie(e), kurz, mitte: rund([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]) };
  });

  const aussenmass = { laenge: Math.round(aussen[0]), breite: Math.round(aussen[1]), hoehe: Math.round(aussen[2]) };
  const massketten = ketten(aussenmass, durchbrueche, einbauteile);

  const ursprungWelt = drehe(gMin, winkel);
  return {
    fertigteilId: f.id,
    koordinatensystem: {
      ursprung: ursprungWelt,
      x: drehe([1, 0, 0], winkel),
      y: drehe([0, 1, 0], winkel),
      z: [0, 0, 1],
    },
    aussenmass,
    durchbrueche,
    einbauteile,
    massketten,
  };
}

/**
 * Bemaßung nur für die gewählten Teile: Listen und Maßketten enthalten nur diese.
 * Das Außenmaß bleibt immer stehen.
 */
export function waehleMasse(b: Bemassung, auswahl: MassAuswahl): Bemassung {
  const zeigen = (id: number, gruppe: TeilGruppe): boolean =>
    auswahl.teilIds !== undefined && auswahl.teilIds.size > 0 ? auswahl.teilIds.has(id) : auswahl.gruppen.has(gruppe);
  const durchbrueche = b.durchbrueche.filter((d) => zeigen(d.id, 'durchbrueche'));
  const einbauteile = b.einbauteile.filter((e) => zeigen(e.id, e.gruppe));
  return { ...b, durchbrueche, einbauteile, massketten: ketten(b.aussenmass, durchbrueche, einbauteile) };
}

/** Je Achse: Durchbrüche, Einbauteile, Bewehrung (nur wenn vorhanden), dann Gesamt. */
function ketten(aussen: Aussenmass, durchbrueche: readonly DurchbruchMass[], einbauteile: readonly EinbauteilMass[]): Masskette[] {
  const achsen: readonly Achse[] = ['x', 'y', 'z'];
  const enden = [aussen.laenge, aussen.breite, aussen.hoehe];
  return achsen.flatMap((achse, i): Masskette[] => {
    const ende = enden[i] ?? 0;
    const liste: Masskette[] = [];
    if (durchbrueche.length > 0) {
      // Abschnitte zwischen min und max eines Durchbruchs tragen dessen Kurzzeichen.
      const spannen = durchbrueche.map((d) => ({ von: d.min[i] ?? 0, bis: d.max[i] ?? 0, bezug: d.kurz }));
      // Kürzel am Anfang jeder Öffnung, damit man am Bauteil sieht, welche gemeint ist.
      liste.push(kette(achse, 'durchbrueche', KETTEN_TITEL.durchbrueche, ende, spannen.flatMap((sp) => [{ wert: sp.von, bezug: sp.bezug }, { wert: sp.bis }]), spannen));
    }
    // Je Art von Einbauteil eine eigene Kette (wie auf Fertigteilplänen), Bewehrung danach.
    for (const gruppe of ['einbauteile', 'bewehrung'] as const) {
      const teile = einbauteile.filter((e) => e.gruppe === gruppe);
      for (const kat of [...new Set(teile.map((e) => e.kategorie))]) {
        const eigene = teile.filter((e) => e.kategorie === kat);
        liste.push(kette(achse, gruppe, kat, ende, eigene.map((e) => ({ wert: e.mitte[i] ?? 0, bezug: e.kurz })), []));
      }
    }
    liste.push(kette(achse, 'gesamt', KETTEN_TITEL.gesamt, ende, [], []));
    return liste;
  });
}

/** Baut eine Kette von 0 bis `ende`; gleiche Werte werden zusammengefasst, ihre Bezüge verbunden. */
function kette(
  achse: Achse, art: KettenArt, titel: string, ende: number,
  innen: readonly Masspunkt[], spannen: readonly { von: number; bis: number; bezug: string }[],
): Masskette {
  const nachWert = new Map<number, Set<string>>([[0, new Set()], [ende, new Set()]]);
  for (const p of innen) {
    const menge = nachWert.get(p.wert) ?? new Set<string>();
    if (p.bezug !== undefined) menge.add(p.bezug);
    nachWert.set(p.wert, menge);
  }
  const punkte: Masspunkt[] = [...nachWert.entries()].sort(([a], [b]) => a - b).map(([wert, bezuege]) =>
    bezuege.size > 0 ? { wert, bezug: [...bezuege].join(', ') } : { wert });
  const kettenmasse = punkte.slice(1).map((p, k): Kettenmass => {
    const von = punkte[k]?.wert ?? 0;
    const treffer = spannen.filter((sp) => sp.von === von && sp.bis === p.wert).map((sp) => sp.bezug);
    return treffer.length > 0 ? { wert: p.wert - von, bezug: treffer.join(', ') } : { wert: p.wert - von };
  });
  return { achse, art, titel, punkte, kettenmasse };
}

/**
 * Kurzzeichen eines Teils: endet der Name auf ein Zeichen wie „A1“ oder „E12“, dieses;
 * ist der Name kurz (bis 10 Zeichen), der Name; sonst Präfix + laufende Nummer.
 */
export function kurzzeichen(name: string, praefix: string, index: number): string {
  const nummer = positionsnummer(name);
  if (nummer !== undefined) return nummer;
  if (name.length > 0 && name.length <= 10) return name;
  return `${praefix}${index + 1}`;
}

/**
 * Art eines Einbauteils aus dem Namen ohne Positionsnummer: „Transportanker A1“ → „Transportanker“.
 * Ohne brauchbaren Namen die IFC-Klasse („DiscreteAccessory“).
 */
function kategorie(e: Element): string {
  const woerter = e.name.trim().split(/\s+/);
  while (woerter.length > 1 && /^([A-Za-z]{1,3}\d{1,4}|\d+|#\d+)$/.test(woerter.at(-1) ?? '')) woerter.pop();
  const name = woerter.join(' ');
  if (name.length > 0 && !/^#\d+$/.test(name) && positionsnummer(name) === undefined) return name;
  return e.ifcTyp.replace(/^IFC/i, '').toLowerCase().replace(/^./, (c) => c.toUpperCase());
}

/** Positionsnummer am Namensende wie „A1“ oder „E12“, sonst undefined. */
function positionsnummer(name: string): string | undefined {
  const letztes = name.trim().split(/\s+/).at(-1) ?? '';
  return /^[A-Za-z]{1,3}\d{1,4}$/.test(letztes) ? letztes : undefined;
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
