/**
 * Anpassungen für die Android-App, unabhängig von der übrigen Oberfläche.
 *
 * Android kennt keinen MIME-Typ für .ifc. Mit accept=".ifc" graut die Dateiauswahl
 * IFC-Dateien deshalb je nach Gerät aus. Auf Android darf jede Datei gewählt werden,
 * der Import prüft den Inhalt ohnehin.
 */
export function istAndroid(userAgent: string): boolean {
  return /\bAndroid\b/i.test(userAgent);
}

export function passeDateiauswahlAn(eingabe: HTMLInputElement, userAgent: string): void {
  if (istAndroid(userAgent)) eingabe.removeAttribute('accept');
}

if (typeof document !== 'undefined') {
  const eingabe = document.getElementById('datei');
  if (eingabe instanceof HTMLInputElement) passeDateiauswahlAn(eingabe, navigator.userAgent);
}
