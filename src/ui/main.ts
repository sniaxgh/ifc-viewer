import type { Fertigteil, Modell } from '../core/model';
import { ladeModell } from '../core/ifc-import';
import { WEB_IFC_WASM_URL } from '../core/ifc-import/wasm-browser';
import { bemasse, KETTEN_TITEL, STANDARD_AUSWAHL, waehleMasse, type Bemassung, type MassAuswahl, type TeilGruppe } from '../core/bemassung';
import { entsorgeMasslinien, masslinien } from './masslinien';
import { Viewer3D, type Blickrichtung } from './viewer';
import { iconsEinsetzen } from './icons';
import { beiZugeordnetenDateien } from './tauri-dateien';
import { zeigeWerkplan } from './werkplan-ansicht';

function element<T extends HTMLElement>(id: string, art: new () => T): T {
  const el = document.getElementById(id);
  if (!(el instanceof art)) throw new Error(`Element #${id} fehlt`);
  return el;
}

const ansicht = element('ansicht', HTMLElement);
const status = element('status', HTMLParagraphElement);
const knopfOeffnen = element('oeffnen', HTMLButtonElement);
const knopfAlles = element('alles', HTMLButtonElement);
const knopfAllesBemassen = element('alle-bemassen', HTMLButtonElement);
const knopfWerkplan = element('werkplan', HTMLButtonElement);
const legende = element('legende', HTMLDivElement);
let dateiname = '';
const eingabe = element('datei', HTMLInputElement);
const liste = element('liste', HTMLUListElement);
const eigenschaften = element('eigenschaften', HTMLElement);
const eName = element('e-name', HTMLHeadingElement);
const eWerte = element('e-werte', HTMLDListElement);
const masseBereich = element('masse', HTMLElement);
const masseInhalt = element('masse-inhalt', HTMLDivElement);

const anzahl = element('anzahl', HTMLSpanElement);
const knopfEinzeln = element('einzeln', HTMLButtonElement);
const einzelHinweis = element('einzelhinweis', HTMLDivElement);
const einzelName = element('einzel-name', HTMLElement);
const einzelRest = element('einzel-rest', HTMLSpanElement);
const einzelZurueck = element('einzel-zurueck', HTMLButtonElement);
const listeLeer = element('liste-leer', HTMLParagraphElement);
const startOeffnen = element('start-oeffnen', HTMLButtonElement);
const gruppenKnoepfe = [...legende.querySelectorAll<HTMLButtonElement>('button[data-gruppe]')];
const nurTeil = element('nur-teil', HTMLDivElement);
const nurTeilName = element('nur-teil-name', HTMLElement);
const nurTeilWeg = element('nur-teil-weg', HTMLButtonElement);
const blickKnoepfe = [...document.querySelectorAll<HTMLButtonElement>('.blick button[data-blick]')];

iconsEinsetzen(document.body);

let modell: Modell | undefined;
/** Fertigteil der Einzelansicht; undefined = ganzes Modell sichtbar. */
let einzeln: Fertigteil | undefined;
/** Welche Gruppen bemaßt werden; gilt für alle Fertigteile und den Werkplan. */
const gruppen = new Set<TeilGruppe>(STANDARD_AUSWAHL.gruppen);
/** Einzelnes Teil, das allein bemaßt wird (Klick ins Modell oder aufs Kürzel). */
/** Ausgewählte Teile, die allein bemaßt werden; leer = alle Teile der gewählten Gruppen. */
const teilAuswahl = new Set<number>();
/** Fertigteile, deren Maße gerade gezeigt werden. */
let bemasst: readonly Fertigteil[] = [];

const viewer = new Viewer3D(ansicht, (f) => { zeigeAuswahl(f); }, (id) => {
  // Klick auf ein Teil des gewählten Fertigteils: nur dieses bemaßen; Klick auf den Grundkörper hebt das auf.
  // Antippen fügt hinzu oder nimmt weg: geht mit Maus und Finger gleich, ohne Zusatztaste.
  if (id !== undefined) { schalteTeil(id); return true; }
  if (teilAuswahl.size > 0) { leereTeilAuswahl(); return true; }
  return false;
});

