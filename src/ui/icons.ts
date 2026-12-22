/**
 * Feste Strich-Icons (24 × 24, currentColor), eigene Zeichnungen.
 * Rein dekorativ: Knöpfe tragen immer zusätzlich einen sichtbaren oder zugänglichen Text.
 */
const pfade = {
  oeffnen: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v1"/><path d="M3 7v11a1 1 0 0 0 1 1h14.5a1 1 0 0 0 1-.8L21.8 11H6.6a1 1 0 0 0-1 .8L3.5 19"/>',
  modell: '<path d="M12 3 4 7.5v9L12 21l8-4.5v-9L12 3Z"/><path d="M4 7.5 12 12l8-4.5M12 12v9"/>',
  bemassen: '<path d="M3 17h18"/><path d="M3 14v6M21 14v6"/><path d="M7 17v-2M11 17v-3M15 17v-2M19 17v-3"/><path d="M6 4h12v6H6z"/>',
  werkplan: '<path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4"/><path d="M9 12h7M9 16h7M9 8h3"/>',
  iso: '<path d="M12 3 4 7.5v9L12 21l8-4.5v-9L12 3Z"/><path d="M4 7.5 12 12l8-4.5M12 12v9"/>',
  vorne: '<rect x="4" y="6" width="16" height="12" rx="1"/><path d="M9 10h6v4H9z"/>',
  oben: '<path d="M4 8 12 4l8 4-8 4-8-4Z"/><path d="M4 8v2l8 4 8-4V8"/>',
  seite: '<rect x="9" y="4" width="6" height="16" rx="1"/><path d="M5 12h2M17 12h2"/>',
  einzeln: '<path d="M12 7 7 9.5v5l5 2.5 5-2.5v-5L12 7Z"/><path d="M7 9.5 12 12l5-2.5M12 12v5"/><path d="M3 7V4h3M18 4h3v3M21 17v3h-3M6 20H3v-3"/>',
  datei: '<path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4"/><path d="M9 14l2 2 4-4"/>',
} as const;

export type IconName = keyof typeof pfade;

export function icon(name: IconName): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.setAttribute('class', 'icon');
  // Konstante, eigene Pfaddaten; keine Fremdinhalte.
  svg.innerHTML = pfade[name];
  return svg;
}

/** Setzt Icons in alle Elemente mit data-icon. */
export function iconsEinsetzen(wurzel: ParentNode = document): void {
  for (const el of wurzel.querySelectorAll<HTMLElement>('[data-icon]')) {
    const name = el.dataset['icon'];
    if (name !== undefined && name in pfade) el.prepend(icon(name as IconName));
  }
}
