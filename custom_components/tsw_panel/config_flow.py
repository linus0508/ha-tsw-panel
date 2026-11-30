"""TSW Panel - Einrichtung ueber die Oberflaeche.  v0.0.1 2026-11-30"""
from __future__ import annotations

from typing import Any

from homeassistant.config_entries import ConfigFlow, ConfigFlowResult

from .const import DOMAIN


class TswPanelConfigFlow(ConfigFlow, domain=DOMAIN):
    """Ein einziger Eintrag; Panels melden sich spaeter selbst an."""

    VERSION = 1

    async def async_step_user(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        await self.async_set_unique_id(DOMAIN)
        self._abort_if_unique_id_configured()
        if user_input is not None:
            return self.async_create_entry(title="TSW Panel", data={})
        return self.async_show_form(step_id="user")
