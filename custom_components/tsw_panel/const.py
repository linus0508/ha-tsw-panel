"""TSW Panel - Konstanten.  v0.8.1 2026-12-02 (Editor-Vorschau wie Panel, OTA-Fortschritt %; 0.8.0: Aktionen toggle/detail fuer Licht-Taste; 0.7.3: Editor-Vorschau Statusleiste wie Panel; 0.7.2: Kamera refresh ab 1 s; 0.7.1: OTA-Status im report erlaubt; 0.7.0: Farbschema-Select, OTA; 0.6.1: Kamera frei ab 2x2; 0.6.0: Design v1.3 erlaubte Groessen, camera)"""

VERSION = "0.8.1"

DOMAIN = "tsw_panel"
STORAGE_KEY = DOMAIN
STORAGE_VERSION = 1

EVENT_KEY = "tsw_panel_key"

SCHEMA_VERSION = 2

# Grenzen (Konfig-Format v0.2, Abschnitt 7)
MAX_PAGES = 16
MAX_TILES_PER_PAGE = 48
MAX_ENTITIES = 200

# Soft-Keys (Symbole von oben) und Druckarten
KEYS = ["power", "home", "light", "up", "down"]
PRESSES = ["tap", "hold"]

ACTIONS = [
    "none", "screen_toggle", "screen_off", "home", "page", "page_prev",
    "page_next", "info", "service", "reload",
    "toggle", "detail",          # 0.8.0: Geraet umschalten / Geraeteseite (Licht-Taste als Lichtschalter, Panel-Image >= 1.7)
]

TILE_TYPES = [
    "status", "heading", "switch", "light", "cover", "climate", "sensor",
    "binary_sensor", "button", "page_link",
    "weather", "calendar", "alarm", "media", "alerts", "lock", "select",
    "slider", "timer", "group", "camera",
]

# Erlaubte Groessen (w, h) je Typ = nur gezeichnete Groessen (Design-Uebergabe v1.3 Abschnitt 8.7).
# "full" = volle Rasterbreite (TSW: 8).
ALLOWED_SIZES = {
    "status": [(1, 1), (2, 1), (4, 1), (2, 2), (4, 2), ("full", 1)],
    "heading": [(2, 1), (4, 1), ("full", 1)],
    "switch": [(1, 1), (2, 1), (2, 2)], "light": [(1, 1), (2, 1), (2, 2)], "cover": [(1, 1), (2, 1), (2, 2)],
    "climate": [(1, 1), (2, 1), (2, 2)], "sensor": [(1, 1), (2, 1), (2, 2)],
    "binary_sensor": [(1, 1), (2, 1), (2, 2)], "button": [(1, 1), (2, 1), (2, 2)],
    "page_link": [(1, 1), (2, 1), (2, 2)],
    "weather": [(2, 1), (2, 2), (4, 2)], "calendar": [(2, 1), (2, 2), (4, 2)],
    "alarm": [(1, 1), (2, 1), (2, 2)], "media": [(2, 1), (2, 2), (4, 1)], "alerts": [(2, 1), (2, 2)],
    "lock": [(1, 1), (2, 1)], "select": [(2, 1)], "slider": [(4, 1)], "timer": [(1, 1), (2, 1)],
    "group": [(2, 1), (2, 2)],
    "camera": "frei",          # Nutzer 2026-12-01: ganzes Bild, Groesse frei ab 2x2 (Standard nach Seitenverhaeltnis)
}

DEFAULT_SOFTKEYS = {
    "power": {"tap": {"action": "screen_toggle"}, "hold": {"action": "none"}},
    "home": {"tap": {"action": "home"}, "hold": {"action": "info"}},
    "light": {"tap": {"action": "none"}, "hold": {"action": "none"}},
    "up": {"tap": {"action": "page_prev"}, "hold": {"action": "none"}},
    "down": {"tap": {"action": "page_next"}, "hold": {"action": "none"}},
}

DEFAULT_DISPLAY = {"brightness": 180, "dim_brightness": 20, "dim_after_s": 60, "off_after_s": 600}

# Akzentfarbe einer Kachel ("tint", Token-Name aus tokens.json v2) - Icon in Ruhe
TINTS = ["temp", "hum", "sun", "ok", "violet", "rose", "teal", "red", "accent"]