function massAuswahl(): MassAuswahl {
  return { gruppen, teilIds: teilAuswahl };
}

/** Bemaßung eines Fertigteils, gefiltert nach der aktuellen Maßauswahl. */
function gezeigteMasse(f: Fertigteil): Bemassung {
  const b = bemasse(f);
  const gehoertDazu = [...b.durchbrueche, ...b.einbauteile].some((t) => teilAuswahl.has(t.id));
  return waehleMasse(b, gehoertDazu ? massAuswahl() : { gruppen });
}

/** Zeigt die Maße der übergebenen Fertigteile im 3D-Viewer (leere Liste = keine Maße). */
function zeigeMasse(teile: readonly Fertigteil[]): void {
  bemasst = teile;
  for (const kind of viewer.ueberlagerung.children) entsorgeMasslinien(kind);
  viewer.ueberlagerung.clear();
  for (const f of teile) viewer.ueberlagerung.add(masslinien(gezeigteMasse(f)));
  legende.hidden = teile.length === 0;
  zeigeMassLegende();
  viewer.zeichnen();
}

/** Knöpfe der Legende: Zustand, Anzahl je Gruppe, Hinweis „Nur … bemaßt“. */
function zeigeMassLegende(): void {
  const alle = bemasst.map((f) => bemasse(f));
  const zahl: Record<TeilGruppe, number> = { durchbrueche: 0, einbauteile: 0, bewehrung: 0 };
  for (const b of alle) {
    zahl.durchbrueche += b.durchbrueche.length;
    for (const e of b.einbauteile) zahl[e.gruppe]++;
  }
  for (const k of gruppenKnoepfe) {
    const g = gruppeVon(k);
    if (!g) continue;
    k.setAttribute('aria-pressed', String(gruppen.has(g)));
    const anz = k.querySelector('.anz');
    if (anz) anz.textContent = `(${zahl[g]})`;
    // Gruppen ohne Teile verschwinden; Bewehrung gibt es nur in manchen Dateien.
    k.hidden = zahl[g] === 0;
    k.disabled = teilAuswahl.size > 0;
  }
  const teile = alle.flatMap((b) => [...b.durchbrueche, ...b.einbauteile]).filter((t) => teilAuswahl.has(t.id));
  nurTeil.hidden = teile.length === 0;
  nurTeilName.textContent = teile.length === 1 && teile[0]
    ? (teile[0].kurz === teile[0].name ? teile[0].name : `${teile[0].kurz} (${teile[0].name})`)
    : teile.map((t) => t.kurz).sort((a, b) => a.localeCompare(b, 'de', { numeric: true })).join(', ');
  for (const k of masseInhalt.querySelectorAll<HTMLButtonElement>('button[data-teil]')) {
    k.setAttribute('aria-pressed', String(teilAuswahl.has(Number(k.dataset['teil']))));
  }
}

function gruppeVon(k: HTMLElement): TeilGruppe | undefined {
  const g = k.dataset['gruppe'];
  return g === 'durchbrueche' || g === 'einbauteile' || g === 'bewehrung' ? g : undefined;
}

/** Nimmt ein Teil in die Auswahl auf oder heraus; nur ausgewählte Teile werden bemaßt. */
function schalteTeil(id: number): void {
  if (teilAuswahl.has(id)) teilAuswahl.delete(id); else teilAuswahl.add(id);
  aktualisiereTeilAuswahl();
  status.setAttribute('role', 'status');
  status.textContent = teilAuswahl.size === 0
    ? 'Alle Maße der gewählten Gruppen werden gezeigt.'
    : `Bemaßt: ${nurTeilName.textContent}. Weitere Teile antippen fügt sie hinzu, nochmal antippen nimmt sie weg.`;
}

function leereTeilAuswahl(): void {
  teilAuswahl.clear();
  aktualisiereTeilAuswahl();
  status.setAttribute('role', 'status');
  status.textContent = 'Alle Maße der gewählten Gruppen werden gezeigt.';
}

