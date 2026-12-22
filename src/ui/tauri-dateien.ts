/**
 * Dateiname für die Anzeige. Android übergibt content://-Adressen, deren letzter Teil
 * oft nur eine Nummer ist; dann steht dort ein neutraler Name.
 */
export function anzeigename(pfad: string): string {
  const letzter = pfad.split(/[\\/]/).at(-1) ?? pfad;
  let name = letzter;
  try { name = decodeURIComponent(letzter); } catch { /* Name bleibt kodiert */ }
  name = name.split(/[\\/:]/).at(-1) ?? name;
  return pfad.startsWith('content://') && !/\.ifc$/i.test(name) ? 'Geöffnete Datei.ifc' : name;
}

/** Öffnen per Doppelklick auf eine .ifc-Datei (Dateizuordnung). Nur in der Desktop-App aktiv. */
export async function beiZugeordnetenDateien(oeffne: (datei: File) => Promise<void>): Promise<void> {
  if (!('__TAURI_INTERNALS__' in window)) return;
  const { invoke } = await import('@tauri-apps/api/core');
  const { listen } = await import('@tauri-apps/api/event');

  const abholen = async (): Promise<void> => {
    const pfade = await invoke<string[]>('ausstehende_dateien');
    const pfad = pfade.at(-1);
    if (pfad === undefined) return;
    const daten = await invoke<ArrayBuffer>('lies_ifc', { pfad });
    const name = anzeigename(pfad);
    await oeffne(new File([daten], name));
  };

  await listen('dateien-geoeffnet', () => { void abholen(); });
  await abholen();
}
