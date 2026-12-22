/**
 * Beschriftungen entwirren: von sich überdeckenden Beschriftungen bleibt nur die wichtigste sichtbar.
 * Reine Funktion auf Bildschirm-Rechtecken (Pixel), damit sie ohne Browser testbar ist.
 * Ausgeblendete Maße stehen weiter in der Maßtabelle.
 */
export interface Etikett {
  /** Mittelpunkt in Pixeln. */
  readonly x: number;
  readonly y: number;
  readonly breite: number;
  readonly hoehe: number;
  /** Höher = wichtiger: Gesamtmaß vor Teilmaß vor Kürzel. */
  readonly prioritaet: number;
}

/** Gibt für jedes Etikett zurück, ob es sichtbar bleibt. Bei gleicher Priorität gewinnt das frühere. */
export function sichtbareEtiketten(etiketten: readonly Etikett[], abstand = 2): boolean[] {
  const reihenfolge = etiketten.map((_, i) => i).sort((a, b) => (etiketten[b]?.prioritaet ?? 0) - (etiketten[a]?.prioritaet ?? 0) || a - b);
  const sichtbar = etiketten.map(() => false);
  const belegt: Etikett[] = [];
  for (const i of reihenfolge) {
    const e = etiketten[i];
    if (!e) continue;
    const ueberlappt = belegt.some((o) =>
      Math.abs(o.x - e.x) * 2 < o.breite + e.breite + 2 * abstand && Math.abs(o.y - e.y) * 2 < o.hoehe + e.hoehe + 2 * abstand);
    if (ueberlappt) continue;
    sichtbar[i] = true;
    belegt.push(e);
  }
  return sichtbar;
}
