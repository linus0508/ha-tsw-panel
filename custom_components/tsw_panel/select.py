"""TSW Panel - select aktuelle Seite.  v0.4.0 2026-12-01

Optionen = Seitentitel aus dem Layout (doppelte Titel mit Seiten-ID unterschieden), Auswahl -> Befehl page.
"""
from __future__ import annotations

from homeassistant.components.select import SelectEntity

from .entity import TswEntity, setup_platform


async def async_setup_entry(hass, entry, async_add_entities):
    setup_platform(hass, entry, async_add_entities, lambda mgr, pid: [TswPage(mgr, pid)])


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
