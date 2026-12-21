# ADR-001: Tech-Stack

- Status: angenommen
- Datum: 2026-12-21

## Entscheidung

Tauri 2 als Desktop-Hülle, TypeScript im strikten Modus, IFC-Parsing und Geometrie mit web-ifc (WebAssembly), Darstellung mit Three.js, Werkplan als selbst erzeugtes SVG, PDF daraus.

## Kontext

Erst macOS, später Windows, ohne zweiten Neubau. Die Bemaßungslogik ist der wertvolle Teil und muss unabhängig vom Viewer deterministisch testbar sein.

## Begründung

- Tauri baut aus einer Codebasis native Apps für macOS und Windows mit kleinen Installern.
- web-ifc liest IFC2x3 und IFC4 herstellerneutral und liefert Dreiecksnetze pro Element.
- Die Bemaßung ist eine reine TypeScript-Bibliothek ohne UI und damit per Unit- und Boundary-Test prüfbar.

## Verworfene Alternativen

- Python + IfcOpenShell + Qt: geometrisch stärker, Verpackung für zwei Plattformen deutlich aufwändiger. IfcOpenShell wird nur zum Erzeugen der Test-Fixtures genutzt.
- Electron: gleiche Webtechnik, viel größere Installer. Ausweichweg, falls WebKit auf dem Mac Probleme macht.
- Native Swift + separater Windows-Client: doppelter Aufwand.

## Folgen

- Schwer umkehrbar ist die Geometrie-Bibliothek. `src/core/ifc-import` kapselt web-ifc hinter der Schnittstelle in `src/core/model`. Eine ESLint-Regel verbietet web-ifc-Importe außerhalb dieses Moduls.
- `src/core/bemassung` darf weder three, web-ifc noch Tauri importieren (ESLint-Regel).
