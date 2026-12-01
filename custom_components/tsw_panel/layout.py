"""TSW Panel - Layout: Raster, Standard-Layout, Pruefung.  v0.6.1 2026-12-01 (Kamera frei ab 2x2); v0.6.0 2026-12-01 (Design v1.3: erlaubte Groessen, short_name,
Hinweistexte, Statuswerte, camera, unit, decimals; 0.5.0: preset_temps, descriptions, Kalenderfarben)

Reines Python ohne Home-Assistant-Importe (direkt testbar, siehe tests/).
"""
from __future__ import annotations

import copy
import math
from collections.abc import Callable
from typing import Any

from .const import (
    ACTIONS, DEFAULT_DISPLAY, DEFAULT_SOFTKEYS, KEYS, MAX_ENTITIES, MAX_PAGES,
    ALLOWED_SIZES, MAX_TILES_PER_PAGE, PRESSES, SCHEMA_VERSION, TILE_TYPES, TINTS,
)

DEFAULT_GRID = {"cols": 8, "rows": 6}


def allowed_sizes(typ: str, cols: int) -> list[tuple[int, int]]:
    """Erlaubte Groessen (w, h) eines Typs im Raster ("full" = cols), UEBERGABE v1.3 8.7."""
    out = []
    if ALLOWED_SIZES.get(typ) == "frei":                 # Kamera: jede Groesse ab 2x2
        return [(w, h) for h in range(2, 17) for w in range(2, cols + 1)]
    for w, h in ALLOWED_SIZES.get(typ, [(1, 1)]):
        w = cols if w == "full" else w
        if w <= cols and (w, h) not in out:
            out.append((w, h))
    return out


def fit_size(typ: str, w: int, h: int, cols: int) -> tuple[int, int]:
    """Naechstkleinere erlaubte Groesse (groesste Flaeche, die in w x h passt), sonst die kleinste erlaubte."""
    al = allowed_sizes(typ, cols)
    inside = [s for s in al if s[0] <= w and s[1] <= h]
    if inside:
        return max(inside, key=lambda s: (s[0] * s[1], s[0]))
    return min(al, key=lambda s: (s[0] * s[1], s[0]))


def normalize_sizes(cfg: dict) -> tuple[dict, list[str]]:
    """Alte Konfig: unerlaubte Kachelgroessen -> naechstkleinere erlaubte. Rueckgabe: Kopie + Hinweise (Editor)."""
    out = copy.deepcopy(cfg)
    cols = (out.get("grid") or DEFAULT_GRID).get("cols", 8)
    hints: list[str] = []
    for p in out.get("pages", []) if isinstance(out.get("pages"), list) else []:
        for t in p.get("tiles", []) if isinstance(p, dict) else []:
            if not isinstance(t, dict) or t.get("type") not in TILE_TYPES:
                continue
            w = cols if t.get("w") == "full" else t.get("w")
            h = t.get("h")
            if not (_is_int(w) and _is_int(h)) or (w, h) in allowed_sizes(t["type"], cols):
                continue
            nw, nh = fit_size(t["type"], w, h, cols)
            hints.append(f"Seite '{p.get('title', p.get('id'))}': {t['type']} {w}×{h} ist nicht erlaubt → {nw}×{nh}")
            t["w"], t["h"] = ("full" if t.get("w") == "full" and nw == cols else nw), nh
    return out, hints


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
    if a["action"] in ("toggle", "detail") and not (isinstance(a.get("entity"), str) and "." in a["entity"]):
        err.append(f"{where}: {a['action']} braucht entity")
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
            al = allowed_sizes(typ, cols)
            if (w, h) not in al:
                err.append(f"{where}: {typ} {w}x{h} nicht erlaubt (erlaubt: {', '.join(f'{a}x{b}' for a, b in al)})")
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
            un = t.get("unit")                          # Einheit aus der Konfig (ersetzt die aus HA)
            if un is not None and not (isinstance(un, str) and len(un) <= 8):
                err.append(f"{where}: unit muss Text bis 8 Zeichen sein")
            dc = t.get("decimals")                      # Nachkommastellen 0-3 (Nutzerwunsch 2026-12-01)
            if dc is not None and not (_is_int(dc) and 0 <= dc <= 3):
                err.append(f"{where}: decimals muss 0-3 sein")
            sn = t.get("short_name")
            if sn is not None and not (isinstance(sn, str) and len(sn) <= 32):
                err.append(f"{where}: short_name muss Text bis 32 Zeichen sein")
            if typ == "alerts":
                for e in t.get("entities", []) or []:
                    if isinstance(e, dict):
                        if not isinstance(e.get("entity"), str) or (
                                "text" in e and not (isinstance(e["text"], str) and len(e["text"]) <= 64)):
                            err.append(f"{where}: Hinweis-Eintrag braucht entity, text bis 64 Zeichen")
                    elif not isinstance(e, str):
                        err.append(f"{where}: Hinweis-Eintrag ungueltig")
            if typ == "status":
                sl = t.get("slots", [])
                if not isinstance(sl, list) or len(sl) > 2 or not all(
                        isinstance(x, dict) and isinstance(x.get("entity"), str) for x in sl):
                    err.append(f"{where}: slots = 0-2 Werte mit entity")
            if typ == "camera":
                if not str(t.get("entity", "")).startswith("camera."):
                    err.append(f"{where}: camera braucht eine camera.*-Entity")
                rf = t.get("refresh", 5)
                if not (_is_int(rf) and 1 <= rf <= 60):          # 0.7.2: ab 1 s (Panel-Image >= 1.6)
                    err.append(f"{where}: refresh muss 1-60 s sein")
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
        if isinstance(e, dict):                         # Hinweis-Eintrag {"entity", "text"} (v1.3 8.10)
            e = e.get("entity")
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
            for press in ("tap", "hold"):                # Aktionen mit Geraet (toggle/detail) brauchen dessen Zustand
                add((t.get(press) or {}).get("entity") if isinstance(t.get(press), dict) else None)
    for v in (cfg.get("softkeys") or {}).values():
        for press in ("tap", "hold"):
            a = v.get(press) if isinstance(v, dict) else None
            add(a.get("entity") if isinstance(a, dict) else None)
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
