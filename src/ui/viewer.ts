import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { bemasse } from '../core/bemassung';
import { sichtbareEtiketten } from './entwirren';
import type { Element, Fertigteil, Modell } from '../core/model';

/** Blickrichtungen der Ansichtsknöpfe, bezogen auf das Bauteil-Koordinatensystem. */
export type Blickrichtung = 'iso' | 'vorne' | 'oben' | 'seite';

/** Rolle eines Elements in der Anzeige; bestimmt die Farbe. */
type Rolle = 'grundkoerper' | 'einbauteil' | 'durchbruch' | 'sonstige';

/** Betongrau, Einbauteile in Signalorange, Durchbrüche blau wie ihre Maßketten. */
const FARBEN: Record<Rolle, number> = {
  grundkoerper: 0xc7c4bc,
  einbauteil: 0xe8771e,
  durchbruch: 0x3b82f6,
  sonstige: 0xe4e4e7,
};
const AUSWAHL_FARBE = 0x7fb8a4;

interface Eintrag {
  readonly elementId: number;
  readonly mesh: THREE.Mesh;
  readonly rolle: Rolle;
  readonly fertigteil: Fertigteil | undefined;
}

/** 3D-Ansicht: zeigt ein Modell, meldet angeklickte Fertigteile. */
export class Viewer3D {
  // Transparent: den Hintergrundverlauf liefert das CSS (Hell- und Dunkelmodus).
  private readonly renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  private readonly szene = new THREE.Scene();
  private readonly kamera = new THREE.PerspectiveCamera(40, 1, 10, 1e7);
  private readonly steuerung: OrbitControls;
  private readonly modellGruppe = new THREE.Group();
  /** Zusätzliche Inhalte anderer Module (z. B. Maßlinien in T6). */
  readonly ueberlagerung = new THREE.Group();
  private eintraege: Eintrag[] = [];
  private ausgewaehlt: Fertigteil | undefined;
  private zeichnenAngefordert = false;

  /**
   * @param beiTeilKlick Klick auf ein Teil des gewählten Fertigteils (Einbauteil, Durchbruch; undefined = Grundkörper).
   *   Gibt true zurück, wenn der Klick damit erledigt ist.
   */
  constructor(
    private readonly container: HTMLElement,
    private readonly beiAuswahl: (f: Fertigteil | undefined) => void,
    private readonly beiTeilKlick: (elementId: number | undefined) => boolean = () => false,
  ) {
    this.renderer.setPixelRatio(window.devicePixelRatio);
    const leinwand = this.renderer.domElement;
    // Fokussierbar und benannt, damit Tastatur- und Screenreader-Nutzer die Ansicht erreichen.
    leinwand.tabIndex = 0;
    leinwand.setAttribute('role', 'img');
    leinwand.setAttribute('aria-roledescription', '3D-Ansicht');
    leinwand.setAttribute('aria-describedby', 'ansicht-hilfe');
    this.beschreibe('3D-Ansicht, noch kein Modell geladen');
    container.appendChild(leinwand);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.kamera.up.set(0, 0, 1);
    this.kamera.position.set(6000, -8000, 5000);
    // Studiolicht: weiches Himmelslicht, Hauptlicht schräg vorne, Gegenlicht für Kantenzeichnung.
    this.szene.add(new THREE.HemisphereLight(0xffffff, 0x6b6660, 2.4));
    const sonne = new THREE.DirectionalLight(0xffffff, 1.6);
    sonne.position.set(1, -2, 3);
    const gegenlicht = new THREE.DirectionalLight(0xdfe8ff, 0.6);
    gegenlicht.position.set(-2, 3, 1);
    this.szene.add(gegenlicht);
    this.szene.add(sonne, this.modellGruppe, this.ueberlagerung);

    this.steuerung = new OrbitControls(this.kamera, this.renderer.domElement);
    this.steuerung.addEventListener('change', () => { this.zeichnen(); });
    new ResizeObserver(() => { this.groesseAnpassen(); }).observe(container);
    this.klickAuswahl();
    this.tastatur();
  }

  /** Setzt den Namen der 3D-Ansicht für Screenreader. */
  beschreibe(text: string): void {
    this.renderer.domElement.setAttribute('aria-label', text);
  }

