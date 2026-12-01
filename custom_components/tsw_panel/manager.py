"""TSW Panel - Verwaltung der Panels (Speicher, Geraete, Abos).  v0.6.0 2026-12-01 (unerlaubte Groessen beim Laden angleichen;
0.5.0: Kalenderfarbe geaendert -> Layout neu senden)"""
from __future__ import annotations

import copy
import logging
from collections.abc import Callable
from typing import Any

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.dispatcher import async_dispatcher_send
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from .const import DOMAIN, STORAGE_KEY, STORAGE_VERSION
from .layout import default_config, entities_of, grid_from_profile, normalize_sizes, validate

_LOGGER = logging.getLogger(__name__)

SIGNAL_UPDATE = f"{DOMAIN}_update"   # Dispatcher: (panel_id)
SIGNAL_NEW = f"{DOMAIN}_new"         # Dispatcher: (panel_id) - Panel erstmals angelegt -> Entities


def mac_of(panel_id: str) -> str | None:
    """panel_id = MAC ohne Trenner (12 Hex-Zeichen) -> aa:bb:cc:dd:ee:ff."""
    if len(panel_id) == 12 and all(c in "0123456789abcdef" for c in panel_id):
        return ":".join(panel_id[i:i + 2] for i in range(0, 12, 2))
    return None


