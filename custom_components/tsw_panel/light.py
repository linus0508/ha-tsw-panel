"""TSW Panel - light Hintergrundbeleuchtung (an/aus + Helligkeit).  v0.4.0 2026-12-01

Zustand aus tsw_panel/report (screen on/dim/off, brightness 0..255). Schalten ueber Panel-Befehle
screen_on / screen_off / brightness (Helligkeit "an", gilt bis zum naechsten Layout).
"""
from __future__ import annotations

from homeassistant.components.light import ATTR_BRIGHTNESS, ColorMode, LightEntity

from .entity import TswEntity, setup_platform


async def async_setup_entry(hass, entry, async_add_entities):
    setup_platform(hass, entry, async_add_entities, lambda mgr, pid: [TswBacklight(mgr, pid)])


class TswBacklight(TswEntity, LightEntity):
    _attr_color_mode = ColorMode.BRIGHTNESS
    _attr_supported_color_modes = {ColorMode.BRIGHTNESS}

    def __init__(self, mgr, pid):
        super().__init__(mgr, pid, "backlight")

    @property
    def is_on(self) -> bool | None:
        s = self.st.get("screen")
        return None if s is None else s != "off"

    @property
    def brightness(self) -> int | None:
        return self.st.get("brightness")

    async def async_turn_on(self, **kwargs) -> None:
        if ATTR_BRIGHTNESS in kwargs:
            self.command("brightness", brightness=int(kwargs[ATTR_BRIGHTNESS]))
        else:
            self.command("screen_on")

    async def async_turn_off(self, **kwargs) -> None:
        self.command("screen_off")
