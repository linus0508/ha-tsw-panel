"""TSW Panel - WebSocket-API.  v0.6.0 2026-12-01 (get_config liefert _hints: angeglichene Groessen; 0.5.0: Kalenderfarben)

Panel -> HA:  tsw_panel/register, tsw_panel/subscribe, tsw_panel/report, tsw_panel/key
Editor -> HA: tsw_panel/list, tsw_panel/get_config, tsw_panel/save_config,
              tsw_panel/remove, tsw_panel/command (nur Admin)
"""
from __future__ import annotations

import re
from typing import Any

import voluptuous as vol

from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import entity_registry as er

from .const import DOMAIN, EVENT_KEY, KEYS, PRESSES
from .layout import entities_of, with_calendar_colors

PANEL_ID = vol.All(str, vol.Match(re.compile(r"^[a-z0-9_-]{1,32}$")))


def calendar_color(hass: HomeAssistant, entity_id: str) -> str | None:
    """Kalenderfarbe aus der Entity-Registry (HA >= 2026.2: options["calendar"]["color"] = "#RRGGBB")."""
    ent = er.async_get(hass).async_get(entity_id)
    col = ent.options.get("calendar", {}).get("color") if ent else None
    return col if isinstance(col, str) and re.fullmatch(r"#[0-9A-Fa-f]{6}", col) else None


def _mgr(hass: HomeAssistant, connection, msg) -> Any:
    mgr = hass.data.get(DOMAIN, {}).get("manager")
    if mgr is None:
        connection.send_error(msg["id"], "not_loaded", "TSW Panel ist nicht eingerichtet")
    return mgr


@callback
def async_register(hass: HomeAssistant) -> None:
    for h in (ws_register, ws_subscribe, ws_report, ws_key,
              ws_list, ws_get_config, ws_save_config, ws_remove, ws_command):
        websocket_api.async_register_command(hass, h)


# ---- Panel -> HA -----------------------------------------------------------
@websocket_api.websocket_command({
    vol.Required("type"): "tsw_panel/register",
    vol.Required("panel_id"): PANEL_ID,
    vol.Optional("hostname"): str,
    vol.Optional("fw"): str,
    vol.Optional("ip"): str,
    vol.Optional("profile"): dict,
})
@callback
def ws_register(hass, connection, msg):
    if (mgr := _mgr(hass, connection, msg)) is None:
        return
    info = {k: msg[k] for k in ("hostname", "fw", "ip", "profile") if k in msg}
    p = mgr.register(msg["panel_id"], info)
    connection.send_result(msg["id"], {
        "rev": p["config"].get("rev"),
        "device_id": mgr.device_id(msg["panel_id"]),
    })


@websocket_api.websocket_command({
    vol.Required("type"): "tsw_panel/subscribe",
    vol.Required("panel_id"): PANEL_ID,
})
@callback
def ws_subscribe(hass, connection, msg):
    """Antwort: result, danach sofort Event {event:"config"}; spaeter config/command-Pushes."""
    if (mgr := _mgr(hass, connection, msg)) is None:
        return
    pid = msg["panel_id"]
    if pid not in mgr.panels:
        connection.send_error(msg["id"], "not_registered", "erst tsw_panel/register senden")
        return

    @callback
    def send(data: dict) -> None:
        if data.get("event") == "config":
            data = {**data, "config": with_calendar_colors(data["config"], lambda e: calendar_color(hass, e)),
                    "entities": entities_of(data["config"])}
        connection.send_message(websocket_api.event_message(msg["id"], data))

    connection.subscriptions[msg["id"]] = mgr.subscribe(pid, send)
    connection.send_result(msg["id"])
    send({"event": "config", "config": mgr.panels[pid]["config"]})


@websocket_api.websocket_command({
    vol.Required("type"): "tsw_panel/report",
    vol.Required("panel_id"): PANEL_ID,
    vol.Optional("screen"): vol.In(["on", "dim", "off"]),
    vol.Optional("brightness"): vol.All(int, vol.Range(0, 255)),
    vol.Optional("page"): str,
    vol.Optional("rev"): int,
    vol.Optional("ota"): vol.All(str, vol.Length(max=200)),     # 0.7.1: OTA-Status vom Panel (tsw-ota)
})
@callback
def ws_report(hass, connection, msg):
    if (mgr := _mgr(hass, connection, msg)) is None:
        return
    mgr.report(msg["panel_id"], {k: v for k, v in msg.items() if k not in ("id", "type")})
    connection.send_result(msg["id"])


