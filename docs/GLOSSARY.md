# Glossar (Ubiquitous Language)

Diese Begriffe gelten identisch in UI, Code, Tests, Tickets und Gesprächen.
Code-Bezeichner verwenden die deutschen Begriffe ohne Umlaute (`Fertigteil`, `Durchbruch`, `Einbauteil`, `aussenmass`).

| Begriff | Code | Bedeutung | IFC-Abbildung (typisch, an echten Dateien zu prüfen) |
| --- | --- | --- | --- |
| Fertigteil | `Fertigteil` | Ein einzeln hergestelltes Betonbauteil (Wand, Decke, Stütze, Träger) | `IfcElementAssembly` oder eigenständiges `IfcWall`/`IfcSlab`/`IfcColumn`/`IfcBeam` |
| Grundkörper | `grundkoerper` | Betonkörper des Fertigteils ohne Einbauteile, Durchbrüche bereits abgezogen | Hauptelement des Fertigteils |
| Durchbruch | `Durchbruch` (`durchgehend: true`) | Durchgehende Öffnung im Grundkörper | `IfcOpeningElement` über `IfcRelVoidsElement` |
| Aussparung | `Durchbruch` (`durchgehend: false`) | Nicht durchgehende Vertiefung | `IfcOpeningElement` (Recess) |
| Einbauteil | `Einbauteil` | Im Beton eingebautes Teil (Anker, Hülse, Schiene, Dose) | `IfcDiscreteAccessory`, `IfcMechanicalFastener`, `IfcBuildingElementProxy` im Fertigteil |
| Bauteil-Koordinatensystem | `BauteilKoordinatensystem` | Lokales System des Fertigteils: x = Länge, y = Breite, z = Höhe | aus `ObjectPlacement`, sonst aus Geometrie abgeleitet |
| Bezugskante | `bezugskante` | Ecke, ab der Kettenmaße laufen. Standard: min-Ecke des Grundkörpers im Bauteil-Koordinatensystem | berechnet |
| Außenmaß | `aussenmass` | L × B × H des Grundkörpers im Bauteil-Koordinatensystem | berechnet |
| Kettenmaß | `Kettenmass` | Abstand zwischen zwei aufeinanderfolgenden Punkten einer Maßkette | berechnet |
| Maßkette | `Masskette` | Folge von Kettenmaßen entlang einer Achse, beginnend an der Bezugskante | berechnet |
| Werkplan | `Werkplan` | 2D-Blatt pro Fertigteil mit Ansichten und Maßketten, PDF-Export | erzeugt |
| Einzelansicht | `einzeln`, `zeigeEinzeln()` | 3D-Ansicht zeigt nur ein Fertigteil (mit Durchbrüchen und Einbauteilen), alle anderen Teile der Datei sind ausgeblendet | nur Anzeige |
| Maßauswahl | `MassAuswahl`, `waehleMasse()` | Welche Maße gezeigt werden: Gruppen (Durchbrüche, Einbauteile, Bewehrung) an/aus oder nur ausgewählte Teile (`teilIds`, Antippen schaltet um). Außenmaß immer. Gilt für 3D und Werkplan | nur Anzeige |
| Bewehrung | Gruppe `bewehrung` | Stäbe, Matten, Spannglieder; eigene Maßkette (grün, gepunktet), standardmäßig nicht bemaßt | `IfcReinforcingBar`, `IfcReinforcingMesh`, `IfcTendon` … |
| Plan-Schreibweise | `planMass()` | Maßzahlen wie auf Fertigteilplänen: unter 1 m in cm, sonst m, mm hochgestellt (2795 → 2.79⁵). Tabellen bleiben in mm | nur Anzeige |
| Kategorie | `kategorie` | Art eines Einbauteils aus dem Namen ohne Positionsnummer („Transportanker A1“ → „Transportanker“); je Kategorie eine Maßkette mit diesem Namen | aus `Name` |