  /**
   * Tastatursteuerung, wenn die Ansicht den Fokus hat:
   * Pfeiltasten drehen, Umschalt + Pfeiltasten verschieben, Plus/Minus zoomen, F passt ein.
   */
  private tastatur(): void {
    const el = this.renderer.domElement;
    el.addEventListener('keydown', (e) => {
      const ziel = this.steuerung.target;
      const versatz = this.kamera.position.clone().sub(ziel);
      const kugel = new THREE.Spherical().setFromVector3(new THREE.Vector3(versatz.x, versatz.z, -versatz.y));
      const schritt = THREE.MathUtils.degToRad(10);
      const verschieben = (dx: number, dy: number): void => {
        const rechts = new THREE.Vector3().setFromMatrixColumn(this.kamera.matrix, 0);
        const hoch = new THREE.Vector3().setFromMatrixColumn(this.kamera.matrix, 1);
        const weg = rechts.multiplyScalar(dx).add(hoch.multiplyScalar(dy)).multiplyScalar(versatz.length() * 0.05);
        this.kamera.position.add(weg);
        ziel.add(weg);
      };
      let behandelt = true;
      switch (e.key) {
        case 'ArrowLeft': if (e.shiftKey) verschieben(-1, 0); else kugel.theta -= schritt; break;
        case 'ArrowRight': if (e.shiftKey) verschieben(1, 0); else kugel.theta += schritt; break;
        case 'ArrowUp': if (e.shiftKey) verschieben(0, 1); else kugel.phi = Math.max(0.05, kugel.phi - schritt); break;
        case 'ArrowDown': if (e.shiftKey) verschieben(0, -1); else kugel.phi = Math.min(Math.PI - 0.05, kugel.phi + schritt); break;
        case '+': case '=': kugel.radius *= 0.85; break;
        case '-': case '_': kugel.radius /= 0.85; break;
        case 'f': case 'F': case 'Home': this.einpassen(this.ausgewaehlt); return;
        default: behandelt = false;
      }
      if (!behandelt) return;
      e.preventDefault();
      if (!e.shiftKey || e.key === '+' || e.key === '-') {
        // Zurück in Z-oben-Koordinaten (Spherical rechnet mit Y oben).
        const v = new THREE.Vector3().setFromSpherical(kugel);
        this.kamera.position.set(ziel.x + v.x, ziel.y - v.z, ziel.z + v.y);
      }
      this.kamera.lookAt(ziel);
      this.steuerung.update();
      this.zeichnen();
    });
  }

  zeigeModell(modell: Modell): void {
    for (const e of this.eintraege) {
      e.mesh.geometry.dispose();
      (e.mesh.material as THREE.Material).dispose();
    }
    this.modellGruppe.clear();
    this.eintraege = [];
    this.ausgewaehlt = undefined;
    this.einzeln = undefined;

    for (const f of modell.fertigteile) {
      this.fuegeHinzu(f.grundkoerper, 'grundkoerper', f);
      for (const e of f.einbauteile) this.fuegeHinzu(e, 'einbauteil', f);
      for (const d of f.durchbrueche) this.fuegeHinzu(d, 'durchbruch', f);
    }
    for (const s of modell.sonstige) this.fuegeHinzu(s, 'sonstige', undefined);
    this.einpassen();
  }

  waehleAus(f: Fertigteil | undefined): void {
    this.ausgewaehlt = f;
    for (const e of this.eintraege) {
      const mat = e.mesh.material as THREE.MeshStandardMaterial;
      const aktiv = f !== undefined && e.fertigteil === f && e.rolle === 'grundkoerper';
      mat.color.setHex(aktiv ? AUSWAHL_FARBE : FARBEN[e.rolle]);
      if (e.rolle === 'grundkoerper') {
        // Ausgewählter Grundkörper wird durchscheinend, damit einbetonierte Einbauteile sichtbar sind.
        mat.transparent = aktiv;
        mat.opacity = aktiv ? 0.45 : 1;
        mat.depthWrite = !aktiv;
        mat.needsUpdate = true;
      }
    }
    this.zeichnen();
  }

  private einzeln: Fertigteil | undefined;

  /** Hebt Teile (Einbauteile, Durchbrüche) farbig hervor; leere Menge nimmt die Hervorhebung zurück. */
  hebeHervor(elementIds: ReadonlySet<number>): void {
    for (const e of this.eintraege) {
      if (e.rolle === 'grundkoerper' || e.rolle === 'sonstige') continue;
      const mat = e.mesh.material as THREE.MeshStandardMaterial;
      const an = elementIds.has(e.elementId);
      mat.emissive.setHex(an ? 0xffc400 : 0x000000);
      mat.emissiveIntensity = an ? 0.8 : 0;
      if (e.rolle === 'durchbruch') mat.opacity = an ? 0.55 : 0.25;
    }
    this.zeichnen();
  }

  /**
   * Einzelansicht: zeigt nur dieses Fertigteil (mit Durchbrüchen und Einbauteilen) und blendet alles andere aus.
   * undefined zeigt wieder das ganze Modell.
   */
  zeigeEinzeln(f: Fertigteil | undefined): void {
    this.einzeln = f;
    for (const e of this.eintraege) e.mesh.visible = f === undefined || e.fertigteil === f;
    this.einpassen(f);
  }

