"""Erzeugt synthetische Test-Fertigteile mit bekannten Sollmaßen.

Aufruf:  python3 scripts/make_fixtures.py
Ergebnis: test/fixtures/*.ifc und test/fixtures/sollmasse.json

Alle Längen in Millimetern. Die Sollmaße beziehen sich auf das
Bauteil-Koordinatensystem (x = Länge, y = Breite, z = Höhe), Ursprung
in der Bezugskante (min-Ecke des Grundkörpers).
"""
import json
import math
from pathlib import Path

import numpy as np
import ifcopenshell
import ifcopenshell.api as api

OUT = Path(__file__).resolve().parent.parent / "test" / "fixtures"


def new_file(schema: str):
    f = api.run("project.create_file", version=schema)
    if schema == "IFC2X3":
        # IFC2x3 verlangt eine OwnerHistory an jedem Objekt.
        person = api.run("owner.add_person", f)
        org = api.run("owner.add_organisation", f)
        user = api.run("owner.add_person_and_organisation", f, person=person, organisation=org)
        app = api.run("owner.add_application", f)
        import ifcopenshell.api.owner.settings as owner_settings
        owner_settings.get_user = lambda _f: user
        owner_settings.get_application = lambda _f: app
    project = api.run("root.create_entity", f, ifc_class="IfcProject", name="Testprojekt")
    api.run("unit.assign_unit", f, length={"is_metric": True, "raw": "MILLIMETERS"})
    ctx = api.run("context.add_context", f, context_type="Model")
    body = api.run("context.add_context", f, context_type="Model", context_identifier="Body",
                   target_view="MODEL_VIEW", parent=ctx)
    site = api.run("root.create_entity", f, ifc_class="IfcSite", name="Gelände")
    building = api.run("root.create_entity", f, ifc_class="IfcBuilding", name="Gebäude")
    storey = api.run("root.create_entity", f, ifc_class="IfcBuildingStorey", name="EG")
    api.run("aggregate.assign_object", f, relating_object=project, products=[site])
    api.run("aggregate.assign_object", f, relating_object=site, products=[building])
    api.run("aggregate.assign_object", f, relating_object=building, products=[storey])
    return f, body, storey


def matrix(x=0.0, y=0.0, z=0.0, rot_z_deg=0.0):
    a = math.radians(rot_z_deg)
    m = np.eye(4)
    m[0][0], m[0][1], m[1][0], m[1][1] = math.cos(a), -math.sin(a), math.sin(a), math.cos(a)
    m[0][3], m[1][3], m[2][3] = x, y, z
    return m


PLACEMENTS: list = []


def finalize_placements(f):
    """Setzt absolute Platzierungen, nachdem alle Beziehungen stehen.

    ifcopenshell rechnet Platzierungen beim Verknüpfen relativ zu Host bzw.
    Baugruppe um und verfälscht sie dabei (Skalierungs- und Rotationsfehler).
    Deshalb werden alle Platzierungen zum Schluss absolut gesetzt.
    """
    for el, m in PLACEMENTS:
        # Absolute Platzierung ohne PlacementRelTo, direkt geschrieben, damit
        # keine Umrechnung von ifcopenshell dazwischenfunkt.
        axis = f.createIfcAxis2Placement3D(
            f.createIfcCartesianPoint(tuple(float(v) for v in m[:3, 3])),
            f.createIfcDirection(tuple(float(v) for v in m[:3, 2])),
            f.createIfcDirection(tuple(float(v) for v in m[:3, 0])),
        )
        el.ObjectPlacement = f.createIfcLocalPlacement(None, axis)
    PLACEMENTS.clear()


def box(f, body, ifc_class, name, lx, ly, lz, placement, predefined=None):
    """Quader lx × ly × lz mit Ecke im lokalen Ursprung."""
    kwargs = {"ifc_class": ifc_class, "name": name}
    if predefined:
        kwargs["predefined_type"] = predefined
    el = api.run("root.create_entity", f, **kwargs)
    PLACEMENTS.append((el, placement))
    profile = f.createIfcRectangleProfileDef("AREA", None,
                                            f.createIfcAxis2Placement2D(f.createIfcCartesianPoint((lx / 2, ly / 2))),
                                            float(lx), float(ly))
    solid = f.createIfcExtrudedAreaSolid(profile, f.createIfcAxis2Placement3D(f.createIfcCartesianPoint((0.0, 0.0, 0.0))),
                                         f.createIfcDirection((0.0, 0.0, 1.0)), float(lz))
    rep = f.createIfcShapeRepresentation(body, "Body", "SweptSolid", [solid])
    api.run("geometry.assign_representation", f, product=el, representation=rep)
    return el


