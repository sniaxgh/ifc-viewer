# Coding Standards

Was hier steht, wird möglichst durch Werkzeuge erzwungen. Steht eine Regel nur als Text hier, ist das ein Kandidat für eine Lint-Regel oder einen Test.

1. **Fachsprache**: Bezeichner folgen `docs/GLOSSARY.md`. Neue Fachbegriffe zuerst dort eintragen.
2. **Typen**: `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`. Kein `any`, kein `as unknown as`, keine `@ts-ignore` (ESLint `strictTypeChecked`).
3. **Modul-Grenzen** (ADR-001, per ESLint erzwungen):
   - `core/model`: reine Datentypen, keine Abhängigkeiten.
   - `core/bemassung`: reine Funktionen auf `core/model`. Kein three, kein web-ifc, kein Tauri.
   - `core/ifc-import`: einziger Ort, der web-ifc kennt. Liefert `core/model`.
   - `ui/*`: Viewer, Werkplan, App-Shell.
4. **Einheiten**: Alle Längen in Millimetern als `number`. Umrechnung passiert ausschließlich in `core/ifc-import`.
5. **Tests**: Verhalten von außen testen (Boundary-Tests gegen die öffentliche Funktion eines Moduls), keine gespiegelten Implementierungsdetails. Sollmaße stammen aus `test/fixtures/sollmasse.json`, erzeugt von `scripts/make_fixtures.py`.
6. **Barrierefreiheit** (WCAG 2.1 AA, per `npm run test:a11y` in CI geprüft):
   - Alles per Tastatur bedienbar, Fokus sichtbar; neue Bedienelemente sind echte `<button>`/`<input>`.
   - Information nie nur über Farbe (Maßketten: Farbe **und** Strichart **und** Beschriftung).
   - Alles, was die 3D-Ansicht oder der Werkplan zeigt, steht auch als Text im Dokument (Maßtabelle).
   - Oberflächenfarben nur über die Tokens in `src/ui/style.css`; hell **und** dunkel werden von `test:a11y` geprüft. Die 3D-Zeichenfläche bleibt in beiden Modi hell (gleiche Maßfarben wie im Werkplan).
   - Bedienelemente über der 3D-Ansicht brauchen `z-index`, sonst verdeckt sie das Canvas (Test: Mausklick auf Blickrichtung).
   - Größen in `rem`, Knöpfe mindestens 44 px hoch.
7. **Fertig heißt**: `npm run check` und `npm run test:a11y` sind grün.
