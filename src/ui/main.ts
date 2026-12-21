import type { Fertigteil, Modell } from '../core/model';
import { ladeModell } from '../core/ifc-import';
import { WEB_IFC_WASM_URL } from '../core/ifc-import/wasm-browser';
import { bemasse, KETTEN_TITEL } from '../core/bemassung';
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
const listeLeer = element('liste-leer', HTMLParagraphElement);
const startOeffnen = element('start-oeffnen', HTMLButtonElement);
const blickKnoepfe = [...document.querySelectorAll<HTMLButtonElement>('.blick button[data-blick]')];

iconsEinsetzen(document.body);

let modell: Modell | undefined;
const viewer = new Viewer3D(ansicht, (f) => { zeigeAuswahl(f); });

/** Zeigt die Maße der übergebenen Fertigteile im 3D-Viewer (leere Liste = keine Maße). */
function zeigeMasse(teile: readonly Fertigteil[]): void {
  for (const kind of viewer.ueberlagerung.children) entsorgeMasslinien(kind);
  viewer.ueberlagerung.clear();
  for (const f of teile) viewer.ueberlagerung.add(masslinien(bemasse(f)));
  legende.hidden = teile.length === 0;
  viewer.zeichnen();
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
      viewer.einpassen(f);
      zeigeAuswahl(f);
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
      b.durchbrueche.map((d) => [d.kurz === d.name ? d.name : `${d.kurz} (${d.name})`, d.durchgehend ? 'Durchbruch' : 'Aussparung', d.groesse.join(' × '), d.min.join(' / ')])));
  }
  if (b.einbauteile.length > 0) {
    teile.push(tabelle('Einbauteile (Mittelpunkt)', ['Kürzel', 'Name', 'Mitte x / y / z'],
      b.einbauteile.map((e) => [e.kurz, e.name, e.mitte.join(' / ')])));
  }
  const ueberschrift = document.createElement('h3');
  ueberschrift.textContent = 'Maßketten';
  ueberschrift.className = 'nur-screenreader';
  teile.push(ueberschrift);
  const achsName = { x: 'Länge (x)', y: 'Breite (y)', z: 'Höhe (z)' } as const;
  for (const k of b.massketten) {
    const p = document.createElement('p');
    p.className = 'kette';
    const titel = document.createElement('b');
    titel.textContent = `${achsName[k.achse]}, ${KETTEN_TITEL[k.art]}:`;
    p.append(titel, ` ${k.kettenmasse.map((m) => (m.bezug === undefined ? `${m.wert}` : `${m.wert} (${m.bezug})`)).join(' · ')} mm`);
    teile.push(p);
  }
  masseInhalt.replaceChildren(...teile);
}

function tabelle(titel: string, kopf: readonly string[], zeilen: readonly (readonly string[])[]): HTMLTableElement {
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
  for (const z of zeilen) {
    const tr = rumpf.insertRow();
    z.forEach((wert, i) => {
      const zelle = i === 0 ? document.createElement('th') : document.createElement('td');
      if (i === 0) zelle.setAttribute('scope', 'row');
      zelle.textContent = wert;
      tr.append(zelle);
    });
  }
  return t;
}

function zeigeAuswahl(f: Fertigteil | undefined): void {
  auswahl = f;
  knopfWerkplan.disabled = f === undefined;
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

knopfOeffnen.addEventListener('click', () => { eingabe.click(); });
startOeffnen.addEventListener('click', () => { eingabe.click(); });
// Tastenkürzel: Strg/Cmd + O öffnet eine Datei.
window.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'o') { e.preventDefault(); eingabe.click(); }
});
knopfAlles.addEventListener('click', () => {
  viewer.waehleAus(undefined);
  viewer.einpassen();
  zeigeAuswahl(undefined);
});
knopfAllesBemassen.addEventListener('click', () => {
  if (!modell) return;
  viewer.waehleAus(undefined);
  zeigeAuswahl(undefined);
  zeigeMasse(modell.fertigteile);
  viewer.einpassen();
});
knopfWerkplan.addEventListener('click', () => {
  if (!auswahl || !modell) return;
  zeigeWerkplan(auswahl, modell.fertigteile, { datei: dateiname, datum: new Date().toLocaleDateString('de-DE') });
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
