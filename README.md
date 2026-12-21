# IFC-Viewer für Betonfertigteile

Desktop-App, die IFC-Dateien öffnet und Betonfertigteile automatisch bemaßt (Außenmaße, Durchbrüche, Einbauteile) – im 3D-Viewer und als 2D-Werkplan mit PDF-Export. macOS zuerst, Windows aus derselben Codebasis.

Stand: Projektgerüst (Ticket T1). Siehe `CLAUDE.md`, `docs/GLOSSARY.md` und `docs/ADR/`.

## Entwicklung

```sh
npm ci
npm run check        # Typecheck, Lint, Tests
npm run tauri dev    # Desktop-App starten (braucht Rust)
```

Die fertigen Installer für macOS (`.dmg`) und Windows (`.exe`) baut die CI bei jedem Push; sie liegen als Artefakte am jeweiligen Workflow-Lauf.

## Android

Der Workflow „Android“ (`.github/workflows/android.yml`) baut bei jedem Push eine APK für 64-Bit-Handys. Sie liegt als Artefakt `ifc-viewer-android` am Lauf.

Installation: ZIP auf dem Handy öffnen, `ifc-viewer-android.apk` antippen, „unbekannte Apps installieren“ erlauben und bei Play Protect „Trotzdem installieren“ wählen.

Signiert wird mit dem Schlüssel aus den Repository-Secrets `ANDROID_KEYSTORE_BASE64` und `ANDROID_KEYSTORE_PASSWORD`, damit sich neue Versionen über alte installieren lassen. Fehlen die Secrets, gibt es pro Lauf einen Einmal-Schlüssel.
