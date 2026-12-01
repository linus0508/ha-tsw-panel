"""TSW Panel - binary_sensor Online (Abo aktiv).  v0.4.0 2026-12-01"""
from __future__ import annotations

from homeassistant.components.binary_sensor import BinarySensorDeviceClass, BinarySensorEntity
from homeassistant.const import EntityCategory

from .entity import TswEntity, setup_platform


async def async_setup_entry(hass, entry, async_add_entities):
    setup_platform(hass, entry, async_add_entities, lambda mgr, pid: [TswOnline(mgr, pid)])


class TswOnline(TswEntity, BinarySensorEntity):
    _attr_device_class = BinarySensorDeviceClass.CONNECTIVITY
    _attr_entity_category = EntityCategory.DIAGNOSTIC
    _online_only = False

    def __init__(self, mgr, pid):
        super().__init__(mgr, pid, "online")

    @property
    def is_on(self) -> bool:
        return self.mgr.online(self.pid)
