/**
 * IFC-Import: einziger Ort, der web-ifc kennt (ADR-001).
 * Liest eine IFC-Datei und liefert das fachliche Modell aus core/model
 * in Millimetern und Z-oben.
 */
import * as W from 'web-ifc';
import type { Durchbruch, Einbauteil, Element, Fertigteil, Matrix4, Modell, Netz } from '../model';
import { huelle } from '../bemassung/huelle';

export interface ImportOptionen {
  /** URL der web-ifc-WASM-Datei (im Browser nötig, in Node nicht). Siehe ./wasm-browser.ts. */
  readonly wasmUrl?: string;
}

/** IFC-Klassen, die als Grundkörper eines Fertigteils in Frage kommen. */
const BETONKLASSEN = [
  W.IFCWALL, W.IFCWALLSTANDARDCASE, W.IFCSLAB, W.IFCCOLUMN, W.IFCBEAM, W.IFCMEMBER,
  W.IFCPLATE, W.IFCFOOTING, W.IFCSTAIRFLIGHT, W.IFCRAMPFLIGHT, W.IFCBUILDINGELEMENTPART,
] as const;

/** Rohes IFC-Objekt aus web-ifc. web-ifc liefert untypisierte Objekte; wir lesen nur, was wir prüfen. */
type Roh = Record<string, unknown>;

let apiVersprechen: Promise<W.IfcAPI> | undefined;

function api(optionen: ImportOptionen): Promise<W.IfcAPI> {
  apiVersprechen ??= (async () => {
    const a = new W.IfcAPI();
    const url = optionen.wasmUrl;
    // Einzel-Thread: Multi-Thread-WASM bräuchte Cross-Origin-Isolation im Webview.
    await a.Init(url === undefined ? undefined : (pfad) => (pfad.endsWith('.wasm') ? url : pfad), true);
    return a;
  })();
  return apiVersprechen;
}

export async function ladeModell(daten: Uint8Array, optionen: ImportOptionen = {}): Promise<Modell> {
  const ifc = await api(optionen);
  const modellId = ifc.OpenModel(daten);
  try {
    return leseModell(ifc, modellId);
  } finally {
    ifc.CloseModel(modellId);
  }
}

function leseModell(ifc: W.IfcAPI, modellId: number): Modell {
  const faktor = laengenfaktorMm(ifc, modellId);
  const zeile = (id: number, invers = false): Roh => ifc.GetLine(modellId, id, false, invers) as Roh;
  const typName = (id: number): string => ifc.GetNameFromTypeCode(Number(zeile(id)['type']));

  // Alle Netze einsammeln. StreamAllMeshes lässt Öffnungen aus, die holen wir einzeln.
  const netze = new Map<number, Netz>();
  ifc.StreamAllMeshes(modellId, (mesh) => {
    netze.set(mesh.expressID, netzAus(ifc, modellId, mesh));
  });
  for (const id of ids(ifc.GetLineIDsWithType(modellId, W.IFCOPENINGELEMENT))) {
    netze.set(id, netzAus(ifc, modellId, ifc.GetFlatMesh(modellId, id)));
  }

  const element = (id: number): Element | undefined => {
    const netz = netze.get(id);
    if (!netz) return undefined;
    return { id, ifcTyp: typName(id), name: text(zeile(id)['Name']) ?? `#${id}`, netz };
  };

  const durchbruecheVon = (hostId: number): Durchbruch[] => {
    const host = zeile(hostId, true);
    return referenzen(host['HasOpenings']).flatMap((relId) => {
      const opId = referenz(zeile(relId)['RelatedOpeningElement']);
      const el = opId === undefined ? undefined : element(opId);
      return el ? [el] : [];
    });
  };

  const teileVon = (id: number): number[] =>
    referenzen(zeile(id, true)['IsDecomposedBy']).flatMap((relId) => referenzen(zeile(relId)['RelatedObjects']));

  const platzierung = (id: number): Matrix4 => {
    const p = referenz(zeile(id)['ObjectPlacement']);
    const m = p === undefined ? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] : ifc.GetWorldTransformMatrix(modellId, p);
    return matrix4(m.map((v, i) => (i >= 12 && i <= 14 ? v * faktor : v)));
  };

  const istBeton = (id: number): boolean => (BETONKLASSEN as readonly number[]).includes(Number(zeile(id)['type']));
  const volumenMass = (el: Element): number => {
    const [min, max] = huelle(el.netz);
    return (max[0] - min[0]) * (max[1] - min[1]) * (max[2] - min[2]);
  };

  const fertigteile: Fertigteil[] = [];
  const verbraucht = new Set<number>();

  // 1. Baugruppen (z. B. Tekla-Export): Grundkörper = größtes Betonteil, Rest = Einbauteile.
  for (const asmId of ids(ifc.GetLineIDsWithType(modellId, W.IFCELEMENTASSEMBLY))) {
    const teile = teileVon(asmId).flatMap((id) => {
      const el = element(id);
      return el ? [el] : [];
    });
    const kandidaten = teile.filter((t) => istBeton(t.id)).sort((a, b) => volumenMass(b) - volumenMass(a));
    const grundkoerper = kandidaten[0];
    if (!grundkoerper) continue;
    const einbauteile: Einbauteil[] = teile.filter((t) => t !== grundkoerper);
    fertigteile.push({
      id: asmId,
      name: text(zeile(asmId)['Name']) ?? grundkoerper.name,
      platzierung: platzierung(asmId),
      grundkoerper,
      durchbrueche: durchbruecheVon(grundkoerper.id),
      einbauteile,
    });
    verbraucht.add(asmId);
    for (const t of teile) verbraucht.add(t.id);
  }

  // 2. Eigenständige Betonteile außerhalb von Baugruppen. Einbauteile hängen ggf. per Aggregation daran.
  for (const klasse of BETONKLASSEN) {
    for (const id of ids(ifc.GetLineIDsWithType(modellId, klasse, false))) {
      if (verbraucht.has(id)) continue;
      const grundkoerper = element(id);
      if (!grundkoerper) continue;
      const einbauteile = teileVon(id).flatMap((tid) => {
        const el = element(tid);
        return el ? [el] : [];
      });
      fertigteile.push({
        id,
        name: grundkoerper.name,
        platzierung: platzierung(id),
        grundkoerper,
        durchbrueche: durchbruecheVon(id),
        einbauteile,
      });
      verbraucht.add(id);
      for (const t of einbauteile) verbraucht.add(t.id);
    }
  }

  for (const f of fertigteile) for (const d of f.durchbrueche) verbraucht.add(d.id);
  const sonstige = [...netze.keys()].filter((id) => !verbraucht.has(id)).flatMap((id) => {
    const el = element(id);
    return el ? [el] : [];
  });

  return { schema: ifc.GetModelSchema(modellId), fertigteile, sonstige };
}

