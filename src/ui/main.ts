import type { Fertigteil, Modell } from '../core/model';
import { ladeModell } from '../core/ifc-import';
import { WEB_IFC_WASM_URL } from '../core/ifc-import/wasm-browser';
import { bemasse } from '../core/bemassung';
import { entsorgeMasslinien, masslinien } from './masslinien';
import { Viewer3D } from './viewer';
import { beiZugeordnetenDateien } from './tauri-dateien';
import { zeigeWerkplan } from './werkplan-ansicht';

function element<T extends HTMLElement>(id: string, art: new () => T): T {
  const el = document.getElementById(id);
  if (!(el instanceof art)) throw new Error(`Element #${id} fehlt`);
  return el;
}

const ansicht = element('ansicht', HTMLElement);
const status = element('status', HTMLSpanElement);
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
  status.textContent = `Lade ${datei.name} …`;
  dateiname = datei.name;
  const start = performance.now();
  try {
    modell = await ladeModell(new Uint8Array(await datei.arrayBuffer()), { wasmUrl: WEB_IFC_WASM_URL });
  } catch (fehler) {
    status.textContent = `Fehler beim Laden von ${datei.name}: ${String(fehler)}`;
    return;
  }
  const sek = ((performance.now() - start) / 1000).toFixed(1);
  status.textContent = `${datei.name} · ${modell.schema} · ${modell.fertigteile.length} Fertigteile · ${sek} s`;
  viewer.zeigeModell(modell);
  zeigeListe(modell);
  zeigeAuswahl(undefined);
  knopfAlles.disabled = false;
  knopfAllesBemassen.disabled = false;
  zeigeMasse([]);
}

function zeigeListe(m: Modell): void {
  liste.replaceChildren(...m.fertigteile.map((f) => {
    const li = document.createElement('li');
    li.dataset['id'] = String(f.id);
    li.textContent = f.name;
    const info = document.createElement('small');
    info.textContent = `${f.grundkoerper.ifcTyp} · ${f.durchbrueche.length} Durchbr. · ${f.einbauteile.length} Einbaut.`;
    li.append(info);
    li.addEventListener('click', () => {
      viewer.waehleAus(f);
      viewer.einpassen(f);
      zeigeAuswahl(f);
    });
    return li;
  }));
}

let auswahl: Fertigteil | undefined;

function zeigeAuswahl(f: Fertigteil | undefined): void {
  auswahl = f;
  knopfWerkplan.disabled = f === undefined;
  zeigeMasse(f ? [f] : []);
  for (const li of liste.querySelectorAll('li')) li.setAttribute('aria-selected', String(f !== undefined && li.dataset['id'] === String(f.id)));
  eigenschaften.hidden = f === undefined;
  if (!f) return;
  eName.textContent = f.name;
  const b = bemasse(f);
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
    return [dt, dd];
  }));
}

knopfOeffnen.addEventListener('click', () => { eingabe.click(); });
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
