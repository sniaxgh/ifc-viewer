import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { Element, Fertigteil, Modell } from '../core/model';

/** Rolle eines Elements in der Anzeige; bestimmt die Farbe. */
type Rolle = 'grundkoerper' | 'einbauteil' | 'durchbruch' | 'sonstige';

const FARBEN: Record<Rolle, number> = {
  grundkoerper: 0xb8bcc2,
  einbauteil: 0xe08a1e,
  durchbruch: 0x3b82f6,
  sonstige: 0xdddddd,
};
const AUSWAHL_FARBE = 0x22c55e;

interface Eintrag {
  readonly mesh: THREE.Mesh;
  readonly rolle: Rolle;
  readonly fertigteil: Fertigteil | undefined;
}

/** 3D-Ansicht: zeigt ein Modell, meldet angeklickte Fertigteile. */
export class Viewer3D {
  private readonly renderer = new THREE.WebGLRenderer({ antialias: true });
  private readonly szene = new THREE.Scene();
  private readonly kamera = new THREE.PerspectiveCamera(40, 1, 10, 1e7);
  private readonly steuerung: OrbitControls;
  private readonly modellGruppe = new THREE.Group();
  /** Zusätzliche Inhalte anderer Module (z. B. Maßlinien in T6). */
  readonly ueberlagerung = new THREE.Group();
  private eintraege: Eintrag[] = [];
  private ausgewaehlt: Fertigteil | undefined;
  private zeichnenAngefordert = false;

  constructor(private readonly container: HTMLElement, private readonly beiAuswahl: (f: Fertigteil | undefined) => void) {
    this.renderer.setPixelRatio(window.devicePixelRatio);
    container.appendChild(this.renderer.domElement);
    this.szene.background = new THREE.Color(0xf4f4f5);
    this.kamera.up.set(0, 0, 1);
    this.kamera.position.set(6000, -8000, 5000);
    this.szene.add(new THREE.HemisphereLight(0xffffff, 0x888888, 2.2));
    const sonne = new THREE.DirectionalLight(0xffffff, 1.4);
    sonne.position.set(1, -2, 3);
    this.szene.add(sonne, this.modellGruppe, this.ueberlagerung);

    this.steuerung = new OrbitControls(this.kamera, this.renderer.domElement);
    this.steuerung.addEventListener('change', () => { this.zeichnen(); });
    new ResizeObserver(() => { this.groesseAnpassen(); }).observe(container);
    this.klickAuswahl();
  }

  zeigeModell(modell: Modell): void {
    for (const e of this.eintraege) {
      e.mesh.geometry.dispose();
      (e.mesh.material as THREE.Material).dispose();
    }
    this.modellGruppe.clear();
    this.eintraege = [];
    this.ausgewaehlt = undefined;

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

  /** Kamera auf das ganze Modell oder ein Fertigteil ausrichten. */
  einpassen(f?: Fertigteil): void {
    const box = new THREE.Box3();
    for (const e of this.eintraege) if (!f || e.fertigteil === f) box.expandByObject(e.mesh);
    if (box.isEmpty()) return;
    const mitte = box.getCenter(new THREE.Vector3());
    const radius = box.getSize(new THREE.Vector3()).length() / 2;
    const abstand = radius / Math.sin(THREE.MathUtils.degToRad(this.kamera.fov / 2));
    const richtung = new THREE.Vector3(0.55, -0.7, 0.45).normalize();
    this.kamera.position.copy(mitte).addScaledVector(richtung, abstand);
    this.kamera.near = Math.max(abstand / 1000, 1);
    this.kamera.far = abstand * 100;
    this.kamera.updateProjectionMatrix();
    this.steuerung.target.copy(mitte);
    this.steuerung.update();
    this.zeichnen();
  }

  zeichnen(): void {
    if (this.zeichnenAngefordert) return;
    this.zeichnenAngefordert = true;
    requestAnimationFrame(() => {
      this.zeichnenAngefordert = false;
      this.renderer.render(this.szene, this.kamera);
    });
  }

  private fuegeHinzu(el: Element, rolle: Rolle, fertigteil: Fertigteil | undefined): void {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(el.netz.positions, 3));
    geo.setIndex(new THREE.BufferAttribute(el.netz.indices, 1));
    geo.computeVertexNormals();
    const durchsichtig = rolle === 'durchbruch';
    const mat = new THREE.MeshStandardMaterial({
      color: FARBEN[rolle],
      roughness: 0.85,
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
      const kanten = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 25), new THREE.LineBasicMaterial({ color: 0x52525b }));
      mesh.add(kanten);
    }
    this.eintraege.push({ mesh, rolle, fertigteil });
  }

  private klickAuswahl(): void {
    const strahl = new THREE.Raycaster();
    let start: { x: number; y: number } | undefined;
    const el = this.renderer.domElement;
    el.addEventListener('pointerdown', (e) => { start = { x: e.clientX, y: e.clientY }; });
    el.addEventListener('pointerup', (e) => {
      // Nur echte Klicks, kein Drehen.
      if (!start || Math.hypot(e.clientX - start.x, e.clientY - start.y) > 4) return;
      const r = el.getBoundingClientRect();
      const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      strahl.setFromCamera(ndc, this.kamera);
      const sichtbar = this.eintraege.filter((x) => x.rolle !== 'durchbruch').map((x) => x.mesh);
      const treffer = strahl.intersectObjects(sichtbar, false)[0];
      const eintrag = this.eintraege.find((x) => x.mesh === treffer?.object);
      const f = eintrag?.fertigteil;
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
