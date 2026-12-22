/**
 * Werkplan: 2D-Blatt (A3 quer) pro Fertigteil als SVG-Text.
 * Reine Funktionen ohne DOM, damit sie testbar sind; PDF-Export liegt in ui/.
 * Papiermaße in mm, Bauteilmaße in mm.
 */
import { KETTEN_TITEL, type Achse, type Bemassung, type BauteilKoordinatensystem, type KettenArt, type Masskette } from '../bemassung';
import { planMass } from '../bemassung/format';
import { huelle, type Punkt } from '../bemassung/huelle';
import type { Fertigteil, Netz } from '../model';

export const BLATT = { breite: 420, hoehe: 297, rand: 12 } as const;
const MASSSTAEBE = [1, 2, 5, 10, 15, 20, 25, 50, 75, 100, 200] as const;
const SCHRIFT = 2.8;
/** Farben wie im 3D-Viewer: Durchbrüche blau, Einbauteile orange, Gesamtmaß schwarz. */
const FARBEN: Record<KettenArt, string> = { durchbrueche: '#1d4ed8', einbauteile: '#b13a0a', bewehrung: '#15803d', gesamt: '#18181b' };
/** Strichart je Kette: unterscheidbar auch ohne Farbe (Schwarzweißdruck, Farbsehschwäche). */
const STRICH: Record<KettenArt, string> = { durchbrueche: '', einbauteile: ' stroke-dasharray="2 1"', bewehrung: ' stroke-dasharray="0.6 0.8"', gesamt: '' };
/** Abstand der Maßlinien vom Bauteil bzw. untereinander, auf Papier (mm). */
const MASS_ABSTAND = 8;
const KOPF_HOEHE = 28;

export interface Werkplan {
  readonly svg: string;
  /** Maßstab als Nenner, z. B. 20 für 1:20. */
  readonly massstab: number;
}

export interface WerkplanKopf {
  readonly datei: string;
  readonly datum: string;
}

type Ansicht = 'vorne' | 'oben' | 'seite';
/** Welche lokalen Achsen eine Ansicht horizontal/vertikal zeigt (Index 0=x, 1=y, 2=z). */
const ACHSEN: Record<Ansicht, readonly [number, number]> = { vorne: [0, 2], oben: [0, 1], seite: [1, 2] };
const TITEL: Record<Ansicht, string> = { vorne: 'Ansicht', oben: 'Draufsicht', seite: 'Seitenansicht' };