def opening(f, body, host, name, lx, ly, lz, local_xyz, host_matrix):
    lp = matrix(*local_xyz)
    op = box(f, body, "IfcOpeningElement", name, lx, ly, lz, host_matrix @ lp)
    api.run("feature.add_feature", f, feature=op, element=host)
    return op


def accessory(f, body, schema, name, lx, ly, lz, local_xyz, host_matrix):
    # IfcDiscreteAccessory gibt es in IFC2x3 und IFC4.
    cls = "IfcDiscreteAccessory"
    return box(f, body, cls, name, lx, ly, lz, host_matrix @ matrix(*local_xyz))


def wand(schema: str, filename: str, place: np.ndarray, with_assembly: bool, with_anchors: bool):
    f, body, storey = new_file(schema)
    wall = box(f, body, "IfcWall" if schema != "IFC2X3" else "IfcWallStandardCase", "Wand W1", 4000, 200, 2800, place)
    opening(f, body, wall, "Fenster", 1000, 200, 800, (1500, 0, 1000), place)
    parts = [wall]
    soll_einbau = []
    if with_anchors:
        for i, x in enumerate((800, 3200), start=1):
            # Anker 50×50×100, Mittelpunkt bei (x, 100, 2750): oben eingelassen.
            parts.append(accessory(f, body, schema, f"Transportanker A{i}", 50, 50, 100, (x - 25, 75, 2700), place))
            soll_einbau.append({"name": f"Transportanker A{i}", "mitte": [x, 100, 2750]})
    if with_assembly:
        asm = api.run("root.create_entity", f, ifc_class="IfcElementAssembly", name="Fertigteil W1")
        PLACEMENTS.insert(0, (asm, place))
        api.run("aggregate.assign_object", f, relating_object=asm, products=parts)
        api.run("spatial.assign_container", f, relating_structure=storey, products=[asm])
    else:
        api.run("spatial.assign_container", f, relating_structure=storey, products=parts)
    finalize_placements(f)
    f.write(str(OUT / filename))
    return {
        "datei": filename,
        "schema": schema,
        "fertigteile": [{
            "name": "Fertigteil W1" if with_assembly else "Wand W1",
            "aussenmass": [4000, 200, 2800],
            "durchbrueche": [{"name": "Fenster", "min": [1500, 0, 1000], "max": [2500, 200, 1800], "durchgehend": True}],
            "einbauteile": soll_einbau,
        }],
    }


def decke(filename: str):
    schema = "IFC4"
    f, body, storey = new_file(schema)
    place = matrix(0, 0, 3000)
    slab = box(f, body, "IfcSlab", "Decke D1", 6000, 2400, 200, place, predefined="FLOOR")
    opening(f, body, slab, "Schacht", 400, 600, 200, (1000, 900, 0), place)
    # Aussparung: 300×300, 100 tief von oben (z 100..200).
    opening(f, body, slab, "Aussparung", 300, 300, 100, (4500, 300, 100), place)
    dosen = []
    parts = [slab]
    for i, (x, y) in enumerate(((2000, 600), (3000, 1800)), start=1):
        parts.append(accessory(f, body, schema, f"Elektrodose E{i}", 80, 80, 80, (x - 40, y - 40, 0), place))
        dosen.append({"name": f"Elektrodose E{i}", "mitte": [x, y, 40]})
    asm = api.run("root.create_entity", f, ifc_class="IfcElementAssembly", name="Fertigteil D1")
    PLACEMENTS.insert(0, (asm, place))
    api.run("aggregate.assign_object", f, relating_object=asm, products=parts)
    api.run("spatial.assign_container", f, relating_structure=storey, products=[asm])
    finalize_placements(f)
    f.write(str(OUT / filename))
    return {
        "datei": filename,
        "schema": schema,
        "fertigteile": [{
            "name": "Fertigteil D1",
            "aussenmass": [6000, 2400, 200],
            "durchbrueche": [
                {"name": "Schacht", "min": [1000, 900, 0], "max": [1400, 1500, 200], "durchgehend": True},
                {"name": "Aussparung", "min": [4500, 300, 100], "max": [4800, 600, 200], "durchgehend": False},
            ],
            "einbauteile": dosen,
        }],
    }


