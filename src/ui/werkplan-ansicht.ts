import { jsPDF } from 'jspdf';
import { icon } from './icons';
import { svg2pdf } from 'svg2pdf.js';
import { bemasse, type Bemassung } from '../core/bemassung';
import type { Fertigteil } from '../core/model';
import { BLATT, werkplan, type WerkplanKopf } from '../core/werkplan';

/** Zeigt den Werkplan eines Fertigteils in einem Overlay und bietet den PDF-Export an. */
/** Liefert die Maße, die auf dem Blatt stehen (gleiche Maßauswahl wie im 3D). */
export type MasseFuer = (f: Fertigteil) => Bemassung;

export function zeigeWerkplan(f: Fertigteil, alle: readonly Fertigteil[], kopf: WerkplanKopf, masse: MasseFuer = bemasse): void {
  const dialog = document.createElement('dialog');
  dialog.className = 'werkplan';
  const leiste = document.createElement('div');
  leiste.className = 'werkplan-leiste';
  const titel = document.createElement('h2');
  titel.id = 'werkplan-titel';
  titel.textContent = `Werkplan ${f.name}`;
  dialog.setAttribute('aria-labelledby', titel.id);
  const pdfEins = knopf('PDF speichern');
  pdfEins.className = 'primaer';
  pdfEins.prepend(icon('datei'));
  const pdfAlle = knopf(`Alle ${alle.length} Fertigteile als PDF`);
  pdfAlle.prepend(icon('werkplan'));
  // Bei nur einem Fertigteil wäre „Alle“ dasselbe wie „PDF speichern“.
  pdfAlle.hidden = alle.length < 2;
  const schliessen = knopf('Schließen');
  leiste.append(titel, pdfEins, pdfAlle, schliessen);

  const blatt = document.createElement('div');
  blatt.className = 'werkplan-blatt';
  // Scrollbereich: per Tastatur fokussierbar und benannt.
  blatt.tabIndex = 0;
  blatt.setAttribute('role', 'region');
  blatt.setAttribute('aria-label', 'Werkplan-Vorschau, mit Pfeiltasten scrollen');
  blatt.append(svgElement(werkplan(f, masse(f), kopf).svg));
  dialog.append(leiste, blatt);
  document.body.append(dialog);
  dialog.showModal();

  // Fokus beim Öffnen auf die Hauptaktion, beim Schließen zurück zum auslösenden Knopf.
  const vorher = document.activeElement;
  pdfEins.focus();
  schliessen.addEventListener('click', () => { dialog.close(); });
  dialog.addEventListener('close', () => {
    dialog.remove();
    if (vorher instanceof HTMLElement) vorher.focus();
  });
  pdfEins.addEventListener('click', () => { void exportiere([f], kopf, `Werkplan ${f.name}.pdf`, pdfEins, masse); });
  pdfAlle.addEventListener('click', () => { void exportiere(alle, kopf, `Werkplaene ${kopf.datei}.pdf`, pdfAlle, masse); });
}

async function exportiere(teile: readonly Fertigteil[], kopf: WerkplanKopf, dateiname: string, ausloeser: HTMLButtonElement, masse: MasseFuer): Promise<void> {
  const text = ausloeser.textContent;
  ausloeser.disabled = true;
  ausloeser.setAttribute('aria-busy', 'true');
  ausloeser.textContent = 'Erzeuge PDF …';
  try {
    const pdf = await erzeugePdf(teile, kopf, masse);
    await speichere(pdf, dateiname);
  } catch (fehler) {
    ausloeser.textContent = `Fehler: ${String(fehler)}`;
    return;
  } finally {
    ausloeser.disabled = false;
    ausloeser.removeAttribute('aria-busy');
  }
  ausloeser.textContent = text;
}

/** Ein A3-Blatt pro Fertigteil, Vektorgrafik (Linien bleiben scharf). */
export async function erzeugePdf(teile: readonly Fertigteil[], kopf: WerkplanKopf, masse: MasseFuer = bemasse): Promise<Uint8Array> {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a3' });
  // Titel und Sprache für Screenreader und PDF-Betrachter.
  doc.setProperties({ title: teile.length === 1 ? `Werkplan ${teile[0]?.name ?? ''}` : `Werkpläne ${kopf.datei}`, subject: 'Werkplan Betonfertigteil', creator: 'IFC-Viewer Fertigteile' });
  doc.setLanguage('de-DE');
  doc.setDisplayMode('fullwidth', 'continuous', 'UseOutlines');
  const ablage = document.createElement('div');
  ablage.style.cssText = 'position:fixed;left:-10000px;top:0';
  document.body.append(ablage);
  try {
    for (const [i, f] of teile.entries()) {
      if (i > 0) doc.addPage('a3', 'landscape');
      const svg = svgElement(werkplan(f, masse(f), kopf).svg);
      ablage.replaceChildren(svg);
      await svg2pdf(svg, doc, { x: 0, y: 0, width: BLATT.breite, height: BLATT.hoehe });
      // Lesezeichen je Fertigteil, damit man im PDF direkt springen kann.
      doc.outline.add(null, f.name, { pageNumber: i + 1 });
    }
  } finally {
    ablage.remove();
  }
  return new Uint8Array(doc.output('arraybuffer'));
}

async function speichere(daten: Uint8Array, dateiname: string): Promise<void> {
  if ('__TAURI_INTERNALS__' in window) {
    const { save } = await import('@tauri-apps/plugin-dialog');
    const { writeFile } = await import('@tauri-apps/plugin-fs');
    const pfad = await save({ defaultPath: dateiname, filters: [{ name: 'PDF', extensions: ['pdf'] }] });
    if (pfad !== null) await writeFile(pfad, daten);
    return;
  }
  const url = URL.createObjectURL(new Blob([daten.slice().buffer], { type: 'application/pdf' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = dateiname;
  a.click();
  setTimeout(() => { URL.revokeObjectURL(url); }, 10_000);
}

function svgElement(svgText: string): SVGSVGElement {
  // Der SVG-Text stammt aus core/werkplan, das alle Texte aus der IFC-Datei escaped.
  const doc = new DOMParser().parseFromString(svgText, 'image/svg+xml');
  const svg = doc.documentElement;
  if (!(svg instanceof SVGSVGElement)) throw new Error('Werkplan-SVG ungültig');
  return document.importNode(svg, true);
}

function knopf(beschriftung: string): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = beschriftung;
  return b;
}