export function werkplan(f: Fertigteil, b: Bemassung, kopf: WerkplanKopf): Werkplan {
  const L = b.aussenmass.laenge, B = b.aussenmass.breite, H = b.aussenmass.hoehe;
  const lokal = zuLokal(b.koordinatensystem);
  const kanten = kantenLokal(f.grundkoerper.netz, lokal);
  // Nur die bemaßten Teile zeichnen (Maßauswahl), in der Farbe ihrer Gruppe.
  const gezeigt = new Map(b.einbauteile.map((e) => [e.id, e.gruppe]));
  const einbauteile = f.einbauteile.flatMap((e) => {
    const gruppe = gezeigt.get(e.id);
    return gruppe === undefined ? [] : [{ gruppe, huelle: huelle(transformiert(e.netz, lokal)) }];
  });

  // Platz für Maßlinien: zwei Ringe auf jeder bemaßten Seite plus Ansichtstitel.
  // Platz für alle Maßketten einer Seite (Durchbrüche, Einbauteile, Bewehrung, Gesamt) plus Titel.
  const ringAnzahl = Math.max(1, ...(['x', 'y', 'z'] as const).map((a) => b.massketten.filter((k) => k.achse === a).length));
  const zusatz = ringAnzahl * MASS_ABSTAND + 12;
  // Verfügbare Zeichenfläche für (L + B) waagerecht und (H + B) senkrecht, abzüglich Maßlinien und Abstände.
  const frei = {
    waagerecht: BLATT.breite - 2 * BLATT.rand - 2 * zusatz - 6,
    senkrecht: BLATT.hoehe - 2 * BLATT.rand - KOPF_HOEHE - 10 - zusatz - 6 - 2 * MASS_ABSTAND - 4,
  };
  const massstab = MASSSTAEBE.find((s) => (L + B) / s <= frei.waagerecht && (H + B) / s <= frei.senkrecht) ?? MASSSTAEBE.at(-1) ?? 200;
  const m = 1 / massstab;

  // Anordnung (Projektionsmethode 1): Ansicht oben links, Draufsicht darunter, Seitenansicht rechts daneben.
  const x0 = BLATT.rand + zusatz;
  const yVorneOben = BLATT.rand + 10;
  const ursprung: Record<Ansicht, { x: number; y: number }> = {
    vorne: { x: x0, y: yVorneOben + H * m },
    oben: { x: x0, y: yVorneOben + H * m + zusatz + 6 },
    seite: { x: x0 + L * m + zusatz + 6, y: yVorneOben + H * m },
  };
  // Papierkoordinaten: horizontal nach rechts; vertikal: vorne/seite z nach oben, oben y nach unten.
  const papier = (a: Ansicht, p: Punkt): [number, number] => {
    const [h, v] = ACHSEN[a];
    const o = ursprung[a];
    const pv = p[v] ?? 0;
    return [o.x + (p[h] ?? 0) * m, a === 'oben' ? o.y + pv * m : o.y - pv * m];
  };

  const teile: string[] = [];
  for (const a of ['vorne', 'oben', 'seite'] as const) {
    teile.push(`<g class="ansicht" data-ansicht="${a}">`);
    const [sichtbar, verdeckt] = teileKanten(a, kanten, [L, B, H]);
    const pfad = (liste: [Punkt, Punkt][]): string[] => dedupe(liste.map(([p, q]) => {
      const [x1, y1] = papier(a, p), [x2, y2] = papier(a, q);
      return `M${f2(x1)} ${f2(y1)}L${f2(x2)} ${f2(y2)}`;
    }));
    const sichtbarePfade = pfad(sichtbar);
    const schonDa = new Set(sichtbarePfade.map(schluesselLinie));
    const verdecktePfade = pfad(verdeckt).filter((l) => !schonDa.has(schluesselLinie(l)));
    teile.push(`<path d="${sichtbarePfade.join('')}" fill="none" stroke="#000" stroke-width="0.35" stroke-linecap="round"/>`);
    if (verdecktePfade.length > 0) teile.push(`<path class="verdeckt" d="${verdecktePfade.join('')}" fill="none" stroke="#000" stroke-width="0.18" stroke-dasharray="1.5 1"/>`);
    for (const e of einbauteile) {
      const [p1, p2] = [papier(a, e.huelle[0]), papier(a, e.huelle[1])];
      const x = Math.min(p1[0], p2[0]), y = Math.min(p1[1], p2[1]);
      teile.push(`<rect x="${f2(x)}" y="${f2(y)}" width="${f2(Math.abs(p2[0] - p1[0]))}" height="${f2(Math.abs(p2[1] - p1[1]))}" fill="none" stroke="${FARBEN[e.gruppe]}" stroke-width="0.3" stroke-dasharray="1 0.6"/>`);
    }
    const titelY = a === 'oben' ? ursprung.oben.y - 4 : yVorneOben - 4;
    teile.push(text(ursprung[a].x, titelY, TITEL[a], 3.5, 'start', 'bold'));
    teile.push('</g>');
  }

  // Maßketten: Ansicht unten (x), links (z); Draufsicht links (y); Seitenansicht unten (y).
  // Jede Kette bezieht sich auf eine Art von Teilen, trägt deren Farbe und einen Titel;
  // Kurzzeichen an den Hilfslinien sagen, welches Teil gemeint ist.
  const massGruppe: string[] = ['<g class="masse">'];
  const bemasseKette = (a: Ansicht, k: Masskette, richtung: 'h' | 'v', lage: number, zumBauteil: 1 | -1): void => {
    // lage: Papierkoordinate der Maßlinie (y bei waagerecht, x bei senkrecht);
    // zumBauteil: Vorzeichen der Richtung von der Maßlinie zum Bauteil.
    const achse = ({ x: 0, y: 1, z: 2 } as const)[k.achse];
    const farbe = FARBEN[k.art];
    const pos = (t: number): number => {
      const p: Punkt = [0, 0, 0];
      p[achse] = t;
      const [x, y] = papier(a, p);
      return richtung === 'h' ? x : y;
    };
    const werte = k.punkte.map((p) => p.wert);
    const anf = pos(werte[0] ?? 0), end = pos(werte.at(-1) ?? 0);
    const teil: string[] = [`<g class="kette" data-art="${k.art}" stroke="${farbe}" fill="${farbe}">`];
    const strich = STRICH[k.art];
    teil.push((richtung === 'h' ? linie(anf, lage, end, lage) : linie(lage, anf, lage, end)).replace('/>', `${strich}/>`));
    // Name jeder Kette: waagerecht links vor der Linie, senkrecht hinter dem Ende (gedreht).
    if (richtung === 'h') teil.push(text(Math.min(anf, end) - 2, lage + 1, k.titel, 2.2, 'end', 'bold'));
    else teil.push(end < anf
      ? text(lage + 0.8, end - 2, k.titel, 2.2, 'start', 'bold', -90)
      : text(lage + 0.8, end + 2, k.titel, 2.2, 'end', 'bold', -90));
    for (const mp of k.punkte) {
      const s = pos(mp.wert);
      teil.push(richtung === 'h' ? linie(s - 0.9, lage + 0.9, s + 0.9, lage - 0.9) : linie(lage - 0.9, s + 0.9, lage + 0.9, s - 0.9));
      if (mp.bezug !== undefined) {
        // Kurzzeichen auf der Bauteilseite der Maßlinie, direkt an der Hilfslinie.
        teil.push(richtung === 'h'
          ? text(s, lage + zumBauteil * 3.4, mp.bezug, 2.2, 'middle', 'bold')
          : text(lage + zumBauteil * 3.4, s, mp.bezug, 2.2, 'middle', 'bold', -90));
      }
    }
    let versatz = false;
    for (const [i, km] of k.kettenmasse.entries()) {
      const p1 = pos(werte[i] ?? 0), p2 = pos(werte[i + 1] ?? 0);
      const inhalt = planMass(km.wert);
      const mitte = (p1 + p2) / 2;
      // Passt die Zahl nicht zwischen die Striche, abwechselnd weiter nach außen rücken.
      const eng = Math.abs(p2 - p1) < inhalt.length * SCHRIFT * 0.6 + 1;
      const abstand = eng && versatz ? 1 + SCHRIFT * 1.2 : 1;
      versatz = eng ? !versatz : false;
      teil.push(richtung === 'h'
        ? text(mitte, lage - abstand, inhalt, SCHRIFT, 'middle')
        : text(lage - abstand, mitte, inhalt, SCHRIFT, 'middle', 'normal', -90));
    }
    teil.push('</g>');
    massGruppe.push(...teil);
  };

  const vU = ursprung.vorne, oU = ursprung.oben, sU = ursprung.seite;
  const kettenFuer = (achse: Achse): Masskette[] => b.massketten.filter((k) => k.achse === achse);
  kettenFuer('x').forEach((k, i) => { bemasseKette('vorne', k, 'h', vU.y + MASS_ABSTAND * (i + 1), -1); });
  kettenFuer('z').forEach((k, i) => { bemasseKette('vorne', k, 'v', vU.x - MASS_ABSTAND * (i + 1), 1); });
  kettenFuer('y').forEach((k, i) => { bemasseKette('oben', k, 'v', oU.x - MASS_ABSTAND * (i + 1), 1); });
  kettenFuer('y').forEach((k, i) => { bemasseKette('seite', k, 'h', sU.y + MASS_ABSTAND * (i + 1), -1); });
  massGruppe.push('</g>');
  teile.push(...massGruppe);

  teile.push(schriftfeld(f, b, kopf, massstab));
  teile.push(legende(BLATT.rand, BLATT.hoehe - BLATT.rand / 2 - 3, new Set(b.massketten.map((k) => k.art))));
  // Listen unter der letzten Maßkette der Seitenansicht, egal wie viele Ketten es sind.
  teile.push(einbauteilListe(b, sU.x, sU.y + kettenFuer('y').length * MASS_ABSTAND + 6));

  const beschreibung = `Ansicht, Draufsicht und Seitenansicht im Maßstab 1:${massstab}. Außenmaß ${L} × ${B} × ${H} mm, `
    + `${b.durchbrueche.length} Durchbrüche, ${b.einbauteile.length} Einbauteile. Alle Maße auch in den Listen auf dem Blatt.`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${BLATT.breite}mm" height="${BLATT.hoehe}mm" viewBox="0 0 ${BLATT.breite} ${BLATT.hoehe}" font-family="Helvetica, Arial, sans-serif" role="img" aria-labelledby="wp-titel wp-beschreibung" lang="de">`
    + `<title id="wp-titel">Werkplan ${escape(f.name)}</title><desc id="wp-beschreibung">${escape(beschreibung)}</desc>`
    + `<rect x="0" y="0" width="${BLATT.breite}" height="${BLATT.hoehe}" fill="#fff"/>`
    + `<rect x="${BLATT.rand / 2}" y="${BLATT.rand / 2}" width="${BLATT.breite - BLATT.rand}" height="${BLATT.hoehe - BLATT.rand}" fill="none" stroke="#000" stroke-width="0.5"/>`
    + teile.join('') + '</svg>';
  return { svg, massstab };
}

