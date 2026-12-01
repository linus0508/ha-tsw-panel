"""TSW Panel - select aktuelle Seite + Farbschema.  v0.7.0 2026-12-01

Seite: Optionen = Seitentitel aus dem Layout (doppelte Titel mit Seiten-ID unterschieden), Auswahl -> Befehl page.
Farbschema (0.7.0): dark/light = Feld "theme" des Layouts; Auswahl speichert das Layout (rev+1) und schickt es ans Panel.
"""
from __future__ import annotations

from homeassistant.components.select import SelectEntity

from .entity import TswEntity, setup_platform


async def async_setup_entry(hass, entry, async_add_entities):
    setup_platform(hass, entry, async_add_entities, lambda mgr, pid: [TswPage(mgr, pid), TswTheme(mgr, pid)])


class TswPage(TswEntity, SelectEntity):
    def __init__(self, mgr, pid):
        super().__init__(mgr, pid, "page")

    def _pages(self) -> list[tuple[str, str]]:
        """[(Anzeigename, Seiten-ID)]"""
        pages = self.mgr.panels.get(self.pid, {}).get("config", {}).get("pages", [])
        titles = [p.get("title") or p.get("id", "") for p in pages]
        return [(t if titles.count(t) == 1 else f"{t} ({p.get('id')})", p.get("id", ""))
                for t, p in zip(titles, pages)]

    @property
    def options(self) -> list[str]:
        return [n for n, _ in self._pages()]

    @property
    def current_option(self) -> str | None:
        cur = self.st.get("page")
        return next((n for n, i in self._pages() if i == cur), None)

    async def async_select_option(self, option: str) -> None:
        pid = next((i for n, i in self._pages() if n == option), None)
        if pid:
            self.command("page", page=pid)


class TswTheme(TswEntity, SelectEntity):
    _online_only = False          # Layout ist auch offline aenderbar, Panel holt es beim Verbinden
    _attr_options = ["dark", "light"]
    _attr_icon = "mdi:theme-light-dark"

    def __init__(self, mgr, pid):
        super().__init__(mgr, pid, "theme")

    @property
    def current_option(self) -> str | None:
        t = self.mgr.panels.get(self.pid, {}).get("config", {}).get("theme", "dark")
        return "light" if t == "light" else "dark"

    async def async_select_option(self, option: str) -> None:
        cfg = self.mgr.panels.get(self.pid, {}).get("config")
        if cfg is None or option == self.current_option:
            return
        rev, errors, _ = self.mgr.save_config(self.pid, dict(cfg, theme=option))
        if errors:
            from homeassistant.exceptions import HomeAssistantError
            raise HomeAssistantError("; ".join(errors))
