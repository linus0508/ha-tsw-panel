"""TSW Panel - Basis der Geraete-Entities je Panel.  v0.4.0 2026-12-01

Konfig-Format v0.2, Abschnitt 2: binary_sensor Online, light Hintergrundbeleuchtung, select Seite,
button Neu laden/Neustart, sensor Firmware/IP. Zustand kommt aus tsw_panel/report (manager.state),
Stammdaten aus tsw_panel/register (manager.panels[pid]["meta"]).
"""
from __future__ import annotations

from collections.abc import Callable, Iterable

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.device_registry import DeviceInfo
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.entity import Entity

from .const import DOMAIN
from .manager import SIGNAL_NEW, SIGNAL_UPDATE, PanelManager


class TswEntity(Entity):
    """Eine Entity eines Panels; aktualisiert sich bei SIGNAL_UPDATE(pid)."""

    _attr_has_entity_name = True
    _attr_should_poll = False
    _online_only = True          # nicht verfuegbar, solange das Panel nicht verbunden ist

    def __init__(self, mgr: PanelManager, pid: str, key: str) -> None:
        self.mgr = mgr
        self.pid = pid
        self._attr_unique_id = f"{pid}_{key}"
        self._attr_translation_key = key
        self._attr_device_info = DeviceInfo(identifiers={(DOMAIN, pid)})

    @property
    def available(self) -> bool:
        return self.pid in self.mgr.panels and (not self._online_only or self.mgr.online(self.pid))

    @property
    def st(self) -> dict:
        return self.mgr.state.get(self.pid, {})

    @property
    def meta(self) -> dict:
        return self.mgr.panels.get(self.pid, {}).get("meta", {})

    async def async_added_to_hass(self) -> None:
        @callback
        def upd(pid: str) -> None:
            if pid == self.pid:
                self.async_write_ha_state()
        self.async_on_remove(async_dispatcher_connect(self.hass, SIGNAL_UPDATE, upd))

    def command(self, cmd: str, **kw) -> None:
        self.mgr.push(self.pid, {"event": "command", "cmd": cmd, **kw})


def setup_platform(hass: HomeAssistant, entry: ConfigEntry, add: Callable,
                   make: Callable[[PanelManager, str], Iterable[Entity]]) -> None:
    """Entities fuer alle bekannten Panels anlegen und fuer neu angemeldete nachziehen."""
    mgr: PanelManager = hass.data[DOMAIN]["manager"]
    add([e for pid in mgr.panels for e in make(mgr, pid)])

    @callback
    def new(pid: str) -> None:
        add(list(make(mgr, pid)))
    entry.async_on_unload(async_dispatcher_connect(hass, SIGNAL_NEW, new))
