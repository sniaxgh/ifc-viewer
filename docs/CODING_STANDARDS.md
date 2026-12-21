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
6. **Fertig heißt**: `npm run check` ist grün (Typecheck, Lint, Tests).
