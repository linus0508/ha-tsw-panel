"""TSW Panel - sensor Firmware und IP-Adresse (diagnostisch).  v0.4.0 2026-12-01"""
from __future__ import annotations

from homeassistant.components.sensor import SensorEntity
from homeassistant.const import EntityCategory

from .entity import TswEntity, setup_platform


async def async_setup_entry(hass, entry, async_add_entities):
    setup_platform(hass, entry, async_add_entities,
                   lambda mgr, pid: [TswMeta(mgr, pid, "firmware", "fw"), TswMeta(mgr, pid, "ip", "ip")])


class TswMeta(TswEntity, SensorEntity):
    _attr_entity_category = EntityCategory.DIAGNOSTIC
    _online_only = False

    def __init__(self, mgr, pid, key, field):
        super().__init__(mgr, pid, key)
        self._field = field

    @property
    def native_value(self) -> str | None:
        return self.meta.get(self._field)
