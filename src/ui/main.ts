import type { Fertigteil, Modell } from '../core/model';
import { ladeModell } from '../core/ifc-import';
import { WEB_IFC_WASM_URL } from '../core/ifc-import/wasm-browser';
import { Viewer3D } from './viewer';

function element<T extends HTMLElement>(id: string, art: new () => T): T {
  const el = document.getElementById(id);
  if (!(el instanceof art)) throw new Error(`Element #${id} fehlt`);
  return el;
}

const ansicht = element('ansicht', HTMLElement);
const status = element('status', HTMLSpanElement);
const knopfOeffnen = element('oeffnen', HTMLButtonElement);
const knopfAlles = element('alles', HTMLButtonElement);
const eingabe = element('datei', HTMLInputElement);
const liste = element('liste', HTMLUListElement);
const eigenschaften = element('eigenschaften', HTMLElement);
const eName = element('e-name', HTMLHeadingElement);
const eWerte = element('e-werte', HTMLDListElement);

let modell: Modell | undefined;
const viewer = new Viewer3D(ansicht, (f) => { zeigeAuswahl(f); });

async function oeffne(datei: File): Promise<void> {
  status.textContent = `Lade ${datei.name} …`;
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

function zeigeAuswahl(f: Fertigteil | undefined): void {
  for (const li of liste.querySelectorAll('li')) li.setAttribute('aria-selected', String(f !== undefined && li.dataset['id'] === String(f.id)));
  eigenschaften.hidden = f === undefined;
  if (!f) return;
  eName.textContent = f.name;
  const werte: [string, string][] = [
    ['IFC-Typ', f.grundkoerper.ifcTyp],
    ['Grundkörper', f.grundkoerper.name],
    ['Durchbrüche', f.durchbrueche.map((d) => d.name).join(', ') || '–'],
    ['Einbauteile', f.einbauteile.map((e) => e.name).join(', ') || '–'],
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
