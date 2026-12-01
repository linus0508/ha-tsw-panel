"""TSW Panel - Wandpanels (Crestron TSW-750/752 u. a.) mit eigener Firmware.

v0.7.0 2026-12-01 - Farbschema-Auswahl am Geraet, Firmware-Update (OTA, Image >= 1.3).
v0.4.0 2026-12-01 - Geraete-Entities je Panel (Online, Hintergrundbeleuchtung, Seite, Neu laden/Neustart, Firmware/IP).

v0.3.0 2026-11-30 - Editor neu (HA-Formulare), Rueckmeldung Zustellung, Selbstheilung rev, Geraete-ID ohne veraltete API.
v0.2.0 2026-11-30 - Layout-Editor als Seitenleisten-Eintrag "Wandpanels" (nur Admin).
v0.1.0 2026-11-30 - Speicher der Layouts je Panel, WebSocket-API fuer Panels und
Editor, jedes Panel als Geraet, Soft-Key-Event `tsw_panel_key` + Geraetetrigger.
"""
from __future__ import annotations

from pathlib import Path

from homeassistant.components import frontend, panel_custom
from homeassistant.components.http import StaticPathConfig
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import Platform
from homeassistant.core import HomeAssistant
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.typing import ConfigType

from . import websocket
from .const import DOMAIN, VERSION
from .manager import PanelManager

CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)

PLATFORMS = [Platform.BINARY_SENSOR, Platform.BUTTON, Platform.LIGHT, Platform.SELECT, Platform.SENSOR, Platform.UPDATE]

STATIC_URL = "/tsw_panel_static"
PANEL_URL = "tsw-panel"


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """WebSocket-Befehle und statische Dateien einmalig registrieren."""
    hass.data.setdefault(DOMAIN, {})
    websocket.async_register(hass)
    await hass.http.async_register_static_paths([
        StaticPathConfig(STATIC_URL, str(Path(__file__).parent / "frontend"), cache_headers=False)
    ])
    return True


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    mgr = PanelManager(hass, entry)
    await mgr.async_load()
    hass.data.setdefault(DOMAIN, {})["manager"] = mgr
    await panel_custom.async_register_panel(
        hass,
        webcomponent_name="tsw-panel-editor",
        frontend_url_path=PANEL_URL,
        module_url=f"{STATIC_URL}/editor.js?v={VERSION}",
        sidebar_title="Wandpanels",
        sidebar_icon="mdi:tablet-dashboard",
        require_admin=True,
        config={},
    )
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    return True


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    if not await hass.config_entries.async_unload_platforms(entry, PLATFORMS):
        return False
    frontend.async_remove_panel(hass, PANEL_URL)
    hass.data.get(DOMAIN, {}).pop("manager", None)
    return True


async def async_remove_config_entry_device(hass: HomeAssistant, entry: ConfigEntry, device) -> bool:
    """Geraet in der HA-Oberflaeche loeschen = Panel samt Layout entfernen."""
    mgr = hass.data.get(DOMAIN, {}).get("manager")
    if mgr:
        for dom, pid in device.identifiers:
            if dom == DOMAIN:
                mgr.remove(pid)
    return True
