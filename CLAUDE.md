# IFC-Viewer für Betonfertigteile

Desktop-App (Tauri, macOS zuerst, später Windows), die IFC-Dateien öffnet und Betonfertigteile automatisch bemaßt: Außenmaße, Durchbrüche, Einbauteile, im 3D-Viewer und als 2D-Werkplan mit PDF-Export.

- Fachsprache: `docs/GLOSSARY.md` (verbindlich für Code und Gespräche)
- Entscheidungen: `docs/ADR/`
- Standards: `docs/CODING_STANDARDS.md`

## Befehle

- `npm run check` – Typecheck, Lint, Tests. Muss vor jedem Commit grün sein.
- `npm run test:a11y` – Barrierefreiheit im echten Browser (axe-core + Tastatur-Durchlauf)
- `npm run dev` – Web-Oberfläche im Browser (ohne Tauri)
- `npm run tauri dev` / `npm run tauri build` – Desktop-App
- `python3 scripts/make_fixtures.py` – Test-IFCs neu erzeugen (braucht `pip install ifcopenshell numpy`)

## Arbeitsweise

Kleine Tickets, jedes in einer fokussierten Session. Wiederkehrende Review-Kommentare werden zu Lint-Regeln oder Tests, nicht zu Prosa.
