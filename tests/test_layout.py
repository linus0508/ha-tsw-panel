"""Tests fuer layout.py ohne Home Assistant.  v0.6.0 2026-12-01 (erlaubte Groessen, short_name, Hinweistexte, camera)
Aufruf: python3 -m unittest discover -s tests
"""
import copy
import importlib.util
import pathlib
import sys
import types
import unittest

BASE = pathlib.Path(__file__).resolve().parents[1] / "custom_components" / "tsw_panel"
pkg = types.ModuleType("tswp"); pkg.__path__ = [str(BASE)]; sys.modules["tswp"] = pkg
for name in ("const", "layout"):
    spec = importlib.util.spec_from_file_location(f"tswp.{name}", BASE / f"{name}.py")
    mod = importlib.util.module_from_spec(spec); sys.modules[f"tswp.{name}"] = mod
    spec.loader.exec_module(mod)
L = sys.modules["tswp.layout"]

TSW = {"id": "tsw752", "resolution": [800, 480], "diagonal_in": 7, "tier": "A"}


class T(unittest.TestCase):
    def test_grid_tsw(self):
        self.assertEqual(L.grid_from_profile(TSW), {"cols": 8, "rows": 6})

    def test_grid_tablet(self):   # 10,1" 1280x800 -> ppi 149 -> scale 1.0 (1.12 -> 1.0) -> 12x10
        g = L.grid_from_profile({"resolution": [1280, 800], "diagonal_in": 10.1})
        self.assertEqual(g, {"cols": 12, "rows": 10})

    def test_grid_fallback(self):
        self.assertEqual(L.grid_from_profile(None), {"cols": 8, "rows": 6})

    def test_default_valid(self):
        c = L.default_config("001122334455", "Flur", {"cols": 8, "rows": 6})
        self.assertEqual(L.validate(c), [])

    def test_softkey_toggle_detail(self):          # 0.8.0: Licht-Taste als Lichtschalter
        c = self.base()
        c["softkeys"]["light"] = {"tap": {"action": "toggle", "entity": "light.flur"},
                                  "hold": {"action": "detail", "entity": "light.flur"}}
        self.assertEqual(L.validate(c), [])
        self.assertIn("light.flur", L.entities_of(c))
        c["softkeys"]["light"]["hold"] = {"action": "detail"}
        self.assertEqual(len(L.validate(c)), 1)

    def test_tint(self):
        c = self.base()
        c["pages"][0]["tiles"].append({"id": "s1", "type": "sensor", "entity": "sensor.a", "x": 0, "y": 5, "w": 1, "h": 1, "tint": "temp"})
        self.assertEqual(L.validate(c), [])
        c["pages"][0]["tiles"][-1]["tint"] = "lila"
        self.assertTrue(any("Farbe" in e for e in L.validate(c)))

    def base(self):
        c = L.default_config("p", "P", {"cols": 8, "rows": 6})
        c["pages"].append({"id": "licht", "title": "Licht", "tiles": []})
        return c

    def test_overlap(self):
        c = self.base()
        c["pages"][0]["tiles"].append({"id": "x", "type": "switch", "entity": "switch.a", "x": 3, "y": 0, "w": 1, "h": 1})
        self.assertTrue(any("ueberlappt" in e for e in L.validate(c)))

    def test_outside(self):
        c = self.base()
        c["pages"][1]["tiles"].append({"id": "x", "type": "light", "entity": "light.a", "x": 7, "y": 5, "w": 2, "h": 1})
        self.assertTrue(any("ausserhalb" in e for e in L.validate(c)))

    def test_full_width_and_min_size(self):
        c = self.base()
        c["pages"][1]["tiles"] += [
            {"id": "a", "type": "heading", "x": 0, "y": 0, "w": "full", "h": 1},
            {"id": "b", "type": "slider", "entity": "input_number.x", "x": 0, "y": 1, "w": 2, "h": 1},
        ]
        err = L.validate(c)
        self.assertEqual(len(err), 1)
        self.assertIn("slider 2x1 nicht erlaubt (erlaubt: 4x1)", err[0])

    def test_allowed_sizes(self):    # UEBERGABE v1.3 8.7
        self.assertEqual(L.allowed_sizes("status", 8), [(1, 1), (2, 1), (4, 1), (2, 2), (4, 2), (8, 1)])
        self.assertEqual(L.allowed_sizes("lock", 8), [(1, 1), (2, 1)])
        cam = L.allowed_sizes("camera", 8)                       # Nutzer 2026-12-01: frei ab 2x2
        self.assertIn((3, 2), cam); self.assertIn((8, 6), cam); self.assertNotIn((1, 1), cam)
        c = self.base()
        c["pages"][1]["tiles"].append({"id": "x", "type": "light", "entity": "light.a", "x": 0, "y": 0, "w": 4, "h": 2})
        self.assertTrue(any("light 4x2 nicht erlaubt" in e for e in L.validate(c)))

    def test_normalize_sizes(self):  # alte Konfig -> naechstkleinere erlaubte + Hinweis
        c = self.base()
        c["pages"][1]["tiles"] += [
            {"id": "a", "type": "weather", "entity": "weather.x", "x": 0, "y": 0, "w": 4, "h": 1},
            {"id": "b", "type": "light", "entity": "light.x", "x": 0, "y": 1, "w": 3, "h": 3},
            {"id": "c", "type": "select", "entity": "input_select.x", "x": 4, "y": 0, "w": 1, "h": 1},
        ]
        n, hints = L.normalize_sizes(c)
        t = {x["id"]: (x["w"], x["h"]) for x in n["pages"][1]["tiles"]}
        self.assertEqual(t["a"], (2, 1))
        self.assertEqual(t["b"], (2, 2))
        self.assertEqual(t["c"], (2, 1))      # keine kleinere erlaubt -> kleinste erlaubte
        self.assertEqual(len(hints), 3)
        self.assertEqual(c["pages"][1]["tiles"][-1]["w"], 1)   # Original unveraendert

    def test_new_fields_v13(self):
        c = self.base()
        c["pages"][1]["tiles"] += [
            {"id": "a", "type": "sensor", "entity": "sensor.x", "x": 0, "y": 0, "w": 1, "h": 1, "short_name": "Innen", "unit": "W", "decimals": 0},
            {"id": "b", "type": "alerts", "x": 1, "y": 0, "w": 2, "h": 1,
             "entities": ["binary_sensor.f", {"entity": "sensor.w", "text": "Waschmaschine fertig"}]},
            {"id": "c", "type": "camera", "entity": "camera.einfahrt", "x": 4, "y": 0, "w": 2, "h": 2, "refresh": 5},
            {"id": "d", "type": "status", "x": 0, "y": 2, "w": 4, "h": 2,
             "slots": [{"entity": "sensor.a", "suffix": "außen"}, {"entity": "sensor.b"}]},
        ]
        self.assertEqual(L.validate(c), [])
        self.assertIn("sensor.w", L.entities_of(c))
        c["pages"][1]["tiles"][-2]["refresh"] = 0              # 0.7.2: Grenze 1-60 s
        c["pages"][1]["tiles"][-1]["slots"].append({"entity": "sensor.c"})
        c["pages"][1]["tiles"][-4]["short_name"] = "x" * 33
        err = L.validate(c)
        self.assertEqual(len(err), 3)

    def test_actions(self):
        c = self.base()
        c["softkeys"]["light"]["hold"] = {"action": "page", "page": "fehlt"}
        c["softkeys"]["light"]["tap"] = {"action": "service", "service": "light.toggle",
                                          "target": {"entity_id": "light.flur"}}
        c["pages"][0]["tiles"].append({"id": "l", "type": "page_link", "page": "licht", "x": 7, "y": 5, "w": 1, "h": 1})
        err = L.validate(c)
        self.assertEqual(len(err), 1)
        self.assertIn("fehlt", err[0])

    def test_entities(self):
        c = self.base()
        c["pages"][1]["tiles"] += [
            {"id": "a", "type": "light", "entity": "light.a", "x": 0, "y": 0, "w": 2, "h": 2},
            {"id": "b", "type": "alerts", "entities": ["binary_sensor.f", "light.a"], "x": 2, "y": 0, "w": 2, "h": 1},
            {"id": "c", "type": "status", "slots": [{"entity": "sensor.t"}], "x": 0, "y": 5, "w": 8, "h": 1},
        ]
        c["screensaver"]["alerts"] = ["binary_sensor.tuer"]
        self.assertEqual(L.entities_of(c), ["light.a", "binary_sensor.f", "sensor.t", "binary_sensor.tuer"])

    def test_extra_fields(self):           # Design v1.2 Nr. 12/18
        c = self.base(); c["pages"][1]["tiles"].append(
            {"id": "k", "type": "climate", "entity": "climate.b", "x": 0, "y": 2, "w": 2, "h": 2,
             "preset_temps": {"comfort": 22, "eco": 19.5}})
        self.assertEqual(L.validate(c), [])
        c["pages"][1]["tiles"][-1]["preset_temps"] = {"comfort": "warm"}
        self.assertTrue(L.validate(c))
        c = self.base(); c["pages"][1]["tiles"].append(
            {"id": "s", "type": "select", "entity": "input_select.h", "x": 0, "y": 2, "w": 2, "h": 1,
             "descriptions": {"Komfort": "22 °C tagsüber"}})
        self.assertEqual(L.validate(c), [])
        c["pages"][1]["tiles"][-1]["descriptions"] = {"Komfort": 22}
        self.assertTrue(L.validate(c))

    def test_calendar_colors(self):        # Design v1.2 Nr. 17
        c = self.base(); c["pages"][1]["tiles"].append(
            {"id": "c", "type": "calendar", "entities": ["calendar.a", "calendar.b"], "x": 0, "y": 2, "w": 2, "h": 1})
        out = L.with_calendar_colors(c, lambda e: "#112233" if e == "calendar.a" else None)
        self.assertEqual(out["pages"][1]["tiles"][-1]["colors"], {"calendar.a": "#112233"})
        self.assertNotIn("colors", c["pages"][1]["tiles"][-1])          # Original unveraendert
        out = L.with_calendar_colors(c, lambda e: None)
        self.assertNotIn("colors", out["pages"][1]["tiles"][-1])

    def test_garbage(self):
        self.assertTrue(L.validate(None))
        c = self.base(); c["pages"][0]["tiles"].append("x")
        self.assertTrue(L.validate(c))
        c = self.base(); c["start_page"] = "nix"
        self.assertTrue(L.validate(copy.deepcopy(c)))


if __name__ == "__main__":
    unittest.main()