def mehrere(filename: str):
    """Eine Datei mit mehreren Fertigteilen: zwei Wände, eine Stütze, eine Decke."""
    schema = "IFC4"
    f, body, storey = new_file(schema)
    soll = []
    top = []

    def baugruppe(name, parts, place):
        asm = api.run("root.create_entity", f, ifc_class="IfcElementAssembly", name=name)
        PLACEMENTS.append((asm, place))
        api.run("aggregate.assign_object", f, relating_object=asm, products=parts)
        top.append(asm)

    p1 = matrix(0, 0, 0)
    w1 = box(f, body, "IfcWall", "Wand W1", 4000, 200, 2800, p1)
    opening(f, body, w1, "Fenster", 1000, 200, 800, (1500, 0, 1000), p1)
    a1 = accessory(f, body, schema, "Transportanker A1", 50, 50, 100, (775, 75, 2700), p1)
    # Bewehrung: drei senkrechte Stäbe d 10, Namen wiederholen sich wie in echten Dateien.
    staebe = [box(f, body, "IfcReinforcingBar", "d 10", 10, 10, 2600, p1 @ matrix(x - 5, 95, 100)) for x in (300, 1000, 3700)]
    baugruppe("Fertigteil W1", [w1, a1, *staebe], p1)
    soll.append({"name": "Fertigteil W1", "aussenmass": [4000, 200, 2800],
                 "durchbrueche": [{"name": "Fenster", "min": [1500, 0, 1000], "max": [2500, 200, 1800], "durchgehend": True}],
                 "einbauteile": [{"name": "Transportanker A1", "mitte": [800, 100, 2750]}]
                 + [{"name": "d 10", "mitte": [x, 100, 1400]} for x in (300, 1000, 3700)]})

    p2 = matrix(0, 3000, 0)
    w2 = box(f, body, "IfcWall", "Wand W2", 5000, 250, 2800, p2)
    opening(f, body, w2, "Tür", 1000, 250, 2100, (2500, 0, 0), p2)
    baugruppe("Fertigteil W2", [w2], p2)
    soll.append({"name": "Fertigteil W2", "aussenmass": [5000, 250, 2800],
                 "durchbrueche": [{"name": "Tür", "min": [2500, 0, 0], "max": [3500, 250, 2100], "durchgehend": True}],
                 "einbauteile": []})

    p3 = matrix(6500, 0, 0)
    s1 = box(f, body, "IfcColumn", "Stütze S1", 400, 400, 3000, p3)
    top.append(s1)
    stuetze = {"name": "Stütze S1", "aussenmass": [400, 400, 3000], "durchbrueche": [], "einbauteile": []}

    p4 = matrix(8000, 0, 0)
    d1 = box(f, body, "IfcSlab", "Decke D1", 4800, 2000, 200, p4, predefined="FLOOR")
    opening(f, body, d1, "Schacht", 400, 400, 200, (2000, 800, 0), p4)
    e1 = accessory(f, body, schema, "Elektrodose E1", 80, 80, 80, (960, 960, 0), p4)
    baugruppe("Fertigteil D1", [d1, e1], p4)
    soll.append({"name": "Fertigteil D1", "aussenmass": [4800, 2000, 200],
                 "durchbrueche": [{"name": "Schacht", "min": [2000, 800, 0], "max": [2400, 1200, 200], "durchgehend": True}],
                 "einbauteile": [{"name": "Elektrodose E1", "mitte": [1000, 1000, 40]}]})

    api.run("spatial.assign_container", f, relating_structure=storey, products=top)
    finalize_placements(f)
    f.write(str(OUT / filename))
    # Der Import liefert erst Baugruppen, dann einzelne Betonbauteile.
    soll.append(stuetze)
    return {"datei": filename, "schema": schema, "fertigteile": soll}


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    soll = [
        wand("IFC4", "wand-durchbruch-ifc4.ifc", matrix(), with_assembly=True, with_anchors=True),
        wand("IFC2X3", "wand-durchbruch-ifc2x3.ifc", matrix(), with_assembly=True, with_anchors=True),
        wand("IFC4", "wand-gedreht-ifc4.ifc", matrix(10000, 5000, 0, 30), with_assembly=False, with_anchors=False),
        decke("decke-einbauteile-ifc4.ifc"),
        mehrere("mehrere-fertigteile-ifc4.ifc"),
    ]
    (OUT / "sollmasse.json").write_text(json.dumps(soll, indent=2, ensure_ascii=False) + "\n")
    print("geschrieben:", ", ".join(s["datei"] for s in soll))


if __name__ == "__main__":
    main()
