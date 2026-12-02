"""TSW Panel - update Firmware (OTA).  v0.8.1 2026-12-02 (Fortschritt in % als update_percentage)

Firmware-Dateien legt der Nutzer in den HA-Konfigordner  tsw_panel/  (z. B. /config/tsw_panel/):
  tsw750_<version>.json  {"version", "file", "sha256", "raw_sha256", "raw_size", "notes"}  + die .gz-Datei aus "file"
(erzeugt vom Image-Build, post-image.sh). Die hoechste Version gilt als "neueste".
Installieren -> Befehl "ota" mit Pfad /api/tsw_panel/ota/<schluessel>/<datei> ans Panel; das Panel laedt per HTTP,
schreibt in den freien Slot (A/B), startet neu und bestaetigt nach erfolgreicher HA-Verbindung (sonst Rueckfall).
Installiert = Image-Version aus dem Firmware-Sensor ("1.3 (tsw-panel 0.9)" -> "1.3"). Panels ab Image 1.3.
"""
from __future__ import annotations

import json
import re
import secrets
import time
from pathlib import Path

from aiohttp import web

from homeassistant.components.http import HomeAssistantView
from homeassistant.components.update import UpdateEntity, UpdateEntityFeature
from homeassistant.exceptions import HomeAssistantError

from .const import DOMAIN
from .entity import TswEntity, setup_platform

KEY = secrets.token_urlsafe(24)          # je HA-Start neu; Download ohne Anmeldung nur mit diesem Schluessel
URL = "/api/tsw_panel/ota"


def fw_dir(hass) -> Path:
    return Path(hass.config.path(DOMAIN))


def _ver(v: str) -> tuple:
    return tuple(int(x) for x in re.findall(r"\d+", v or "")[:4])


def latest(hass) -> dict | None:
    """Neuestes gueltiges Manifest im Firmware-Ordner (blockierend -> Executor)."""
    best = None
    for f in sorted(fw_dir(hass).glob("*.json")):
        try:
            m = json.loads(f.read_text())
            if not all(k in m for k in ("version", "file", "sha256", "raw_sha256", "raw_size")):
                continue
            if "/" in m["file"] or not (f.parent / m["file"]).is_file():
                continue
        except (OSError, ValueError):
            continue
        if best is None or _ver(m["version"]) > _ver(best["version"]):
            best = m
    return best


class OtaView(HomeAssistantView):
    url = URL + "/{key}/{name}"
    name = "api:tsw_panel:ota"
    requires_auth = False                # Panel laedt mit wget (ohne HA-Token); Schutz ueber KEY

    def __init__(self, hass) -> None:
        self.hass = hass

    async def get(self, request, key, name):
        hass = self.hass
        if not secrets.compare_digest(key, KEY) or "/" in name or not name.endswith(".gz"):
            return web.Response(status=404)
        p = fw_dir(hass) / name
        if not await hass.async_add_executor_job(p.is_file):
            return web.Response(status=404)
        return web.FileResponse(p)


async def async_setup_entry(hass, entry, async_add_entities):
    if not hass.data[DOMAIN].get("ota_view"):
        hass.http.register_view(OtaView(hass))
        hass.data[DOMAIN]["ota_view"] = True
    await hass.async_add_executor_job(lambda: fw_dir(hass).mkdir(exist_ok=True))
    setup_platform(hass, entry, async_add_entities, lambda mgr, pid: [TswUpdate(mgr, pid)])


class TswUpdate(TswEntity, UpdateEntity):
    _online_only = False
    _attr_supported_features = UpdateEntityFeature.INSTALL | UpdateEntityFeature.RELEASE_NOTES | UpdateEntityFeature.PROGRESS
    _attr_title = "TSW Panel Image"

    def __init__(self, mgr, pid):
        super().__init__(mgr, pid, "firmware_update")
        self._latest: dict | None = None
        self._started = 0.0

    async def async_update(self) -> None:
        self._latest = await self.hass.async_add_executor_job(latest, self.hass)

    async def async_added_to_hass(self) -> None:
        await super().async_added_to_hass()
        await self.async_update()
        self.async_schedule_update_ha_state()

    @property
    def should_poll(self) -> bool:        # Firmware-Ordner alle 30 s neu lesen
        return True

    @property
    def installed_version(self) -> str | None:
        fw = self.meta.get("fw") or ""
        return fw.split(" ")[0] or None

    @property
    def latest_version(self) -> str | None:
        return self._latest["version"] if self._latest else self.installed_version

    @property
    def in_progress(self) -> bool:
        st = self.st.get("ota") or ""
        if st.startswith(("Fehler", "Aktualisiert")):
            return False
        if st:
            return True
        return time.monotonic() - self._started < 120 and self.installed_version != self.latest_version

    @property
    def update_percentage(self) -> int | None:          # HA >= 2025.1: Fortschrittsbalken; Panel meldet "...: 37 %"
        m = re.search(r"(\d+) %", self.st.get("ota") or "")
        return int(m.group(1)) if m and self.in_progress else None

    @property
    def extra_state_attributes(self) -> dict:
        return {"ota_status": self.st.get("ota")}

    async def async_release_notes(self) -> str | None:
        return (self._latest or {}).get("notes")

    async def async_install(self, version, backup, **kwargs) -> None:
        m = self._latest
        if not m:
            raise HomeAssistantError(f"Keine Firmware in {fw_dir(self.hass)}")
        if not self.mgr.online(self.pid):
            raise HomeAssistantError("Panel nicht verbunden")
        if _ver(self.installed_version or "") < (1, 3):
            raise HomeAssistantError("OTA ab Image 1.3 (A/B-Slots) - einmal per SD-Karte aufspielen")
        self._started = time.monotonic()
        self.command("ota", path=f"{URL}/{KEY}/{m['file']}", sha256=m["sha256"], raw_sha256=m["raw_sha256"],
                     raw_size=int(m["raw_size"]), version=m["version"])