class PanelManager:
    """Haelt Layouts (persistent) und Laufzeitzustand (Abos, Reports) aller Panels."""

    def __init__(self, hass: HomeAssistant, entry: ConfigEntry) -> None:
        self.hass = hass
        self.entry = entry
        self._store: Store[dict] = Store(hass, STORAGE_VERSION, STORAGE_KEY)
        self.panels: dict[str, dict] = {}            # pid -> {"config", "meta"}
        self.state: dict[str, dict] = {}             # pid -> letzter Report + online
        self._subs: dict[str, set[Callable[[dict], None]]] = {}
        self._dev: dict[str, str] = {}               # pid -> device_id (aus async_get_or_create)
        self.hints: dict[str, list[str]] = {}         # pid -> Hinweise fuer den Editor (Groessen angeglichen)

    async def async_load(self) -> None:
        data = await self._store.async_load() or {}
        self.panels = data.get("panels", {})
        for pid, p in self.panels.items():
            self._device(pid, p["meta"])
            # Design v1.3 8.7: alte Konfig mit nicht gezeichneten Groessen -> naechstkleinere erlaubte
            cfg, hints = normalize_sizes(p["config"])
            if hints:
                p["config"] = cfg
                self.hints[pid] = hints
                for h in hints:
                    _LOGGER.warning("Panel %s: %s", pid, h)
        self.entry.async_on_unload(
            self.hass.bus.async_listen(er.EVENT_ENTITY_REGISTRY_UPDATED, self._registry_updated))

    @callback
    def _registry_updated(self, event) -> None:
        """Kalenderfarbe in HA geaendert (Entity-Optionen) -> betroffenen Panels das Layout erneut senden."""
        d = event.data
        eid = d.get("entity_id", "")
        if d.get("action") != "update" or not eid.startswith("calendar.") or "options" not in d.get("changes", {}):
            return
        for pid, p in self.panels.items():
            if eid in entities_of(p["config"]):
                self.push(pid, {"event": "config", "config": p["config"]})

    @callback
    def _save(self) -> None:
        self._store.async_delay_save(lambda: {"panels": self.panels}, 2)

    @callback
    def _device(self, pid: str, meta: dict) -> dr.DeviceEntry:
        mac = mac_of(pid)
        prof = meta.get("profile") or {}
        dev = dr.async_get(self.hass).async_get_or_create(
            config_entry_id=self.entry.entry_id,
            identifiers={(DOMAIN, pid)},
            connections={(dr.CONNECTION_NETWORK_MAC, mac)} if mac else set(),
            manufacturer="TSW Panel",
            model=prof.get("id") or "Wandpanel",
            name=meta.get("name") or f"TSW-Panel {pid}",
            sw_version=meta.get("fw"),
        )
        self._dev[pid] = dev.id
        return dev

    def device_id(self, pid: str) -> str | None:
        return self._dev.get(pid)

    def pid_of_device(self, device_id: str) -> str | None:
        dev = dr.async_get(self.hass).async_get(device_id)
        if dev:
            for dom, ident in dev.identifiers:
                if dom == DOMAIN:
                    return ident
        return None

    # ---- Panel -> HA -------------------------------------------------------
    @callback
    def register(self, pid: str, info: dict) -> dict:
        """Panel meldet sich an; legt bei Erstkontakt Geraet + Standard-Layout an."""
        p = self.panels.get(pid)
        now = dt_util.utcnow().isoformat()
        if p is None:
            name = f"TSW-Panel {pid}"
            grid = grid_from_profile(info.get("profile"))
            p = {"config": default_config(pid, name, grid),
                 "meta": {"name": name, "first_seen": now}}
            self.panels[pid] = p
            _LOGGER.info("Neues Panel %s angelegt (Raster %sx%s)", pid, grid["cols"], grid["rows"])
            new = True
        else:
            new = False
        meta = p["meta"]
        for k in ("hostname", "fw", "ip", "profile"):
            if k in info:
                meta[k] = info[k]
        meta["last_seen"] = now
        self.state.get(pid, {}).pop("ota", None)        # alter OTA-Status gilt nach Neuanmeldung nicht mehr
        self._device(pid, meta)
        self._save()
        if new:
            async_dispatcher_send(self.hass, SIGNAL_NEW, pid)
        async_dispatcher_send(self.hass, SIGNAL_UPDATE, pid)
        return p

    @callback
    def subscribe(self, pid: str, send: Callable[[dict], None]) -> Callable[[], None]:
        self._subs.setdefault(pid, set()).add(send)
        self.state.setdefault(pid, {})["online"] = True
        async_dispatcher_send(self.hass, SIGNAL_UPDATE, pid)

        @callback
        def unsub() -> None:
            s = self._subs.get(pid, set())
            s.discard(send)
            if not s:
                self.state.setdefault(pid, {})["online"] = False
                async_dispatcher_send(self.hass, SIGNAL_UPDATE, pid)
        return unsub

    def online(self, pid: str) -> bool:
        return bool(self._subs.get(pid))

    @callback
    def report(self, pid: str, data: dict) -> None:
        st = self.state.setdefault(pid, {})
        st.update({k: v for k, v in data.items() if k != "panel_id"})
        async_dispatcher_send(self.hass, SIGNAL_UPDATE, pid)
        # Selbstheilung: Panel meldet veraltetes Layout -> aktuelles erneut schicken
        p = self.panels.get(pid)
        if p and "rev" in data and data["rev"] != p["config"].get("rev"):
            _LOGGER.info("Panel %s meldet rev %s, aktuell %s - sende Layout erneut",
                         pid, data["rev"], p["config"].get("rev"))
            self.push(pid, {"event": "config", "config": p["config"]})

    # ---- Editor -> HA ------------------------------------------------------
    @callback
    def save_config(self, pid: str, cfg: dict) -> tuple[int | None, list[str], int]:
        """Prueft und speichert; erhoeht rev; schiebt die Konfig an das Panel."""
        if pid not in self.panels:
            return None, [f"Panel {pid} unbekannt"], 0
        cfg = copy.deepcopy(cfg)
        cfg.setdefault("panel", {})["id"] = pid
        cfg.setdefault("grid", self.panels[pid]["config"].get("grid"))
        errors = validate(cfg)
        if errors:
            return None, errors, 0
        cfg["rev"] = int(self.panels[pid]["config"].get("rev", 0)) + 1
        self.hints.pop(pid, None)
        self.panels[pid]["config"] = cfg
        name = cfg["panel"].get("name")
        if name:
            self.panels[pid]["meta"]["name"] = name
            if pid in self._dev:
                dr.async_get(self.hass).async_update_device(self._dev[pid], name=name)
        self._save()
        n = self.push(pid, {"event": "config", "config": cfg})
        async_dispatcher_send(self.hass, SIGNAL_UPDATE, pid)      # z. B. Seitenliste des select
        _LOGGER.info("Layout %s rev %s gespeichert, an %d Verbindung(en) gesendet", pid, cfg["rev"], n)
        return cfg["rev"], [], n

    @callback
    def push(self, pid: str, msg: dict) -> int:
        """Nachricht an alle Abos des Panels; Rueckgabe: Anzahl Empfaenger."""
        subs = list(self._subs.get(pid, ()))
        for send in subs:
            send(msg)
        return len(subs)

    @callback
    def remove(self, pid: str) -> None:
        self.panels.pop(pid, None)
        self.state.pop(pid, None)
        self._save()
