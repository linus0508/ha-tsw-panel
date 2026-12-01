"""TSW Panel - Konstanten.  v0.4.0 2026-12-01"""

VERSION = "0.4.0"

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
]

TILE_TYPES = [
    "status", "heading", "switch", "light", "cover", "climate", "sensor",
    "binary_sensor", "button", "page_link",
    "weather", "calendar", "alarm", "media", "alerts", "lock", "select",
    "slider", "timer", "group",
]

# Kleinste Kachelgroesse (w, h) je Typ, sonst 1x1
TILE_MIN_SIZE = {
    "weather": (2, 1), "calendar": (2, 1), "media": (2, 1), "alerts": (2, 1),
    "select": (2, 1), "slider": (4, 1), "group": (2, 1), "heading": (2, 1),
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