function aktualisiereTeilAuswahl(): void {
  viewer.hebeHervor(teilAuswahl);
  zeigeMasse(bemasst);
  if (auswahl) zeigeKettenText(auswahl);
}

async function oeffne(datei: File): Promise<void> {
  status.setAttribute('role', 'status');
  status.textContent = `Lade ${datei.name} …`;
  dateiname = datei.name;
  const start = performance.now();
  try {
    modell = await ladeModell(new Uint8Array(await datei.arrayBuffer()), { wasmUrl: WEB_IFC_WASM_URL });
  } catch (fehler) {
    status.textContent = `Fehler beim Laden von ${datei.name}: ${String(fehler)}`;
    status.setAttribute('role', 'alert');
    return;
  }
  const sek = ((performance.now() - start) / 1000).toFixed(1);
  status.textContent = `${datei.name} geladen: ${modell.schema}, ${modell.fertigteile.length} Fertigteile, ${sek} Sekunden.`;
  viewer.beschreibe(`3D-Ansicht von ${datei.name} mit ${modell.fertigteile.length} Fertigteilen`);
  viewer.zeigeModell(modell);
  einzeln = undefined;
  zeigeEinzelZustand();
  zeigeListe(modell);
  document.body.classList.remove('leer');
  anzahl.textContent = String(modell.fertigteile.length);
  listeLeer.hidden = true;
  setzeBlick('iso');
  zeigeAuswahl(undefined);
  knopfAlles.disabled = false;
  knopfAllesBemassen.disabled = false;
  zeigeMasse([]);
}

function anzahlText(n: number, eins: string, viele: string): string {
  return `${n} ${n === 1 ? eins : viele}`;
}

function zeigeListe(m: Modell): void {
  liste.replaceChildren(...m.fertigteile.map((f) => {
    const li = document.createElement('li');
    const knopf = document.createElement('button');
    knopf.type = 'button';
    knopf.dataset['id'] = String(f.id);
    const name = document.createElement('span');
    name.className = 'name';
    name.textContent = f.name;
    const info = document.createElement('small');
    const marke = (klasse: string, text: string): HTMLSpanElement => {
      const s = document.createElement('span');
      s.className = `marke-klein ${klasse}`;
      s.textContent = text;
      return s;
    };
    info.append(
      f.grundkoerper.ifcTyp.replace(/^Ifc/i, ''),
      marke('durchbr', anzahlText(f.durchbrueche.length, 'Durchbruch', 'Durchbrüche')),
      marke('einbau', anzahlText(f.einbauteile.length, 'Einbauteil', 'Einbauteile')),
    );
    knopf.append(name, info);
    knopf.addEventListener('click', () => {
      viewer.waehleAus(f);
      zeigeAuswahl(f);
      // In der Einzelansicht wechselt die Liste direkt zum nächsten Teil.
      if (einzeln) zeigeEinzeln(f);
      else viewer.einpassen(f);
    });
    // Pfeiltasten wandern durch die Liste.
    knopf.addEventListener('keydown', (e) => {
      const nachbar = e.key === 'ArrowDown' ? li.nextElementSibling : e.key === 'ArrowUp' ? li.previousElementSibling : null;
      const ziel = nachbar?.querySelector('button');
      if (ziel) { e.preventDefault(); ziel.focus(); }
    });
    li.append(knopf);
    return li;
  }));
}

let auswahl: Fertigteil | undefined;

