import * as THREE from 'three';

/** T1: leere 3D-Ansicht und Datei-Auswahl. Laden und Anzeigen folgen in T2/T3. */
function start(): void {
  const container = document.getElementById('ansicht');
  const status = document.getElementById('status');
  const knopf = document.getElementById('oeffnen');
  const eingabe = document.getElementById('datei');
  if (!container || !status || !knopf || !(eingabe instanceof HTMLInputElement)) {
    throw new Error('Grundgerüst der Oberfläche fehlt');
  }

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(window.devicePixelRatio);
  container.appendChild(renderer.domElement);
  const szene = new THREE.Scene();
  szene.background = new THREE.Color(0xf2f2f2);
  const kamera = new THREE.PerspectiveCamera(45, 1, 10, 1e6);
  kamera.position.set(6000, -8000, 5000);
  kamera.up.set(0, 0, 1);
  kamera.lookAt(0, 0, 0);
  szene.add(new THREE.GridHelper(10000, 10).rotateX(Math.PI / 2));

  const groesse = (): void => {
    const { clientWidth: b, clientHeight: h } = container;
    renderer.setSize(b, h, false);
    kamera.aspect = b / Math.max(h, 1);
    kamera.updateProjectionMatrix();
    renderer.render(szene, kamera);
  };
  new ResizeObserver(groesse).observe(container);

  knopf.addEventListener('click', () => { eingabe.click(); });
  eingabe.addEventListener('change', () => {
    const datei = eingabe.files?.[0];
    status.textContent = datei ? `${datei.name} ausgewählt (Laden folgt in T2)` : 'Keine Datei geladen';
  });
}

start();
