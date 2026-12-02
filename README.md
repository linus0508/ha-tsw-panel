# TSW Panel für Home Assistant

Custom Integration für Wandpanels mit eigener Firmware (`tsw-panel`, C/LVGL),
zuerst für umgebaute Crestron TSW-750/752. Die Panels sprechen direkt per
Home-Assistant-WebSocket-API; Layouts werden pro Panel in Home Assistant
gepflegt und live auf das Panel übertragen.

> **Status: 0.3.0** – Panels melden sich an, bekommen ihr Layout live, schicken
> Tastendrücke. Layout-Editor in der Seitenleiste „Wandpanels“ (nur Admin).

## Installation (HACS)
1. HACS → ⋮ → *Benutzerdefinierte Repositories* → URL dieses Repos, Typ **Integration**.
2. „TSW Panel“ herunterladen, Home Assistant neu starten.
3. Einstellungen → Geräte & Dienste → *Integration hinzufügen* → „TSW Panel“.

## Roadmap
- [x] WebSocket-API für Panels und Editor (siehe unten)
- [x] Speicher der Layouts je Panel (`.storage/tsw_panel`), Prüfung (Raster, Überlappung, Kacheltypen, Aktionen)
- [x] Jedes Panel als Gerät, Standard-Layout beim ersten Kontakt
- [x] Event `tsw_panel_key` + Gerätetrigger „Taste X kurz/lang“
- [x] Geräte-Entities je Panel (ab 0.4.0): `binary_sensor` Online · `light` Hintergrundbeleuchtung (an/aus, Helligkeit) ·
  `select` aktuelle Seite · `button` Neu laden (Oberfläche) und Neustart (Panel) · `sensor` Firmware und IP-Adresse
- [x] Ab 0.5.0: Kalenderfarben aus Home Assistant (Entitätseinstellungen des Kalenders, HA ≥ 2026.2) gehen automatisch ans Panel;
  Editor-Felder „Temperatur je Voreinstellung“ (Klima) und „Beschreibung je Option“ (Auswahl)
- [x] Ab 0.6.0 (Design v1.3): Kachelgrößen nur wie im Design gezeichnet (Editor rastet ein, alte Layouts werden beim
  Laden auf die nächstkleinere erlaubte Größe gesetzt + Hinweis) · Feld „Kurzname“ für 1×1-Kacheln · Statuskachel:
  0–2 Werte (Entity, Icon, Zusatz) · Hinweise: Text je Eintrag optional · Kacheltyp „Kamera“
- [x] Ab 0.6.1: Felder „Einheit“ (wenn HA keine liefert) und „Nachkommastellen“ je Kachel und Statuswert · Kamera-Größe frei ab 2×2,
  Standard nach Seitenverhältnis · Vorschau zeigt Statuswerte, Kurznamen in 1×1 und das Kamerabild
- [x] Ab 0.7.0: `select` **Farbschema** (Dunkel/Hell) am Gerät · `update` **Firmware-Update** (OTA, Panel-Image ≥ 1.3):
  Manifest `tsw750_<version>.json` + `tsw750_<version>_rootfs.ext4.gz` aus dem Image-Build in den Ordner `tsw_panel/`
  im HA-Konfigordner legen → Gerät → Installieren. Panel prüft SHA256, schreibt den freien Slot (A/B) und fällt
  automatisch zurück, wenn der neue Stand Home Assistant nicht binnen 5 min erreicht. Download nur über `http`.
- [x] Ab 0.7.2: Kamera-Kachel „Bild aktualisieren alle“ ab 1 s (Panel-Image ≥ 1.6, ältere Panels nehmen 2 s)
- [x] Ab 0.7.3: Editor-Vorschau der Statusleiste wie am Panel (ohne Werte rückt die Uhr nach rechts, Wert-Icons nach Gerätetyp)
- [x] Ab 0.8.0: **Licht-Taste als Lichtschalter** (Editor → Tasten → Licht → „Lichtschalter“): kurz = Gerät umschalten, lang = Lampen-Seite. Neue Aktionen „Gerät umschalten“ / „Geräteseite öffnen“ für alle Tasten und Kacheln (Panel-Image ≥ 1.7)
- [x] Ab 0.8.1: Editor-Vorschau zeigt jede Kachel wie das Panel (alle Typen und Größen, Wetter-Vorhersage/Termine aus HA) · Firmware-Update mit Fortschrittsbalken (Panel-Image ≥ 1.8)
- [x] Editor als Seitenleisten-Panel „Wandpanels“: Vorschau, Kacheln anlegen/ziehen/skalieren, Seiten, Soft-Keys, Anzeige, Bildschirmschoner, Layout kopieren

## Editor
Seitenleiste → **Wandpanels** (nur Administratoren). Panel oben auswählen (Punkt = verbunden), dann:
- freies Feld antippen → Kacheltyp wählen; Kachel ziehen = verschieben; Punkt unten rechts ziehen = Größe
  (rastet nur auf erlaubte Größen ein; kein Überlappen möglich, roter Rahmen = kein Platz); Entf = Kachel löschen
- rechts: **Kachel** (Typ, Entity, Beschriftung, Icon, Akzentfarbe, bei Klima/Auswahl Zusatzangaben, Tippen/Halten), **Seite**, **Tasten**, **Panel** (Name, Farbschema,
  Helligkeit, Bildschirmschoner)
- **Speichern** prüft das Layout und schickt es sofort an das Panel; ist das Panel offline, übernimmt es das Layout beim
  nächsten Verbinden

## WebSocket-API
| Befehl | Wer | Zweck |
|---|---|---|
| `tsw_panel/register` `{panel_id, hostname?, fw?, ip?, profile?}` | Panel | Gerät anlegen/aktualisieren |
| `tsw_panel/subscribe` `{panel_id}` | Panel | Ergebnis, dann Events `{event:"config", config, entities}` und `{event:"command", cmd, …}` |
| `tsw_panel/report` `{panel_id, screen?, brightness?, page?, rev?}` | Panel | Zustand melden |
| `tsw_panel/key` `{panel_id, key, press}` | Panel | Event `tsw_panel_key` (`key`: power/home/light/up/down, `press`: tap/hold) |
| `tsw_panel/list` | Admin | alle Panels mit Status |
| `tsw_panel/get_config` / `save_config` `{panel_id, config}` | Admin | Layout lesen / prüfen + speichern (erhöht `rev`, schiebt live ans Panel) |
| `tsw_panel/command` `{panel_id, cmd, …}` | Admin | `reload`, `screen_on`, `screen_off`, `page`, `brightness` |
| `tsw_panel/remove` `{panel_id}` | Admin | Panel samt Layout löschen |

Panels brauchen keinen Admin-Benutzer. Empfohlen: je Panel ein eigener HA-Benutzer mit Long-Lived-Token.

## Tests
`python3 -m unittest discover -s tests` (Layout-Prüfung, ohne Home Assistant)

## Lizenz
MIT, siehe `LICENSE`.