/** Alle Maße des gewählten Teils als Text und Tabellen: für Screenreader und zum Nachlesen. */
function zeigeMassTabelle(f: Fertigteil | undefined): void {
  masseBereich.hidden = f === undefined;
  if (!f) { masseInhalt.replaceChildren(); return; }
  const b = bemasse(f);
  const teile: HTMLElement[] = [];
  const absatz = (text: string): HTMLParagraphElement => { const p = document.createElement('p'); p.textContent = text; return p; };
  teile.push(absatz(`Außenmaß: Länge ${b.aussenmass.laenge} mm, Breite ${b.aussenmass.breite} mm, Höhe ${b.aussenmass.hoehe} mm. Alle Lagen in mm ab der Bezugskante (x Länge, y Breite, z Höhe).`));
  if (b.durchbrueche.length > 0) {
    teile.push(tabelle('Durchbrüche und Aussparungen', ['Kürzel', 'Art', 'Größe x × y × z', 'Lage x / y / z'],
      b.durchbrueche.map((d) => [d.kurz === d.name ? d.name : `${d.kurz} (${d.name})`, d.durchgehend ? 'Durchbruch' : 'Aussparung', d.groesse.join(' × '), d.min.join(' / ')]),
      b.durchbrueche.map((d) => d.id)));
  }
  for (const [gruppe, titel] of [['einbauteile', 'Einbauteile (Mittelpunkt)'], ['bewehrung', 'Bewehrung (Mittelpunkt)']] as const) {
    const liste = b.einbauteile.filter((e) => e.gruppe === gruppe);
    if (liste.length === 0) continue;
    teile.push(tabelle(titel, ['Kürzel', 'Name', 'Mitte x / y / z'], liste.map((e) => [e.kurz, e.name, e.mitte.join(' / ')]), liste.map((e) => e.id)));
  }
  const ueberschrift = document.createElement('h3');
  ueberschrift.textContent = 'Gezeigte Maßketten';
  ueberschrift.className = 'nur-screenreader';
  const ketten = document.createElement('div');
  ketten.id = 'ketten-text';
  teile.push(ueberschrift, ketten);
  masseInhalt.replaceChildren(...teile);
  zeigeKettenText(f);
}

/** Die Maßketten, die gerade im 3D zu sehen sind, als Text. */
function zeigeKettenText(f: Fertigteil): void {
  const ziel = document.getElementById('ketten-text');
  if (!ziel) return;
  const achsName = { x: 'Länge (x)', y: 'Breite (y)', z: 'Höhe (z)' } as const;
  ziel.replaceChildren(...gezeigteMasse(f).massketten.map((k) => {
    const p = document.createElement('p');
    p.className = 'kette';
    const titel = document.createElement('b');
    titel.textContent = `${achsName[k.achse]}, ${k.titel}:`;
    p.append(titel, ` ${k.kettenmasse.map((m) => (m.bezug === undefined ? `${m.wert}` : `${m.wert} (${m.bezug})`)).join(' · ')} mm`);
    return p;
  }));
}

/** Tabelle mit Zeilenköpfen; mit `ids` wird das Kürzel ein Knopf „nur dieses Teil bemaßen“. */
function tabelle(titel: string, kopf: readonly string[], zeilen: readonly (readonly string[])[], ids?: readonly number[]): HTMLTableElement {
  const t = document.createElement('table');
  const cap = t.createCaption();
  cap.textContent = titel;
  const kopfZeile = t.createTHead().insertRow();
  kopf.forEach((k) => {
    const th = document.createElement('th');
    th.scope = 'col';
    th.textContent = k;
    kopfZeile.append(th);
  });
  const rumpf = t.createTBody();
  for (const [r, z] of zeilen.entries()) {
    const tr = rumpf.insertRow();
    z.forEach((wert, i) => {
      const zelle = i === 0 ? document.createElement('th') : document.createElement('td');
      const id = ids?.[r];
      if (i === 0) zelle.setAttribute('scope', 'row');
      if (i === 0 && id !== undefined) {
        const k = document.createElement('button');
        k.type = 'button';
        k.className = 'kuerzel';
        k.dataset['teil'] = String(id);
        k.textContent = wert;
        k.title = `Nur ${wert} bemaßen`;
        k.setAttribute('aria-pressed', String(teilAuswahl.has(id)));
        k.addEventListener('click', () => { schalteTeil(id); });
        zelle.append(k);
      } else {
        zelle.textContent = wert;
      }
      tr.append(zelle);
    });
  }
  return t;
}