  private blick: Blickrichtung = 'iso';

  /** Wechselt die Blickrichtung; bezieht sich auf das ausgewählte Fertigteil, sonst auf die Weltachsen. */
  setzeBlick(blick: Blickrichtung): void {
    this.blick = blick;
    this.einpassen(this.ausgewaehlt);
  }

  /** Kamera auf das ganze Modell oder ein Fertigteil ausrichten. */
  einpassen(f?: Fertigteil): void {
    const box = new THREE.Box3();
    for (const e of this.eintraege) if (e.mesh.visible && (!f || e.fertigteil === f)) box.expandByObject(e.mesh);
    if (box.isEmpty()) return;
    // Maßketten samt Namen gehören mit ins Bild.
    for (const kind of this.ueberlagerung.children) for (const o of kind.children) if (!(o instanceof THREE.Sprite)) box.expandByObject(o);
    const mitte = box.getCenter(new THREE.Vector3());
    const richtung = this.richtung(f);
    const abstand = this.passenderAbstand(box, mitte, richtung);
    // Unten liegt die Legende: Bild etwas nach oben schieben.
    const vorne = richtung.clone().negate();
    const oben = new THREE.Vector3().crossVectors(new THREE.Vector3().crossVectors(vorne, this.kamera.up).normalize(), vorne).normalize();
    mitte.addScaledVector(oben, -abstand * Math.tan(THREE.MathUtils.degToRad(this.kamera.fov / 2)) * 0.1);
    this.kamera.position.copy(mitte).addScaledVector(richtung, abstand);
    this.kamera.near = Math.max(abstand / 1000, 1);
    this.kamera.far = abstand * 100;
    this.kamera.updateProjectionMatrix();
    this.steuerung.target.copy(mitte);
    this.steuerung.update();
    this.zeichnen();
  }

