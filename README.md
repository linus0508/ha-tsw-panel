# TSW Panel für Home Assistant

Custom Integration für Wandpanels mit eigener Firmware (`tsw-panel`, C/LVGL),
zuerst für umgebaute Crestron TSW-750/752. Die Panels sprechen direkt per
Home-Assistant-WebSocket-API; Layouts werden pro Panel in Home Assistant
gepflegt und live auf das Panel übertragen.

> **Status: 0.0.1 – Grundgerüst.** Installation und Einrichtung funktionieren,
> Funktionen folgen (siehe Roadmap).

## Installation (HACS)
1. HACS → ⋮ → *Benutzerdefinierte Repositories* → URL dieses Repos, Typ **Integration**.
2. „TSW Panel“ herunterladen, Home Assistant neu starten.
3. Einstellungen → Geräte & Dienste → *Integration hinzufügen* → „TSW Panel“.

## Roadmap
- [ ] WebSocket-API: `tsw_panel/register`, `subscribe`, `report`, `key`, `get_config`, `save_config`
- [ ] Speicher der Layouts je Panel (`.storage/tsw_panel`), Validierung (Raster, Kacheltypen)
- [ ] Jedes Panel als Gerät: Online, Hintergrundbeleuchtung, aktuelle Seite, Neu laden, Firmware/IP
- [ ] Event `tsw_panel_key` + Gerätetrigger für die Soft-Keys
- [ ] Editor als Seitenleisten-Panel (Raster-Editor, Entity-Picker, Layout kopieren)

## Lizenz
MIT, siehe `LICENSE`.
