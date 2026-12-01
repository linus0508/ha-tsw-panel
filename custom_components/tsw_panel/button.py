"""TSW Panel - button Neu laden (Oberflaeche neu starten) und Neustart (Panel).  v0.4.0 2026-12-01"""
from __future__ import annotations

from homeassistant.components.button import ButtonDeviceClass, ButtonEntity
from homeassistant.const import EntityCategory

from .entity import TswEntity, setup_platform


async def async_setup_entry(hass, entry, async_add_entities):
    setup_platform(hass, entry, async_add_entities,
                   lambda mgr, pid: [TswButton(mgr, pid, "reload", "reload", None),
                                     TswButton(mgr, pid, "reboot", "reboot", ButtonDeviceClass.RESTART)])


class TswButton(TswEntity, ButtonEntity):
    _attr_entity_category = EntityCategory.CONFIG

    def __init__(self, mgr, pid, key, cmd, dc):
        super().__init__(mgr, pid, key)
        self._cmd = cmd
        self._attr_device_class = dc

    async def async_press(self) -> None:
        self.command(self._cmd)