/** Farblegende der Maßketten unten links. */
function legende(x: number, y: number, vorhanden: ReadonlySet<KettenArt>): string {
  const arten = (['durchbrueche', 'einbauteile', 'bewehrung', 'gesamt'] as const).filter((a) => vorhanden.has(a));
  return '<g class="legende">' + text(x, y, 'Maßketten:', 2.6, 'start', 'bold') + arten.map((art, i) => {
    const xi = x + 22 + i * 34;
    return `<line x1="${xi}" y1="${y - 0.9}" x2="${xi + 6}" y2="${y - 0.9}" stroke="${FARBEN[art]}" stroke-width="0.5"${STRICH[art]}/>`
      + text(xi + 8, y, KETTEN_TITEL[art], 2.6, 'start', 'normal', 0, FARBEN[art]);
  }).join('') + text(x + 22 + arten.length * 34, y, 'Kurzzeichen an den Maßlinien siehe Listen', 2.6, 'start', 'normal', 0, '#555') + '</g>';
}

function schriftfeld(f: Fertigteil, b: Bemassung, kopf: WerkplanKopf, massstab: number): string {
  const breite = 150, x = BLATT.breite - BLATT.rand / 2 - breite, y = BLATT.hoehe - BLATT.rand / 2 - KOPF_HOEHE;
  const zeilen: [string, string][] = [
    ['Fertigteil', f.name],
    ['Außenmaß', `${b.aussenmass.laenge} × ${b.aussenmass.breite} × ${b.aussenmass.hoehe} mm`],
    ['Maßstab', `1:${massstab}`],
    ['Datei', kopf.datei],
    ['Datum', kopf.datum],
  ];
  return `<g class="schriftfeld"><rect x="${x}" y="${y}" width="${breite}" height="${KOPF_HOEHE}" fill="none" stroke="#000" stroke-width="0.5"/>`
    + zeilen.map(([k, v], i) => text(x + 3, y + 5.5 + i * 5, k, 3, 'start', 'normal', 0, '#555') + text(x + 28, y + 5.5 + i * 5, v, 3, 'start', i === 0 ? 'bold' : 'normal')).join('')
    + '</g>';
}

