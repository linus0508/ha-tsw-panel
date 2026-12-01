"""TSW Panel - Layout: Raster, Standard-Layout, Pruefung.  v0.5.0 2026-12-01 (preset_temps, descriptions, Kalenderfarben; Design v1.2)

Reines Python ohne Home-Assistant-Importe (direkt testbar, siehe tests/).
"""
from __future__ import annotations

import copy
import math
from collections.abc import Callable
from typing import Any

from .const import (
    ACTIONS, DEFAULT_DISPLAY, DEFAULT_SOFTKEYS, KEYS, MAX_ENTITIES, MAX_PAGES,
    MAX_TILES_PER_PAGE, PRESSES, SCHEMA_VERSION, TILE_MIN_SIZE, TILE_TYPES, TINTS,
)

DEFAULT_GRID = {"cols": 8, "rows": 6}


def grid_from_profile(profile: dict | None) -> dict:
    """Raster aus Geraeteprofil: scale = round_0.25(ppi/133), cols = floor(w/scale/100)."""
    try:
        w, h = (int(v) for v in profile["resolution"])
        diag = float(profile.get("diagonal_in") or 0)
        scale = profile.get("scale", "auto")
        if not isinstance(scale, (int, float)) or isinstance(scale, bool):
            ppi = math.hypot(w, h) / diag if diag > 0 else 133
            scale = max(0.25, round(ppi / 133 * 4) / 4)
        cols = max(1, int(w / scale // 100))
        rows = max(1, int(h / scale // 80))
        return {"cols": cols, "rows": rows}
    except (KeyError, TypeError, ValueError, ZeroDivisionError):
        return dict(DEFAULT_GRID)


def default_config(panel_id: str, name: str, grid: dict) -> dict:
    """Leeres Standard-Layout fuer ein neues Panel."""
    cols = grid["cols"]
    return {
        "schema": SCHEMA_VERSION,
        "rev": 1,
        "panel": {"id": panel_id, "name": name},
        "grid": dict(grid),
        "theme": "dark",
        "display": dict(DEFAULT_DISPLAY),
        "screensaver": {"show_date": True, "slots": [], "alerts": []},
        "start_page": "home",
        "softkeys": copy.deepcopy(DEFAULT_SOFTKEYS),
        "pages": [{
            "id": "home", "title": name, "tiles": [
                {"id": "t1", "type": "status", "x": 0, "y": 0, "w": cols, "h": 1},
                {"id": "t2", "type": "heading", "x": 0, "y": 2, "w": cols, "h": 1,
                 "label": "Im Editor konfigurieren"},
            ],
        }],
    }


def _is_int(v: Any) -> bool:
    return isinstance(v, int) and not isinstance(v, bool)


def _check_action(a: Any, where: str, page_ids: set, err: list) -> None:
    if not isinstance(a, dict) or a.get("action") not in ACTIONS:
        err.append(f"{where}: unbekannte Aktion")
        return
    if a["action"] == "page" and a.get("page") not in page_ids:
        err.append(f"{where}: Seite '{a.get('page')}' gibt es nicht")
    if a["action"] == "service":
        svc = a.get("service")
        if not isinstance(svc, str) or svc.count(".") != 1:
            err.append(f"{where}: service muss 'domain.dienst' sein")


def validate(cfg: Any) -> list[str]:
    """Prueft eine Konfiguration. Rueckgabe: Liste der Fehler (leer = gueltig)."""
    err: list[str] = []
    if not isinstance(cfg, dict):
        return ["Konfiguration ist kein Objekt"]
    if cfg.get("schema") != SCHEMA_VERSION:
        err.append(f"schema muss {SCHEMA_VERSION} sein")
    grid = cfg.get("grid") or DEFAULT_GRID
    cols, rows = grid.get("cols"), grid.get("rows")
    if not (_is_int(cols) and _is_int(rows) and 0 < cols <= 16 and 0 < rows <= 16):
        return err + ["grid ungueltig"]
    pages = cfg.get("pages")
    if not isinstance(pages, list) or not pages:
        return err + ["mindestens eine Seite noetig"]
    if len(pages) > MAX_PAGES:
        err.append(f"hoechstens {MAX_PAGES} Seiten")
    page_ids = {p.get("id") for p in pages if isinstance(p, dict)}
    if len(page_ids) != len(pages) or None in page_ids:
        err.append("Seiten-IDs fehlen oder sind doppelt")
    if cfg.get("start_page") not in page_ids:
        err.append("start_page verweist auf keine Seite")

    for pi, p in enumerate(pages):
        if not isinstance(p, dict):
            err.append(f"Seite {pi}: kein Objekt")
            continue
        where_p = f"Seite '{p.get('id')}'"
        tiles = p.get("tiles", [])
        if not isinstance(tiles, list):
            err.append(f"{where_p}: tiles ist keine Liste")
            continue
        if len(tiles) > MAX_TILES_PER_PAGE:
            err.append(f"{where_p}: hoechstens {MAX_TILES_PER_PAGE} Kacheln")
        used: dict[tuple, str] = {}
        tile_ids: set = set()
        for ti, t in enumerate(tiles):
            where = f"{where_p}, Kachel {t.get('id', ti) if isinstance(t, dict) else ti}"
            if not isinstance(t, dict):
                err.append(f"{where}: kein Objekt")
                continue
            if t.get("id") in tile_ids:
                err.append(f"{where}: ID doppelt")
            tile_ids.add(t.get("id"))
            typ = t.get("type")
            if typ not in TILE_TYPES:
                err.append(f"{where}: Typ '{typ}' unbekannt")
                continue
            x, y, w, h = (t.get(k) for k in ("x", "y", "w", "h"))
            if w == "full":
                w = cols
            if not all(_is_int(v) for v in (x, y, w, h)) or w < 1 or h < 1:
                err.append(f"{where}: x/y/w/h muessen ganze Zahlen sein")
                continue
            if x < 0 or y < 0 or x + w > cols or y + h > rows:
                err.append(f"{where}: liegt ausserhalb des Rasters {cols}x{rows}")
                continue
            mw, mh = TILE_MIN_SIZE.get(typ, (1, 1))
            if w < mw or h < mh:
                err.append(f"{where}: {typ} braucht mindestens {mw}x{mh}")
            for cx in range(x, x + w):
                for cy in range(y, y + h):
                    if (cx, cy) in used:
                        err.append(f"{where}: ueberlappt mit Kachel {used[(cx, cy)]}")
                        break
                    used[(cx, cy)] = str(t.get("id", ti))
                else:
                    continue
                break
            if "tint" in t and t["tint"] not in TINTS:
                err.append(f"{where}: Farbe '{t['tint']}' unbekannt")
            pt = t.get("preset_temps")
            if pt is not None and not (isinstance(pt, dict) and all(
                    isinstance(k, str) and isinstance(v, (int, float)) and not isinstance(v, bool) and 5 <= v <= 35
                    for k, v in pt.items())):
                err.append(f"{where}: preset_temps muss {{Voreinstellung: Temperatur 5-35}} sein")
            ds = t.get("descriptions")
            if ds is not None and not (isinstance(ds, dict) and all(
                    isinstance(k, str) and isinstance(v, str) and len(v) <= 64 for k, v in ds.items())):
                err.append(f"{where}: descriptions muss {{Option: Text bis 64 Zeichen}} sein")
            if typ == "page_link" and t.get("page") not in page_ids:
                err.append(f"{where}: Seite '{t.get('page')}' gibt es nicht")
            for press in PRESSES:
                if press in t:
                    _check_action(t[press], f"{where} {press}", page_ids, err)

    sk = cfg.get("softkeys", {})
    if not isinstance(sk, dict):
        err.append("softkeys ist kein Objekt")
    else:
        for key, v in sk.items():
            if key not in KEYS:
                err.append(f"Soft-Key '{key}' unbekannt")
                continue
            for press in PRESSES:
                if isinstance(v, dict) and press in v:
                    _check_action(v[press], f"Soft-Key {key} {press}", page_ids, err)

    if len(entities_of(cfg)) > MAX_ENTITIES:
        err.append(f"hoechstens {MAX_ENTITIES} Entities je Panel")
    return err


def entities_of(cfg: dict) -> list[str]:
    """Alle Entities, die das Panel abonnieren muss (Kacheln, Schoner, Slots)."""
    ids: list[str] = []

    def add(e: Any) -> None:
        if isinstance(e, str) and "." in e and e not in ids:
            ids.append(e)

    for p in cfg.get("pages", []):
        for t in p.get("tiles", []) if isinstance(p, dict) else []:
            if not isinstance(t, dict):
                continue
            add(t.get("entity"))
            for e in t.get("entities", []) or []:
                add(e)
            for s in t.get("slots", []) or []:
                add(s.get("entity") if isinstance(s, dict) else None)
    ss = cfg.get("screensaver", {}) or {}
    for s in ss.get("slots", []) or []:
        add(s.get("entity") if isinstance(s, dict) else None)
    for e in ss.get("alerts", []) or []:
        add(e)
    return ids


def with_calendar_colors(cfg: dict, color_of: Callable[[str], str | None]) -> dict:
    """Kopie fuer das Panel: Kalender-Kacheln bekommen "colors" {entity: "#RRGGBB"} aus HA (Design v1.2 Nr. 17).
    Gespeichert wird das Layout ohne diese Angabe (eine Quelle = HA)."""
    out = copy.deepcopy(cfg)
    for p in out.get("pages", []):
        for t in p.get("tiles", []) if isinstance(p, dict) else []:
            if not isinstance(t, dict) or t.get("type") != "calendar":
                continue
            ids = [e for e in (t.get("entities") or [t.get("entity")]) if isinstance(e, str)]
            cols = {e: c for e in ids if (c := color_of(e))}
            if cols:
                t["colors"] = cols
            else:
                t.pop("colors", None)
    return out