/** Einzelansicht ein (Fertigteil) oder aus (undefined). */
function zeigeEinzeln(f: Fertigteil | undefined): void {
  einzeln = f;
  viewer.zeigeEinzeln(f);
  zeigeEinzelZustand();
  if (f && modell) {
    status.setAttribute('role', 'status');
    status.textContent = `Einzelansicht: ${f.name}. ${einzelRestText(modell)} Esc oder „Alle Teile zeigen“ kehrt zurück.`;
    viewer.beschreibe(`3D-Ansicht, nur ${f.name}`);
  } else if (modell) {
    status.textContent = `Ganzes Modell: ${anzahlText(modell.fertigteile.length, 'Fertigteil', 'Fertigteile')} sichtbar.`;
    viewer.beschreibe(auswahl ? `3D-Ansicht, ausgewählt: ${auswahl.name}` : `3D-Ansicht mit ${modell.fertigteile.length} Fertigteilen`);
  }
}

function einzelRestText(m: Modell): string {
  const rest = m.fertigteile.length - 1 + m.sonstige.length;
  return rest === 1 ? '1 weiteres Teil ausgeblendet.' : `${rest} weitere Teile ausgeblendet.`;
}

function zeigeEinzelZustand(): void {
  knopfEinzeln.setAttribute('aria-pressed', String(einzeln !== undefined));
  einzelHinweis.hidden = einzeln === undefined;
  einzelName.textContent = einzeln?.name ?? '';
  einzelRest.textContent = einzeln && modell ? einzelRestText(modell) : '';
}

function beendeEinzeln(): void {
  if (!einzeln) return;
  const war = einzeln;
  zeigeEinzeln(undefined);
  viewer.einpassen();
  // Fokus nicht ins Leere fallen lassen, wenn der Zurück-Knopf verschwindet.
  if (document.activeElement === einzelZurueck || document.activeElement === document.body) {
    liste.querySelector<HTMLButtonElement>(`button[data-id="${String(war.id)}"]`)?.focus();
  }
}

function zeigeAuswahl(f: Fertigteil | undefined): void {
  if (f !== auswahl) { teilAuswahl.clear(); viewer.hebeHervor(teilAuswahl); }
  auswahl = f;
  knopfWerkplan.disabled = f === undefined;
  // Einzelansicht lohnt nur, wenn es etwas zum Ausblenden gibt.
  knopfEinzeln.disabled = f === undefined || modell === undefined || modell.fertigteile.length + modell.sonstige.length < 2;
  zeigeMasse(f ? [f] : []);
  for (const b of liste.querySelectorAll('button')) {
    if (f !== undefined && b.dataset['id'] === String(f.id)) b.setAttribute('aria-current', 'true');
    else b.removeAttribute('aria-current');
  }
  zeigeMassTabelle(f);
  eigenschaften.hidden = f === undefined;
  if (!f) return;
  eName.textContent = f.name;
  const b = bemasse(f);
  status.setAttribute('role', 'status');
  status.textContent = `${f.name} ausgewählt: ${b.aussenmass.laenge} × ${b.aussenmass.breite} × ${b.aussenmass.hoehe} mm, ${anzahlText(b.durchbrueche.length, 'Durchbruch', 'Durchbrüche')}, ${anzahlText(b.einbauteile.length, 'Einbauteil', 'Einbauteile')}. Maße stehen in der Maßtabelle.`;
  viewer.beschreibe(`3D-Ansicht, ausgewählt: ${f.name}`);
  const werte: [string, string][] = [
    ['Außenmaß', `${b.aussenmass.laenge} × ${b.aussenmass.breite} × ${b.aussenmass.hoehe} mm`],
    ['IFC-Typ', f.grundkoerper.ifcTyp],
    ['Grundkörper', f.grundkoerper.name],
    ['Durchbrüche', b.durchbrueche.map((d) => (d.kurz === d.name ? d.name : `${d.kurz} = ${d.name}`)).join(', ') || '–'],
    ['Einbauteile', b.einbauteile.map((e) => (e.kurz === e.name ? e.name : `${e.kurz} = ${e.name}`)).join(', ') || '–'],
    ['IFC-ID', `#${f.id}`],
  ];
  eWerte.replaceChildren(...werte.flatMap(([k, v]) => {
    const dt = document.createElement('dt');
    dt.textContent = k;
    const dd = document.createElement('dd');
    dd.textContent = v;
    if (k === 'Außenmaß') dd.className = 'gross';
    return [dt, dd];
  }));
}