function einbauteilListe(b: Bemassung, x: number, y: number): string {
  const zeilen: string[] = [];
  if (b.durchbrueche.length > 0) {
    zeilen.push(text(x, y, 'Durchbrüche / Aussparungen (x, y, z ab Bezugskante)', 3, 'start', 'bold'));
    for (const d of b.durchbrueche) {
      const art = d.durchgehend ? 'Durchbruch' : 'Aussparung';
      zeilen.push(text(x, y + 4.5 * zeilen.length, `${benennung(d.kurz, d.name)}: ${art} ${d.groesse.join(' × ')} bei ${d.min.join(' / ')}`, 2.6));
    }
  }
  for (const [gruppe, titel] of [['einbauteile', 'Einbauteile'], ['bewehrung', 'Bewehrung']] as const) {
    const teile = b.einbauteile.filter((e) => e.gruppe === gruppe);
    if (teile.length === 0) continue;
    // Jede weitere Liste mit etwas Abstand zur vorigen.
    const luft = 2 * (zeilen.length > 0 ? 1 : 0) + (gruppe === 'bewehrung' ? 2 : 0);
    zeilen.push(text(x, y + 4.5 * zeilen.length + luft, `${titel} (Mitte x, y, z ab Bezugskante)`, 3, 'start', 'bold'));
    const start = zeilen.length;
    teile.forEach((e, i) => { zeilen.push(text(x, y + 4.5 * (start + i) + luft, `${benennung(e.kurz, e.name)}: ${e.mitte.join(' / ')}`, 2.6)); });
  }
  return `<g class="listen">${zeilen.join('')}</g>`;
}