@websocket_api.websocket_command({
    vol.Required("type"): "tsw_panel/key",
    vol.Required("panel_id"): PANEL_ID,
    vol.Required("key"): vol.In(KEYS),
    vol.Required("press"): vol.In(PRESSES),
})
@callback
def ws_key(hass, connection, msg):
    if (mgr := _mgr(hass, connection, msg)) is None:
        return
    hass.bus.async_fire(EVENT_KEY, {
        "panel_id": msg["panel_id"],
        "device_id": mgr.device_id(msg["panel_id"]),
        "key": msg["key"],
        "press": msg["press"],
    }, context=connection.context(msg))
    connection.send_result(msg["id"])


# ---- Editor -> HA (Admin) ----------------------------------------------------
@websocket_api.websocket_command({vol.Required("type"): "tsw_panel/list"})
@websocket_api.require_admin
@callback
def ws_list(hass, connection, msg):
    if (mgr := _mgr(hass, connection, msg)) is None:
        return
    connection.send_result(msg["id"], [
        {"panel_id": pid, **p["meta"], "rev": p["config"].get("rev"),
         "online": mgr.online(pid), "state": mgr.state.get(pid, {}),
         "device_id": mgr.device_id(pid)}
        for pid, p in mgr.panels.items()
    ])


@websocket_api.websocket_command({
    vol.Required("type"): "tsw_panel/get_config",
    vol.Required("panel_id"): PANEL_ID,
})
@websocket_api.require_admin
@callback
def ws_get_config(hass, connection, msg):
    if (mgr := _mgr(hass, connection, msg)) is None:
        return
    p = mgr.panels.get(msg["panel_id"])
    if p is None:
        connection.send_error(msg["id"], "not_found", "Panel unbekannt")
        return
    # _hints: Groessen beim Laden angeglichen (v1.3 8.7) - der Editor zeigt sie an und entfernt das Feld
    connection.send_result(msg["id"], {**p["config"], "_hints": mgr.hints.get(msg["panel_id"], [])})


@websocket_api.websocket_command({
    vol.Required("type"): "tsw_panel/save_config",
    vol.Required("panel_id"): PANEL_ID,
    vol.Required("config"): dict,
})
@websocket_api.require_admin
@callback
def ws_save_config(hass, connection, msg):
    if (mgr := _mgr(hass, connection, msg)) is None:
        return
    cfg = {k: v for k, v in msg["config"].items() if k != "_hints"}
    rev, errors, delivered = mgr.save_config(msg["panel_id"], cfg)
    if errors:
        connection.send_error(msg["id"], "invalid_config", "; ".join(errors[:10]))
        return
    connection.send_result(msg["id"], {"rev": rev, "delivered": delivered})


@websocket_api.websocket_command({
    vol.Required("type"): "tsw_panel/remove",
    vol.Required("panel_id"): PANEL_ID,
})
@websocket_api.require_admin
@callback
def ws_remove(hass, connection, msg):
    if (mgr := _mgr(hass, connection, msg)) is None:
        return
    mgr.remove(msg["panel_id"])
    connection.send_result(msg["id"])


@websocket_api.websocket_command({
    vol.Required("type"): "tsw_panel/command",
    vol.Required("panel_id"): PANEL_ID,
    vol.Required("cmd"): vol.In(["reload", "screen_on", "screen_off", "page", "brightness"]),
    vol.Optional("page"): str,
    vol.Optional("brightness"): vol.All(int, vol.Range(0, 255)),
})
@websocket_api.require_admin
@callback
def ws_command(hass, connection, msg):
    if (mgr := _mgr(hass, connection, msg)) is None:
        return
    n = mgr.push(msg["panel_id"], {"event": "command",
                                   **{k: v for k, v in msg.items() if k not in ("id", "type", "panel_id")}})
    connection.send_result(msg["id"], {"delivered": n})