function setzeBlick(blick: Blickrichtung): void {
  for (const b of blickKnoepfe) b.setAttribute('aria-pressed', String(b.dataset['blick'] === blick));
  viewer.setzeBlick(blick);
}
for (const b of blickKnoepfe) {
  const blick = b.dataset['blick'];
  if (blick === 'iso' || blick === 'vorne' || blick === 'oben' || blick === 'seite') {
    b.addEventListener('click', () => { setzeBlick(blick); });
  }
}

for (const k of gruppenKnoepfe) {
  k.addEventListener('click', () => {
    const g = gruppeVon(k);
    if (!g) return;
    if (gruppen.has(g)) gruppen.delete(g); else gruppen.add(g);
    zeigeMasse(bemasst);
    if (auswahl) zeigeKettenText(auswahl);
    status.setAttribute('role', 'status');
    status.textContent = `${KETTEN_TITEL[g]}: Maße ${gruppen.has(g) ? 'an' : 'aus'}.`;
  });
}
nurTeilWeg.addEventListener('click', () => {
  leereTeilAuswahl();
  // Fokus nicht verlieren, wenn der Knopf verschwindet.
  gruppenKnoepfe.find((k) => !k.hidden)?.focus();
});

knopfOeffnen.addEventListener('click', () => { eingabe.click(); });
startOeffnen.addEventListener('click', () => { eingabe.click(); });
// Tastenkürzel: Strg/Cmd + O öffnet eine Datei.
window.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'o') { e.preventDefault(); eingabe.click(); }
});
knopfEinzeln.addEventListener('click', () => {
  if (einzeln) { beendeEinzeln(); return; }
  if (auswahl) zeigeEinzeln(auswahl);
});
einzelZurueck.addEventListener('click', () => { beendeEinzeln(); });
window.addEventListener('keydown', (e) => {
  // Der Werkplan-Dialog behandelt Escape selbst.
  if (e.key !== 'Escape' || document.querySelector('dialog[open]')) return;
  // Erst „nur ein Teil bemaßt“ aufheben, dann die Einzelansicht.
  if (teilAuswahl.size > 0) { e.preventDefault(); leereTeilAuswahl(); return; }
  if (einzeln) { e.preventDefault(); beendeEinzeln(); }
});
knopfAlles.addEventListener('click', () => {
  if (einzeln) zeigeEinzeln(undefined);
  viewer.waehleAus(undefined);
  viewer.einpassen();
  zeigeAuswahl(undefined);
});
knopfAllesBemassen.addEventListener('click', () => {
  if (!modell) return;
  if (einzeln) zeigeEinzeln(undefined);
  viewer.waehleAus(undefined);
  zeigeAuswahl(undefined);
  zeigeMasse(modell.fertigteile);
  viewer.einpassen();
});
knopfWerkplan.addEventListener('click', () => {
  if (!auswahl || !modell) return;
  zeigeWerkplan(auswahl, modell.fertigteile, { datei: dateiname, datum: new Date().toLocaleDateString('de-DE') }, gezeigteMasse);
});
eingabe.addEventListener('change', () => {
  const datei = eingabe.files?.[0];
  if (datei) void oeffne(datei);
  eingabe.value = '';
});
window.addEventListener('dragover', (e) => { e.preventDefault(); document.body.classList.add('ziehen'); });
window.addEventListener('dragleave', () => { document.body.classList.remove('ziehen'); });
window.addEventListener('drop', (e) => {
  e.preventDefault();
  document.body.classList.remove('ziehen');
  const datei = e.dataTransfer?.files[0];
  if (datei) void oeffne(datei);
});

void beiZugeordnetenDateien(oeffne);
