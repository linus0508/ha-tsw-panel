"""TSW Panel - Wandpanels (Crestron TSW-750/752 u. a.) mit eigener Firmware.

v0.1.0 2026-11-30 - Speicher der Layouts je Panel, WebSocket-API fuer Panels und
Editor, jedes Panel als Geraet, Soft-Key-Event `tsw_panel_key` + Geraetetrigger.
"""
from __future__ import annotations

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.typing import ConfigType

from . import websocket
from .const import DOMAIN
from .manager import PanelManager

CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """WebSocket-Befehle einmalig registrieren."""
    hass.data.setdefault(DOMAIN, {})
    websocket.async_register(hass)
    return True


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    mgr = PanelManager(hass, entry)
    await mgr.async_load()
    hass.data.setdefault(DOMAIN, {})["manager"] = mgr
    return True


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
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