/**
 * Wandelt ein web-ifc-Netz in Weltkoordinaten um.
 * web-ifc liefert Meter und Y-oben: (X, Y, Z) = (x, z, −y). Wir wollen mm und Z-oben.
 */
function netzAus(ifc: W.IfcAPI, modellId: number, mesh: W.FlatMesh): Netz {
  const positionen: number[] = [];
  const indizes: number[] = [];
  for (let g = 0; g < mesh.geometries.size(); g++) {
    const pg = mesh.geometries.get(g);
    const geo = ifc.GetGeometry(modellId, pg.geometryExpressID);
    const v = ifc.GetVertexArray(geo.GetVertexData(), geo.GetVertexDataSize());
    const ix = ifc.GetIndexArray(geo.GetIndexData(), geo.GetIndexDataSize());
    const m = pg.flatTransformation;
    const basis = positionen.length / 3;
    for (let k = 0; k + 5 < v.length; k += 6) {
      const x = v[k] ?? 0, y = v[k + 1] ?? 0, z = v[k + 2] ?? 0;
      const wx = (m[0] ?? 0) * x + (m[4] ?? 0) * y + (m[8] ?? 0) * z + (m[12] ?? 0);
      const wy = (m[1] ?? 0) * x + (m[5] ?? 0) * y + (m[9] ?? 0) * z + (m[13] ?? 0);
      const wz = (m[2] ?? 0) * x + (m[6] ?? 0) * y + (m[10] ?? 0) * z + (m[14] ?? 0);
      positionen.push(wx * 1000, 0 - wz * 1000, wy * 1000); // 0 − … vermeidet −0
    }
    for (const i of ix) indizes.push(basis + i);
    geo.delete();
  }
  return { positions: new Float32Array(positionen), indices: new Uint32Array(indizes) };
}

/** Faktor von Datei-Längeneinheit zu Millimetern. */
function laengenfaktorMm(ifc: W.IfcAPI, modellId: number): number {
  const praefix: Record<string, number> = { MILLI: 1, CENTI: 10, DECI: 100, KILO: 1e6 };
  for (const id of ids(ifc.GetLineIDsWithType(modellId, W.IFCUNITASSIGNMENT))) {
    for (const uid of referenzen((ifc.GetLine(modellId, id) as Roh)['Units'])) {
      const u = ifc.GetLine(modellId, uid) as Roh;
      if (text(u['UnitType']) !== 'LENGTHUNIT') continue;
      if (Number(u['type']) === W.IFCSIUNIT) {
        const p = text(u['Prefix']);
        return p === undefined ? 1000 : (praefix[p] ?? 1000);
      }
      if (Number(u['type']) === W.IFCCONVERSIONBASEDUNIT) {
        const fid = referenz(u['ConversionFactor']);
        if (fid === undefined) break;
        const mwk = ifc.GetLine(modellId, fid) as Roh;
        const wert = (mwk['ValueComponent'] as Roh | undefined)?.['value'];
        // ConversionFactor ist in Metern angegeben (z. B. Fuß = 0.3048).
        if (typeof wert === 'number') return wert * 1000;
      }
    }
  }
  return 1000;
}

function* ids(v: W.Vector<number>): Generator<number> {
  for (let i = 0; i < v.size(); i++) yield v.get(i);
}

function referenz(wert: unknown): number | undefined {
  const v = (wert as Roh | null | undefined)?.['value'];
  return typeof v === 'number' ? v : undefined;
}

function referenzen(wert: unknown): number[] {
  if (Array.isArray(wert)) return wert.flatMap((w) => { const r = referenz(w); return r === undefined ? [] : [r]; });
  const r = referenz(wert);
  return r === undefined ? [] : [r];
}

function text(wert: unknown): string | undefined {
  const v = (wert as Roh | null | undefined)?.['value'];
  return typeof v === 'string' ? v : undefined;
}

function matrix4(m: readonly number[]): Matrix4 {
  if (m.length !== 16) throw new Error(`Platzierungsmatrix hat ${m.length} statt 16 Werte`);
  return [
    m[0] ?? 0, m[1] ?? 0, m[2] ?? 0, m[3] ?? 0, m[4] ?? 0, m[5] ?? 0, m[6] ?? 0, m[7] ?? 0,
    m[8] ?? 0, m[9] ?? 0, m[10] ?? 0, m[11] ?? 0, m[12] ?? 0, m[13] ?? 0, m[14] ?? 0, m[15] ?? 0,
  ];
}