/** „A1 = Transportanker A1“, oder nur der Name, wenn Kurzzeichen und Name gleich sind. */
function benennung(kurz: string, name: string): string {
  return kurz === name ? name : `${kurz} = ${name}`;
}

/** Wandelt Weltkoordinaten ins Bauteil-Koordinatensystem. */
export function zuLokal(k: BauteilKoordinatensystem): (p: Punkt) => Punkt {
  return (p) => {
    const d: Punkt = [p[0] - k.ursprung[0], p[1] - k.ursprung[1], p[2] - k.ursprung[2]];
    const dot = (a: Punkt): number => d[0] * a[0] + d[1] * a[1] + d[2] * a[2];
    return [dot(k.x), dot(k.y), dot(k.z)];
  };
}

/**
 * Körperkanten eines Netzes: Randkanten und Kanten, an denen die Flächennormalen
 * um mehr als 20° abweichen. Kanten innerhalb ebener Flächen (Triangulierung) entfallen.
 */
export function kantenLokal(netz: Netz, lokal: (p: Punkt) => Punkt): [Punkt, Punkt][] {
  const pos = netz.positions, idx = netz.indices;
  const punkt = (i: number): Punkt => lokal([pos[i * 3] ?? 0, pos[i * 3 + 1] ?? 0, pos[i * 3 + 2] ?? 0]);
  // Ecken über die gerundete Lage zusammenführen; web-ifc dupliziert Ecken je Fläche.
  const schluessel = (p: Punkt): string => `${Math.round(p[0] * 10)},${Math.round(p[1] * 10)},${Math.round(p[2] * 10)}`;
  const kanten = new Map<string, { a: Punkt; b: Punkt; normalen: Punkt[] }>();
  for (let t = 0; t + 2 < idx.length; t += 3) {
    const ecken = [punkt(idx[t] ?? 0), punkt(idx[t + 1] ?? 0), punkt(idx[t + 2] ?? 0)] as const;
    const n = normale(ecken[0], ecken[1], ecken[2]);
    if (!n) continue;
    for (let k = 0; k < 3; k++) {
      const a = ecken[k] ?? ecken[0], c = ecken[(k + 1) % 3] ?? ecken[0];
      const ka = schluessel(a), kc = schluessel(c);
      const key = ka < kc ? `${ka}|${kc}` : `${kc}|${ka}`;
      const eintrag = kanten.get(key);
      if (eintrag) eintrag.normalen.push(n);
      else kanten.set(key, { a, b: c, normalen: [n] });
    }
  }
  const grenze = Math.cos((20 * Math.PI) / 180);
  const ergebnis: [Punkt, Punkt][] = [];
  for (const { a, b, normalen } of kanten.values()) {
    const [n1, n2] = normalen;
    if (!n1 || !n2 || normalen.length > 2 || n1[0] * n2[0] + n1[1] * n2[1] + n1[2] * n2[2] < grenze) ergebnis.push([a, b]);
  }
  return ergebnis;
}

