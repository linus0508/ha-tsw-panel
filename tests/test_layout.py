"""Tests fuer layout.py ohne Home Assistant.  v0.1.0 2026-11-30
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
        c = L.default_config("00107f90e5ec", "Flur", {"cols": 8, "rows": 6})
        self.assertEqual(L.validate(c), [])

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
        self.assertIn("mindestens 4x1", err[0])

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

    def test_garbage(self):
        self.assertTrue(L.validate(None))
        c = self.base(); c["pages"][0]["tiles"].append("x")
        self.assertTrue(L.validate(c))
        c = self.base(); c["start_page"] = "nix"
        self.assertTrue(L.validate(copy.deepcopy(c)))


if __name__ == "__main__":
    unittest.main()
