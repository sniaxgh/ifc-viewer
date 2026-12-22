/**
 * Maßzahlen wie auf Fertigteilplänen: unter 1 m in cm, ab 1 m in m mit zwei Stellen,
 * die Millimeter hochgestellt. 2795 → „2.79⁵“, 685 → „68⁵“, 200 → „20“, 1300 → „1.30“.
 */
const HOCH = ['⁰', '¹', '²', '³', '⁴', '⁵', '⁶', '⁷', '⁸', '⁹'] as const;

export function planMass(mm: number): string {
  const gerundet = Math.round(Math.abs(mm));
  const vorzeichen = mm < 0 && gerundet > 0 ? '−' : '';
  const cm = Math.floor(gerundet / 10);
  const rest = gerundet % 10;
  const zahl = cm >= 100 ? `${Math.floor(cm / 100)}.${String(cm % 100).padStart(2, '0')}` : String(cm);
  return `${vorzeichen}${zahl}${rest === 0 ? '' : HOCH[rest] ?? ''}`;
}