function normale(a: Punkt, b: Punkt, c: Punkt): Punkt | undefined {
  const u: Punkt = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const v: Punkt = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const n: Punkt = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const l = Math.hypot(n[0], n[1], n[2]);
  return l < 1e-9 ? undefined : [n[0] / l, n[1] / l, n[2] / l];
}

function transformiert(netz: Netz, t: (p: Punkt) => Punkt): Netz {
  const src = netz.positions, out = new Float32Array(src.length);
  for (let i = 0; i + 2 < src.length; i += 3) {
    const q = t([src[i] ?? 0, src[i + 1] ?? 0, src[i + 2] ?? 0]);
    out[i] = q[0]; out[i + 1] = q[1]; out[i + 2] = q[2];
  }
  return { positions: out, indices: netz.indices };
}

/**
 * Teilt Kanten einer Ansicht in sichtbar und verdeckt.
 * Näherung ohne echte Verdeckungsrechnung: sichtbar ist eine Kante, die in der
 * dem Betrachter zugewandten Außenfläche liegt oder auf dem Umriss der Hülle.
 * Alles andere (z. B. Laibungen von Durchbrüchen in der Seitenansicht) wird gestrichelt.
 * Grenze: Bei abgetreppten Körpern können sichtbare Stufenkanten gestrichelt erscheinen.
 */
function teileKanten(a: Ansicht, kanten: [Punkt, Punkt][], aussen: readonly [number, number, number]): [[Punkt, Punkt][], [Punkt, Punkt][]] {
  const [h, v] = ACHSEN[a];
  const tiefe = 3 - h - v;
  // Betrachter: vorne bei y = 0, oben bei z = H, seitlich (von links) bei x = 0.
  const nah = a === 'oben' ? (aussen[tiefe] ?? 0) : 0;
  const am = (wert: number, ziel: number): boolean => Math.abs(wert - ziel) <= 1;
  const aufUmriss = (p: Punkt, q: Punkt, achse: number): boolean =>
    (am(p[achse] ?? 0, 0) && am(q[achse] ?? 0, 0)) || (am(p[achse] ?? 0, aussen[achse] ?? 0) && am(q[achse] ?? 0, aussen[achse] ?? 0));
  const sichtbar: [Punkt, Punkt][] = [], verdeckt: [Punkt, Punkt][] = [];
  for (const k of kanten) {
    const [p, q] = k;
    const vorn = am(p[tiefe] ?? 0, nah) && am(q[tiefe] ?? 0, nah);
    (vorn || aufUmriss(p, q, h) || aufUmriss(p, q, v) ? sichtbar : verdeckt).push(k);
  }
  return [sichtbar, verdeckt];
}

function schluesselLinie(l: string): string {
  return [...l.slice(1).split('L')].sort().join('|');
}

/** Entfernt doppelte Linien (in der Projektion liegen Vorder- und Rückkante aufeinander). */
function dedupe(linien: string[]): string[] {
  const gesehen = new Set<string>();
  return linien.filter((l) => {
    const teile = l.slice(1).split('L');
    const key = [...teile].sort().join('|');
    if (gesehen.has(key)) return false;
    gesehen.add(key);
    return teile[0] !== teile[1];
  });
}

function linie(x1: number, y1: number, x2: number, y2: number): string {
  return `<line x1="${f2(x1)}" y1="${f2(y1)}" x2="${f2(x2)}" y2="${f2(y2)}" stroke-width="0.25"/>`;
}

function text(x: number, y: number, inhalt: string, groesse: number, anker: 'start' | 'middle' | 'end' = 'start', gewicht: 'normal' | 'bold' = 'normal', drehung = 0, farbe?: string): string {
  const dreh = drehung === 0 ? '' : ` transform="rotate(${drehung} ${f2(x)} ${f2(y)})"`;
  const fill = farbe === undefined ? '' : ` fill="${farbe}"`;
  return `<text x="${f2(x)}" y="${f2(y)}" font-size="${groesse}" text-anchor="${anker}" font-weight="${gewicht}" stroke="none"${fill}${dreh}>${escape(inhalt)}</text>`;
}

function escape(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function f2(n: number): string {
  return (Math.round(n * 100) / 100).toString();
}
