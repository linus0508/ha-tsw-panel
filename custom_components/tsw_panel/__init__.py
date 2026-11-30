"""TSW Panel - Wandpanels (Crestron TSW-750/752 u. a.) mit eigener Firmware.

v0.0.1 2026-11-30 - Grundgeruest: Integration laesst sich ueber HACS installieren
und einrichten. WebSocket-API, Speicher und Editor folgen (siehe README, Roadmap).
"""
from __future__ import annotations

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant

from .const import DOMAIN


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Integration einrichten (ein Eintrag fuer alle Panels)."""
    hass.data.setdefault(DOMAIN, {})
    return True


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Integration entladen."""
    hass.data.pop(DOMAIN, None)
    return True