  /**
   * Kleinster Kameraabstand, bei dem alle Ecken der Box ins Bild passen (enger als eine Hüllkugel,
   * damit flache Teile wie Decken nicht winzig erscheinen). Etwas Rand für Legende und Knöpfe.
   */
  private passenderAbstand(box: THREE.Box3, mitte: THREE.Vector3, richtung: THREE.Vector3): number {
    const vorne = richtung.clone().negate();
    const rechts = new THREE.Vector3().crossVectors(vorne, this.kamera.up).normalize();
    const oben = new THREE.Vector3().crossVectors(rechts, vorne).normalize();
    const tanV = Math.tan(THREE.MathUtils.degToRad(this.kamera.fov / 2)) * 0.82;
    const tanH = tanV * this.kamera.aspect * (0.9 / 0.82);
    let abstand = 1;
    for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
      const v = new THREE.Vector3(x, y, z).sub(mitte);
      const tiefe = v.dot(richtung);
      abstand = Math.max(abstand, tiefe + Math.abs(v.dot(rechts)) / tanH, tiefe + Math.abs(v.dot(oben)) / tanV);
    }
    return abstand;
  }

  private richtung(f: Fertigteil | undefined): THREE.Vector3 {
    let x = new THREE.Vector3(1, 0, 0), y = new THREE.Vector3(0, 1, 0);
    if (f) {
      const k = bemasse(f).koordinatensystem;
      x = new THREE.Vector3(...k.x);
      y = new THREE.Vector3(...k.y);
    }
    const z = new THREE.Vector3(0, 0, 1);
    switch (this.blick) {
      case 'vorne': return y.clone().negate();
      // Leicht gekippt, damit „oben“ nicht mit der Hochachse der Kamera zusammenfällt.
      case 'oben': return z.clone().addScaledVector(y, -0.001).normalize();
      case 'seite': return x.clone().negate();
      case 'iso': return x.multiplyScalar(0.55).addScaledVector(y, -0.7).addScaledVector(z, 0.45).normalize();
    }
  }

  zeichnen(): void {
    if (this.zeichnenAngefordert) return;
    this.zeichnenAngefordert = true;
    requestAnimationFrame(() => {
      this.zeichnenAngefordert = false;
      this.entwirren();
      this.renderer.render(this.szene, this.kamera);
    });
  }

  /** Blendet Maßbeschriftungen aus, die von wichtigeren verdeckt würden; nach jeder Kamerabewegung neu. */
  private entwirren(): void {
    const sprites: THREE.Sprite[] = [];
    this.ueberlagerung.traverse((o) => { if (o instanceof THREE.Sprite) sprites.push(o as THREE.Sprite); });
    if (sprites.length === 0) return;
    this.kamera.updateMatrixWorld();
    const { clientWidth: b, clientHeight: h } = this.container;
    const proPixel = 2 * Math.tan(THREE.MathUtils.degToRad(this.kamera.fov / 2)) / Math.max(h, 1);
    const p = new THREE.Vector3();
    const etiketten = sprites.map((s) => {
      s.getWorldPosition(p);
      const tiefe = p.distanceTo(this.kamera.position);
      p.project(this.kamera);
      const massstab = 1 / (tiefe * proPixel);
      const prioritaet: unknown = s.userData['prioritaet'];
      return {
        x: (p.x + 1) / 2 * b, y: (1 - p.y) / 2 * h,
        breite: s.scale.x * massstab, hoehe: s.scale.y * massstab,
        prioritaet: typeof prioritaet === 'number' ? prioritaet : 0,
      };
    });
    sichtbareEtiketten(etiketten).forEach((sichtbar, i) => { const s = sprites[i]; if (s) s.visible = sichtbar; });
  }

  private fuegeHinzu(el: Element, rolle: Rolle, fertigteil: Fertigteil | undefined): void {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(el.netz.positions, 3));
    geo.setIndex(new THREE.BufferAttribute(el.netz.indices, 1));
    geo.computeVertexNormals();
    const durchsichtig = rolle === 'durchbruch';
    const mat = new THREE.MeshStandardMaterial({
      color: FARBEN[rolle],
      roughness: rolle === 'einbauteil' ? 0.45 : 0.9,
      metalness: rolle === 'einbauteil' ? 0.3 : 0,
      transparent: durchsichtig,
      opacity: durchsichtig ? 0.25 : 1,
      depthWrite: !durchsichtig,
      side: THREE.DoubleSide,
      flatShading: true,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = el.name;
    this.modellGruppe.add(mesh);
    if (rolle === 'grundkoerper') {
      const kanten = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 25), new THREE.LineBasicMaterial({ color: 0x3f3f46, transparent: true, opacity: 0.7 }));
      mesh.add(kanten);
    }
    this.eintraege.push({ elementId: el.id, mesh, rolle, fertigteil });
  }

  private klickAuswahl(): void {
    const strahl = new THREE.Raycaster();
    let start: { x: number; y: number } | undefined;
    const el = this.renderer.domElement;
    el.addEventListener('pointerdown', (e) => { start = { x: e.clientX, y: e.clientY }; });
    el.addEventListener('pointerup', (e) => {
      // Nur echte Klicks, kein Drehen. Finger zittern mehr als Mäuse.
      const toleranz = e.pointerType === 'touch' ? 12 : 4;
      if (!start || Math.hypot(e.clientX - start.x, e.clientY - start.y) > toleranz) return;
      const r = el.getBoundingClientRect();
      const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      strahl.setFromCamera(ndc, this.kamera);
      // Ausgeblendete Teile (Einzelansicht) sind nicht anklickbar.
      // Durchbrüche nur am gewählten Fertigteil, sonst würden sie Klicks auf andere Teile abfangen.
      const sichtbar = this.eintraege.filter((x) => x.mesh.visible && (x.rolle !== 'durchbruch' || x.fertigteil === this.ausgewaehlt)).map((x) => x.mesh);
      const alle = strahl.intersectObjects(sichtbar, false).flatMap((t) => this.eintraege.filter((x) => x.mesh === t.object));
      // Der gewählte Grundkörper ist durchscheinend: einbetonierte Teile dahinter gehen vor,
      // aber nur bis zum ersten undurchsichtigen Hindernis (z. B. ein anderes Fertigteil davor).
      const durchsichtig = (x: Eintrag): boolean => x.rolle === 'durchbruch' || (x.rolle === 'grundkoerper' && x.fertigteil === this.ausgewaehlt);
      const hindernis = alle.findIndex((x) => !durchsichtig(x) && x.fertigteil !== this.ausgewaehlt);
      const erreichbar = hindernis < 0 ? alle : alle.slice(0, hindernis);
      const eintrag = erreichbar.find((x) => x.fertigteil === this.ausgewaehlt && x.rolle !== 'grundkoerper') ?? alle[0];
      // In der Einzelansicht bleibt das gezeigte Teil gewählt, auch bei Klick ins Leere.
      if (eintrag && this.ausgewaehlt && eintrag.fertigteil === this.ausgewaehlt
        && this.beiTeilKlick(eintrag.rolle === 'grundkoerper' ? undefined : eintrag.elementId)) return;
      const f = eintrag?.fertigteil ?? this.einzeln;
      if (this.einzeln && f === this.ausgewaehlt) return;
      this.waehleAus(f === this.ausgewaehlt ? undefined : f);
      this.beiAuswahl(this.ausgewaehlt);
    });
  }

  private groesseAnpassen(): void {
    const { clientWidth: b, clientHeight: h } = this.container;
    this.renderer.setSize(b, h, false);
    this.kamera.aspect = b / Math.max(h, 1);
    this.kamera.updateProjectionMatrix();
    this.zeichnen();
  }
}
