// TSW Panel – Layout-Editor (HA-Seitenleiste "Wandpanels")  v0.6.0  2026-12-01
// 0.8.1: Kachel-Vorschau neu nach Panel (alle Typen/Groessen, abgeglichen mit 10_Skripte/editor_vergleich.py), Tippen/Halten vereinheitlicht
// 0.8.0: Aktionen "Gerät umschalten"/"Geräteseite öffnen"; Tasten → Licht: Feld "Lichtschalter" (kurz = umschalten, lang = Lampen-Seite)
// 0.7.3: Vorschau Statusleiste wie Panel – ohne Werte Uhr rechts, Wert-Icons nach device_class (nicht immer Thermometer)
// 0.7.2: Kamera "Bild aktualisieren alle" ab 1 s (Panel-Image >= 1.6)
// 0.6.1: Felder "Nachkommastellen" + "Einheit" (Kachel, Statuswert, Schonerwert) – leer = Einheit aus HA; Vorschau wie Panel (Statuswerte mit Einheit, Name in 1×1, Kamerabild); Kamera frei ab 2×2, Standard nach Seitenverhältnis
// 0.6.0: Design v1.3 – Groessen nur wie gezeichnet (8.7), short_name (8.2), Statuswerte (8.6), Hinweistexte (8.10), Kamera (8.5)
// 0.5.0: Felder preset_temps (Klima) und descriptions (Auswahl), Design v1.2
// 0.4.0: Akzentfarbe "tint" je Kachel (Token aus tokens.json v2), Vorschau zeigt sie
// 0.3.1: Raster immer sichtbar, Vorschau nach Design System (Kachelaufbau je Groesse, Typografie, Icons)
// Reines JavaScript ohne Build-Schritt. Nutzt HA-eigene Elemente (ha-form, Entity-/Icon-Auswahl,
// ha-icon) fuer natives Aussehen; fehlen sie, greift ein einfacher Rueckfall.
// Spricht ueber hass.callWS mit der Integration: tsw_panel/list, get_config, save_config.

const TYPES = [
  ["light", "Licht", "mdi:lightbulb"], ["switch", "Schalter", "mdi:toggle-switch"],
  ["cover", "Rollo", "mdi:window-shutter"], ["climate", "Klima", "mdi:thermostat"],
  ["sensor", "Sensor", "mdi:eye"], ["binary_sensor", "Kontakt / Melder", "mdi:door-open"],
  ["button", "Szene / Skript", "mdi:palette"], ["media", "Medien", "mdi:speaker"],
  ["weather", "Wetter", "mdi:weather-partly-cloudy"], ["calendar", "Kalender", "mdi:calendar"],
  ["lock", "Schloss", "mdi:lock"], ["alarm", "Alarmanlage", "mdi:shield-home"],
  ["alerts", "Hinweise", "mdi:bell-alert"], ["select", "Auswahl", "mdi:format-list-bulleted"],
  ["slider", "Schieber", "mdi:tune-variant"], ["timer", "Timer", "mdi:timer-outline"],
  ["group", "Gruppe", "mdi:lightbulb-group"], ["page_link", "Seitenlink", "mdi:arrow-right-circle-outline"],
  ["heading", "Überschrift", "mdi:format-header-1"], ["status", "Statusleiste", "mdi:clock-outline"],
  ["camera", "Kamera", "mdi:cctv"],
];
const TYPE = Object.fromEntries(TYPES.map(([k, n, i]) => [k, { name: n, icon: i }]));
const DOMAINS = {
  light: ["light"], switch: ["switch", "input_boolean", "fan", "light"], cover: ["cover"],
  climate: ["climate"], sensor: ["sensor"], binary_sensor: ["binary_sensor"],
  button: ["scene", "script", "button", "input_button"], weather: ["weather"], calendar: ["calendar"],
  alarm: ["alarm_control_panel"], media: ["media_player"], lock: ["lock"],
  select: ["input_select", "select"], slider: ["input_number", "number"], timer: ["timer"],
  group: ["group", "light", "switch"], camera: ["camera"],
};
// Erlaubte Groessen je Typ = nur gezeichnete (UEBERGABE v1.3 8.7, gleich const.py ALLOWED_SIZES); "full" = Rasterbreite
const SIZES = {
  status: [[1, 1], [2, 1], [4, 1], [2, 2], [4, 2], ["full", 1]], heading: [[2, 1], [4, 1], ["full", 1]],
  switch: [[1, 1], [2, 1], [2, 2]], light: [[1, 1], [2, 1], [2, 2]], cover: [[1, 1], [2, 1], [2, 2]],
  climate: [[1, 1], [2, 1], [2, 2]], sensor: [[1, 1], [2, 1], [2, 2]], binary_sensor: [[1, 1], [2, 1], [2, 2]],
  button: [[1, 1], [2, 1], [2, 2]], page_link: [[1, 1], [2, 1], [2, 2]],
  weather: [[2, 1], [2, 2], [4, 2]], calendar: [[2, 1], [2, 2], [4, 2]], alarm: [[1, 1], [2, 1], [2, 2]],
  media: [[2, 1], [2, 2], [4, 1]], alerts: [[2, 1], [2, 2]], lock: [[1, 1], [2, 1]], select: [[2, 1]],
  slider: [[4, 1]], timer: [[1, 1], [2, 1]], group: [[2, 1], [2, 2]], camera: "frei",
};
// Kamera (Nutzer 2026-12-01): jede Groesse ab 2x2, ganzes Bild eingepasst
const sizesOf = (type, cols, rows = 16) => (SIZES[type] === "frei"
  ? Array.from({ length: (cols - 1) * (rows - 1) }, (_, i) => [2 + (i % (cols - 1)), 2 + Math.floor(i / (cols - 1))])
  : (SIZES[type] || [[1, 1]])).map(([w, h]) => [w === "full" ? cols : w, h])
  .filter(([w], i, a) => w <= cols && a.findIndex(([x, y]) => x === w && y === a[i][1]) === i);
// naechstkleinere erlaubte Groesse (wie layout.fit_size), sonst kleinste
const fitSize = (type, w, h, cols) => {
  const al = sizesOf(type, cols), inside = al.filter(([a, b]) => a <= w && b <= h);
  const by = (f) => (a, b) => f(a) - f(b) || a[0] - b[0];
  return inside.length ? inside.sort(by((s) => s[0] * s[1])).pop() : al.sort(by((s) => s[0] * s[1]))[0];
};
const NO_ENTITY = ["status", "heading", "page_link", "alerts"];
// Hinweis-Eintraege: String oder {entity, text} (UEBERGABE 8.10 Nr. 6)
const alertId = (e) => (typeof e === "string" ? e : e?.entity);
const ACTIONS = [
  ["", "Standard"], ["none", "Nichts"], ["screen_toggle", "Bildschirm an/aus"], ["screen_off", "Bildschirm aus"],
  ["home", "Startseite"], ["page", "Seite öffnen"], ["page_prev", "Vorherige Seite"],
  ["page_next", "Nächste Seite"], ["info", "Infoseite"], ["service", "Aktion ausführen"],
  ["reload", "Panel neu laden"], ["toggle", "Gerät umschalten"], ["detail", "Geräteseite öffnen"],
];
const KEYS = [["power", "Power", "mdi:power"], ["home", "Home", "mdi:home"], ["light", "Licht", "mdi:lightbulb-outline"],
  ["up", "Pfeil hoch", "mdi:arrow-up"], ["down", "Pfeil runter", "mdi:arrow-down"]];
const KEY_DEFAULTS = {
  power: { tap: { action: "screen_toggle" }, hold: { action: "none" } },
  home: { tap: { action: "home" }, hold: { action: "info" } },
  light: { tap: { action: "none" }, hold: { action: "none" } },
  up: { tap: { action: "page_prev" }, hold: { action: "none" } },
  down: { tap: { action: "page_next" }, hold: { action: "none" } },
};
const THEME = {
  dark: { bg: "#0D1014", tile: "#1A1F26", text: "#ECEEF1", sub: "#9AA4B1", on: "#F5B83D", onText: "#1C1405", accent: "#5AA9F0", dis: "#13171C", track: "#2E3640", temp: "#F59E5B",
    tileHi: "#28303A", onTrack: "#C99630", alarm: "#D93D42", rose: "#F472B6", violet: "#A78BFA", hum: "#4FC3E8", sun: "#F5C451", ok: "#4CC38A", teal: "#2DD4BF", scrim: "rgba(13,16,20,0.72)" },
  light: { bg: "#E3E7EC", tile: "#FFFFFF", text: "#15181D", sub: "#56606C", on: "#F2AE1C", onText: "#1C1405", accent: "#1F6FBF", dis: "#EEF0F3", track: "#D5DAE0", temp: "#C2410C",
    tileHi: "#E9EDF1", onTrack: "#C98E10", alarm: "#C8323A", rose: "#BE185D", violet: "#6D28D9", hum: "#0E7490", sun: "#B7791F", ok: "#18794E", teal: "#0F766E", scrim: "rgba(255,255,255,0.78)" },
};
const LABELS = {
  type: "Kacheltyp", entity: "Entity", entities: "Entities (nur aktive werden gezeigt)", page: "Zielseite",
  title_mode: "Titel", title_text: "Eigener Titel", label: "Beschriftung (leer = Name aus HA)",
  icon: "Icon (leer = Icon aus HA)", tint: "Akzentfarbe Icon",
  action: "Aktion", service: "Dienst, z. B. light.toggle", entity_id: "Ziel-Entity", data: "Daten (optional)",
  ptitle: "Seitenname", start: "Startseite (Home-Taste)",
  name: "Name des Panels", theme: "Farbschema", brightness: "Helligkeit", dim_brightness: "Helligkeit gedimmt",
  dim_after_s: "Dimmen nach (s, 0 = nie)", off_after_s: "Ausschalten nach (s, 0 = nie)",
  show_date: "Datum anzeigen", slot1: "Wert 1", slot1_icon: "Icon Wert 1",
  slot1_suffix: "Zusatz Wert 1 (z. B. außen)", slot2: "Wert 2", slot2_icon: "Icon Wert 2",
  slot2_suffix: "Zusatz Wert 2", alerts: "Meldungen (erscheinen nur, wenn aktiv)",
  switch_entity: "Gerät", entity: "Gerät",
  short_name: "Kurzname für kleine Kacheln (leer = Beschriftung)", refresh: "Bild aktualisieren alle (s)",
  unit: "Einheit (leer = aus HA, z. B. W)", decimals: "Nachkommastellen (leer = automatisch)",
  slot1_dec: "Nachkommastellen Wert 1", slot2_dec: "Nachkommastellen Wert 2", slot1_unit: "Einheit Wert 1 (leer = aus HA)", slot2_unit: "Einheit Wert 2 (leer = aus HA)",
};

// Akzentfarben (tokens.json v2): [Token, Bezeichnung, dunkel, hell]
const TINTS = [["temp", "Temperatur (orange)", "#F59E5B", "#C2410C"], ["hum", "Feuchte (blau)", "#4FC3E8", "#0E7490"],
  ["sun", "Sonne (gelb)", "#F5C451", "#B7791F"], ["ok", "OK (grün)", "#4CC38A", "#18794E"], ["violet", "Violett", "#A78BFA", "#6D28D9"],
  ["rose", "Rosa", "#F472B6", "#BE185D"], ["teal", "Türkis", "#2DD4BF", "#0F766E"], ["red", "Rot", "#F87171", "#B91C1C"],
  ["accent", "Akzent (blau)", "#5AA9F0", "#1F6FBF"]];

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const clone = (o) => JSON.parse(JSON.stringify(o));
const slug = (s) => (s || "seite").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
  .replace(/ß/g, "ss").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 24) || "seite";
const sel = (options) => ({ select: { mode: "dropdown", options: options.map(([value, label]) => ({ value, label })) } });

let haLoaded = null;
// HA laedt ha-form / Entity-Auswahl erst bei Bedarf: ueber die Karten-Editoren nachladen.
function loadHaElements() {
  if (haLoaded) return haLoaded;
  haLoaded = (async () => {
    if (customElements.get("ha-form") && customElements.get("ha-selector")) return true;
    try {
      if (!window.loadCardHelpers) return false;
      const helpers = await window.loadCardHelpers();
      for (const type of ["tile", "entities", "button"]) {
        const card = await helpers?.createCardElement({ type, entity: "sun.sun", entities: [] });
        await card?.constructor?.getConfigElement?.();
      }
      await Promise.race([customElements.whenDefined("ha-form"), new Promise((r) => setTimeout(r, 3000))]);
    } catch (e) { /* Rueckfall-Formular */ }
    return !!customElements.get("ha-form");
  })();
  return haLoaded;
}

class TswPanelEditor extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._panels = []; this._pid = null; this._cfg = null; this._saved = null;
    this._page = 0; this._sel = null; this._tab = "tile"; this._native = false;
  }

  set hass(h) {
    const first = !this._hass;
    this._hass = h;
    if (this._menu) this._menu.hass = h;
    this.shadowRoot.querySelectorAll("ha-form").forEach((f) => (f.hass = h));
    if (first) this._init();
    else if (this._cfg && !this._drag) this._renderPreview();
  }
  set narrow(n) { this._narrow = n; if (this._menu) this._menu.narrow = n; this.toggleAttribute("narrow", !!n); }
  set panel(p) { this._panelInfo = p; }

  async _init() {
    this._native = await loadHaElements();
    this._buildShell();
    await this._loadList();
  }

  // ---------- Daten ----------
  async _loadList() {
    try {
      this._panels = await this._hass.callWS({ type: "tsw_panel/list" });
    } catch (e) {
      this._panels = [];
      this._showToast("Integration nicht erreichbar: " + (e.message || e.code || e), true);
    }
    if (!this._pid && this._panels.length) this._pid = this._panels[0].panel_id;
    if (this._pid) await this._loadCfg();
    this._renderAll();
  }

  async _loadCfg() {
    const cfg = await this._hass.callWS({ type: "tsw_panel/get_config", panel_id: this._pid });
    const hints = cfg._hints || [];
    delete cfg._hints;
    this._cfg = clone(cfg);
    this._saved = JSON.stringify(cfg);
    if (hints.length)       // Design v1.3 8.7: alte Konfig – nicht gezeichnete Groessen wurden angeglichen
      this._showToast(`Größe angepasst (nur gezeichnete Größen erlaubt): ${hints.join(" · ")} – bitte prüfen und speichern.`, true);
    this._page = Math.max(0, this._cfg.pages.findIndex((p) => p.id === this._cfg.start_page));
    this._sel = null;
  }

  get _dirty() { return !!this._cfg && JSON.stringify(this._cfg) !== this._saved; }
  get _grid() { return this._cfg?.grid || { cols: 8, rows: 6 }; }
  get _pg() { return this._cfg?.pages[this._page]; }
  get _tile() { return this._pg?.tiles.find((t) => t.id === this._sel); }
  _w(t) { return t.w === "full" ? this._grid.cols : t.w; }

  _changed(form = false) {
    this._renderPreview();
    this._renderBar();
    if (form) this._renderSide();
  }

  async _save() {
    const err = this._validate();
    if (err.length) { this._showToast("Nicht gespeichert: " + err.slice(0, 3).join(" · "), true); return; }
    try {
      const r = await this._hass.callWS({ type: "tsw_panel/save_config", panel_id: this._pid, config: this._cfg });
      this._cfg.rev = r.rev;
      this._saved = JSON.stringify(this._cfg);
      this._showToast(r.delivered === 0
        ? "Gespeichert – Panel ist gerade nicht verbunden und übernimmt das Layout beim nächsten Verbinden."
        : "Gespeichert und an das Panel gesendet.", r.delivered === 0);
      this._loadListQuiet();
    } catch (e) {
      this._showToast("Nicht gespeichert: " + (e.message || e), true);
    }
    this._renderBar();
  }

  async _loadListQuiet() {
    try { this._panels = await this._hass.callWS({ type: "tsw_panel/list" }); this._renderBar(); } catch (e) { /* egal */ }
  }

  _validate() {
    const err = [];
    const { cols, rows } = this._grid;
    const ids = new Set(this._cfg.pages.map((p) => p.id));
    for (const p of this._cfg.pages) for (const t of p.tiles) {
      const w = this._w(t), where = `„${p.title}“: ${TYPE[t.type]?.name || t.type}`;
      if (t.x < 0 || t.y < 0 || t.x + w > cols || t.y + t.h > rows) err.push(`${where} liegt außerhalb`);
      if (!NO_ENTITY.includes(t.type) && !t.entity) err.push(`${where} ohne Entity`);
      if (t.type === "page_link" && !ids.has(t.page)) err.push(`${where} ohne Zielseite`);
      if (p.tiles.some((o) => o.id !== t.id && t.x < o.x + this._w(o) && o.x < t.x + w && t.y < o.y + o.h && o.y < t.y + t.h))
        err.push(`${where} überlappt`);
    }
    return [...new Set(err)];
  }

  _free(x, y, w, h, ignore) {
    const { cols, rows } = this._grid;
    if (x < 0 || y < 0 || x + w > cols || y + h > rows) return false;
    return !this._pg.tiles.some((o) => o.id !== ignore &&
      x < o.x + this._w(o) && o.x < x + w && y < o.y + o.h && o.y < y + h);
  }

  _newId() {
    let n = 1;
    const all = new Set(this._cfg.pages.flatMap((p) => p.tiles.map((t) => t.id)));
    while (all.has("t" + n)) n++;
    return "t" + n;
  }

  // ---------- Grundgeruest (einmal) ----------
  _buildShell() {
    const r = this.shadowRoot;
    r.innerHTML = `<style>${CSS}</style>
      <div class="toolbar">
        <span id="menuslot"></span>
        <div class="title">Wandpanels</div>
        <div id="panelpick"></div>
        <span class="grow"></span>
        <div id="barbtns"></div>
      </div>
      <div class="content" id="content"></div>
      <div id="dialog"></div>
      <div id="toast" class="toast" hidden></div>`;
    if (customElements.get("ha-menu-button")) {
      this._menu = document.createElement("ha-menu-button");
      this._menu.hass = this._hass; this._menu.narrow = this._narrow;
      r.getElementById("menuslot").appendChild(this._menu);
    }
    this.tabIndex = 0;
    this.addEventListener("keydown", (e) => {
      const typing = e.composedPath().some((n) => ["INPUT", "TEXTAREA", "SELECT"].includes(n.tagName) || n.tagName?.startsWith?.("HA-"));
      if ((e.key === "Delete" || e.key === "Backspace") && this._sel && !typing) this._deleteTile();
    });
  }

  _renderAll() {
    this._renderBar();
    const c = this.shadowRoot.getElementById("content");
    if (!this._cfg) {
      c.innerHTML = `<div class="card empty"><ha-icon icon="mdi:tablet-dashboard"></ha-icon>
        <h2>Noch kein Panel angemeldet</h2>
        <p>Sobald ein Panel mit HA-Adresse und Token startet, erscheint es hier automatisch.</p></div>`;
      return;
    }
    c.innerHTML = `
      <div class="col main">
        <div class="card">
          <div class="tabs" id="pagetabs"></div>
          <div class="preview" id="preview"></div>
          <div class="hint"><ha-icon icon="mdi:gesture-tap"></ha-icon> Freies Feld antippen: Kachel hinzufügen · Kachel ziehen: verschieben · Punkt unten rechts ziehen: Größe</div>
        </div>
      </div>
      <div class="col side">
        <div class="card">
          <div class="tabs" id="sidetabs"></div>
          <div id="side"></div>
        </div>
      </div>`;
    const pv = this.shadowRoot.getElementById("preview");
    pv.addEventListener("pointerdown", (e) => this._down(e));
    pv.addEventListener("pointermove", (e) => this._move(e));
    pv.addEventListener("pointerup", (e) => this._up(e));
    pv.addEventListener("pointercancel", () => { this._drag = null; this._renderPreview(); });
    this._ro?.disconnect();
    this._ro = new ResizeObserver(() => pv.style.setProperty("--s", (pv.getBoundingClientRect().width || 800) / 800));
    this._ro.observe(pv);
    this._renderTabs();
    this._renderPreview();
    this._renderSide();
  }

  _renderBar() {
    const r = this.shadowRoot;
    const pick = r.getElementById("panelpick"), btns = r.getElementById("barbtns");
    if (!pick) return;
    const cur = this._panels.find((p) => p.panel_id === this._pid);
    pick.innerHTML = this._panels.length ? `<button class="pickbtn" id="pickbtn">
        <span class="dot ${cur?.online ? "on" : ""}"></span>${esc(cur?.name || this._pid || "")}
        <ha-icon icon="mdi:menu-down"></ha-icon></button>` : "";
    btns.innerHTML = this._cfg ? `
      ${this._dirty ? `<span class="unsaved">Nicht gespeichert</span>` : ""}
      <button class="tbtn" id="undo" ${this._dirty ? "" : "disabled"} title="Änderungen verwerfen"><ha-icon icon="mdi:undo"></ha-icon></button>
      <button class="tbtn save" id="save" ${this._dirty ? "" : "disabled"}><ha-icon icon="mdi:content-save"></ha-icon><span>Speichern</span></button>` : "";
    r.getElementById("pickbtn")?.addEventListener("click", () => this._panelDialog());
    r.getElementById("save")?.addEventListener("click", () => this._save());
    r.getElementById("undo")?.addEventListener("click", () => {
      this._cfg = JSON.parse(this._saved); this._sel = null;
      this._page = Math.min(this._page, this._cfg.pages.length - 1); this._renderAll();
    });
  }

  _renderTabs() {
    const r = this.shadowRoot;
    const pt = r.getElementById("pagetabs");
    if (!pt) return;
    pt.innerHTML = this._cfg.pages.map((p, i) => `<button class="tab ${i === this._page ? "act" : ""}" data-page="${i}">
        ${p.id === this._cfg.start_page ? `<ha-icon icon="mdi:home"></ha-icon>` : ""}${esc(p.title)}</button>`).join("") +
      `<button class="tab add" id="addpage" title="Seite hinzufügen"><ha-icon icon="mdi:plus"></ha-icon></button>`;
    pt.querySelectorAll("[data-page]").forEach((b) => b.addEventListener("click", () => {
      this._page = +b.dataset.page; this._sel = null;
      if (this._tab === "tile") this._tab = "page";
      this._renderTabs(); this._renderPreview(); this._renderSide();
    }));
    r.getElementById("addpage").addEventListener("click", () => this._addPage());
    const st = r.getElementById("sidetabs");
    st.innerHTML = [["tile", "Kachel"], ["page", "Seite"], ["keys", "Tasten"], ["display", "Panel"]].map(([k, n]) =>
      `<button class="tab ${this._tab === k ? "act" : ""}" data-tab="${k}">${n}</button>`).join("");
    st.querySelectorAll("[data-tab]").forEach((b) => b.addEventListener("click", () => {
      this._tab = b.dataset.tab; this._renderTabs(); this._renderSide();
    }));
  }

  // ---------- Vorschau ----------
  _stateText(st) {
    if (!st) return "";
    try { if (this._hass.formatEntityState) return this._hass.formatEntityState(st); } catch (e) { /* alt */ }
    return st.state + (st.attributes?.unit_of_measurement ? " " + st.attributes.unit_of_measurement : "");
  }

  _renderPreview() {
    const el = this.shadowRoot.getElementById("preview");
    if (!el || !this._pg) return;
    const th = THEME[this._cfg.theme === "light" ? "light" : "dark"];
    const { cols, rows } = this._grid;
    // Masse wie auf dem Geraet (800x480 dp), skaliert auf die Breite der Vorschau
    el.style.setProperty("--s", (el.getBoundingClientRect().width || 800) / 800);
    for (const [k, v] of Object.entries(th)) el.style.setProperty("--p-" + k, v);
    const pct = (v, n) => (v / n) * 100;
    let html = "";
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++)
      html += `<div class="cell ${this._free(x, y, 1, 1) ? "free" : ""}" style="left:${pct(x, cols)}%;top:${pct(y, rows)}%;width:${pct(1, cols)}%;height:${pct(1, rows)}%"><div class="cin"><ha-icon icon="mdi:plus"></ha-icon></div></div>`;
    for (const t of this._pg.tiles) html += this._tileHtml(t, th, cols, rows);
    el.innerHTML = html + `<div class="ghost" id="ghost" hidden></div>`;
  }

  _tileHtml(t, th, cols, rows) {
    const pct = (v, n) => (v / n) * 100;
    const w = this._w(t), h = t.h, st = this._hass?.states?.[t.entity];
    const dom = (t.entity || "").split(".")[0];
    const onStates = ["on", "open", "playing", "unlocked", "active", "heat", "triggered"];
    const fills = ["light", "switch", "binary_sensor", "media", "lock", "timer", "group"];
    const unavail = st && st.state === "unavailable";
    const on = (st && !unavail && onStates.includes(st.state) && fills.includes(t.type) && (t.type !== "media" || (w === 2 && h === 1)))
      || (t.type === "alerts" && h === 1 && this._alerts(t).length > 0);
    const alarm = t.type === "alarm" && st && !["disarmed", "unavailable"].includes(st.state);
    const missing = !NO_ENTITY.includes(t.type) && !t.entity;
    const cls = ["tile"];
    if (t.id === this._sel) cls.push("sel");
    if (on) cls.push("on"); else if (unavail) cls.push("dis"); else if (alarm) cls.push("alarm");
    if (t.type === "page_link") cls.push("link");
    if (t.type === "heading") cls.push("bare");
    const icon = t.icon || st?.attributes?.icon || this._defIcon(t.entity || (t.entities || []).map((x) => (typeof x === "string" ? x : x?.entity))[0], st, t.type);
    const tint = TINTS.find(([kk]) => kk === t.tint);
    const dcA = st?.attributes?.device_class;
    const acc = tint ? tint[this._cfg.theme === "light" ? 3 : 2] : ({ sensor: dcA === "temperature" ? "var(--p-temp)" : dcA === "humidity" ? "var(--p-hum)" : "",
      climate: "var(--p-temp)", media: "var(--p-teal)", weather: "var(--p-sun)", alarm: "var(--p-ok)", calendar: (this._extra("ev", t) || [])[0]?.color || "var(--p-rose)" }[t.type] || "");
    const name = t.type === "page_link" ? (t.label || this._cfg.pages.find((p) => p.id === t.page)?.title || "Seite wählen")
      : missing ? TYPE[t.type]?.name : (t.label || t.name || st?.attributes?.friendly_name || t.entity || "");
    const val = missing ? "Entity wählen" : t.entity && !st ? "nicht gefunden" : this._fmt(t, st, w, h);
    const word = this._word(t, st, w, h);
    const ctx = { icon, acc, name, sn: t.short_name || name, val, word, unavail, on, sub: "var(--sub)",
      btnBg: alarm ? "var(--p-tile)" : on ? "var(--p-onTrack)" : "var(--p-tileHi)", txt: this._txt(t, st), alerts: this._alerts(t),
      members: this._members(st), fc: this._extra("fc", t), ev: this._extra("ev", t) };
    let body;
    if (t.type === "status" && w >= this._grid.cols && h === 1) {     // volle Breite: Flex wie bisher (Pixeltest-nah)
      const title = t.title === null ? "" : typeof t.title === "string" && t.title !== "page" ? t.title : this._pg.title;
      const n = this._cfg.pages.length;
      const dots = n > 1 ? `<div class="dots">${this._cfg.pages.map((p, i) => `<span class="${i === this._page ? "act" : ""}"></span>`).join("")}</div>` : "";
      const slots = (t.slots || []).map((sl) => {
        const sst = this._hass?.states?.[sl.entity];
        const v = sst ? (sst.state === "unavailable" ? "–" : this._fmt({ type: "sensor", unit: sl.unit, decimals: sl.decimals }, sst)) : "–";
        const dc = sst?.attributes?.device_class;
        const si = sl.icon || sst?.attributes?.icon || this._defIcon(sl.entity, sst, "sensor");
        return `<span class="sv"><ha-icon class="ic" icon="${esc(si)}" style="--px:22;color:${dc === "humidity" ? "var(--p-hum)" : "var(--p-temp)"}"></ha-icon><b>${esc(v)}</b>${sl.suffix ? `<span class="sub">${esc(sl.suffix)}</span>` : ""}</span>`;
      }).join("");
      body = `<div class="status wide"><div class="scol"><div class="f-title">${esc(title)}</div>${dots}</div><div class="srow"><span class="f-value">12:34</span>${t.show_date !== false ? `<span class="f-body">Mo, 30. Nov</span>` : ""}</div>${slots ? `<div class="svals">${slots}</div>` : ""}</div>`;
    } else body = `<div class="abs">${this._body(t, st, w, h, ctx)}</div>`;
    return `<div class="${cls.join(" ")}" data-id="${esc(t.id)}" style="left:${pct(t.x, cols)}%;top:${pct(t.y, rows)}%;width:${pct(w, cols)}%;height:${pct(h, rows)}%">
      <div class="tin">${body}</div>${t.id === this._sel ? `<div class="rs" data-resize="${esc(t.id)}"></div>` : ""}</div>`;
  }

  // ---------- Kachel-Inhalt wie am Panel (0.8.1) ----------
  // Absolut in Panel-Massen (dp, 800x480, Kachel = Zelle - 8), Werte aus den Panel-Screenshots
  // (10_Skripte/editor_vergleich.py) und ui_katalog*.inc. Farben = Tokens (THEME).
  _body(t, st, w, h, k) {
    const { cols, rows } = this._grid;
    const pw = w * 800 / cols - 8, ph = h * 480 / rows - 8;
    const P = (n) => `calc(var(--s)*${Math.round(n * 10) / 10}px)`;
    const LH = (s) => Math.round(s * 1.21);
    const col = (c) => (c ? `color:${c};` : "");
    // Text: x/y = linke obere Ecke der Zeile; o.r = rechtsbuendig (x = Abstand rechts); o.w = max. Breite; o.c = zentriert in Breite o.w
    const T = (x, y, size, wt, color, text, o = {}) => `<div class="ab el" style="${o.r !== undefined ? `right:${P(o.r)};` : `left:${P(x)};`}top:${P(y)};font-size:${P(size)};line-height:${P(LH(size))};font-weight:${wt};${col(color)}${o.w ? `max-width:${P(o.w)};` : ""}${o.c ? `width:${P(o.w)};text-align:center;` : ""}${o.tab ? "font-variant-numeric:tabular-nums;" : ""}">${esc(text)}</div>`;
    const I = (x, y, size, color, name, o = {}) => `<ha-icon class="ab ic" icon="${esc(name)}" style="${o.r !== undefined ? `right:${P(o.r)};` : `left:${P(x)};`}top:${P(y)};--px:${size};${col(color)}"></ha-icon>`;
    const R = (x, y, ww, hh, bg, rad, inner = "", o = "") => `<div class="ab" style="left:${P(x)};top:${P(y)};width:${P(ww)};height:${P(hh)};background:${bg};border-radius:${P(rad)};${o}">${inner}</div>`;
    const btnRow = (n, y, hh, cells) => {
      const bw = (pw - 24 - (n - 1) * 8) / n;
      return cells.map((c, i) => R(12 + i * (bw + 8), y, bw, hh, k.btnBg, 8, `<div class="ctr">${c}</div>`)).join("");
    };
    const bi = (name, sz = 24) => `<ha-icon icon="${name}" style="--mdc-icon-size:${P(sz)}"></ha-icon>`;
    const { icon, acc, name, sn, val, word, unavail, on, sub, txt } = k;
    const big = w >= 2 && h >= 2, row = h === 1 && w >= 2, small = w === 1 && h === 1;
    const icC = on || unavail ? "" : acc;
    const nv = "n. v.";

    // ---- Statuskachel (ausser volle Breite) ----
    if (t.type === "status") {
      const title = t.title === null ? "" : typeof t.title === "string" && t.title !== "page" ? t.title : this._pg.title;
      const n = this._cfg.pages.length, dw = n > 1 ? n * 6 + (n - 1) * 6 + 12 : 0;
      const dots = (x, y) => n > 1 ? `<div class="ab dots" style="left:${P(x)};top:${P(y)}">${this._cfg.pages.map((p, i) => `<span class="${i === this._page ? "act" : ""}"></span>`).join("")}</div>` : "";
      const showD = t.show_date !== false;
      if (small) return T(12, 10, 20, 600, "", "12:34", { tab: 1 }) + (showD ? T(12, 36, 13, 400, sub, "Mo 30.11.") : "");
      if (w === 2 && h === 1) return T(0, (ph - LH(28) - (dw ? 12 : 0)) / 2, 28, 600, "", "12:34", { c: 1, w: pw, tab: 1 }) + dots((pw - dw + 12) / 2, (ph + LH(28) - 12) / 2 + 6);
      if (h === 1) return T(16, (ph - LH(28)) / 2, 28, 600, "", "12:34", { tab: 1 }) + (showD ? T(16 + 78 + 12, (ph - LH(28)) / 2 + 9, 16, 400, sub, "Mo, 30. Nov") : "") + dots(pw - 16 - dw + 12, (ph - 6) / 2);
      const slots = w === 4 ? (t.slots || []).slice(0, 2).map((sl, i, a) => {
        const sst = this._hass?.states?.[sl.entity];
        const v = sst ? (sst.state === "unavailable" ? "–" : this._fmt({ type: "sensor", unit: sl.unit, decimals: sl.decimals }, sst)) : "–";
        const dc = sst?.attributes?.device_class;
        const si = sl.icon || sst?.attributes?.icon || this._defIcon(sl.entity, sst, "sensor");
        const y = ph - 12 - (a.length - i) * 24 - (a.length - 1 - i) * 6;
        return `<div class="ab sv" style="right:${P(16)};top:${P(y)}"><ha-icon class="ic" icon="${esc(si)}" style="--px:22;color:${dc === "humidity" ? "var(--p-hum)" : "var(--p-temp)"}"></ha-icon><b>${esc(v)}</b>${sl.suffix ? `<span class="sub">${esc(sl.suffix)}</span>` : ""}</div>`;
      }).join("") : "";
      return T(16, 12, 20, 600, "", title) + dots(16, 12 + LH(20) + 6) +
        (w === 4 && showD ? T(0, 12, 16, 400, sub, "Mo, 30. Nov", { r: 16 }) : "") +
        T(16, ph - 12 - 48 - (w === 2 && showD ? 6 + LH(16) : 0), 48, 600, "", "12:34", { tab: 1 }) +
        (w === 2 && showD ? T(16, ph - 12 - LH(16), 16, 400, sub, "Mo, 30. Nov") : "") + slots;
    }
    if (t.type === "heading") {
      const s = w >= 4 ? 28 : 20;
      return T(4, ph - 10 - LH(s), s, 600, "", t.label || "Überschrift", { w: pw - 8 }) + R(4, ph - 2, pw - 8, 1, "var(--p-track)", 0);
    }
    if (t.type === "camera") {
      const pic = st?.attributes?.entity_picture;
      return (pic && !unavail ? `<img class="ab cimg" src="${esc(pic)}" alt="">` : I((pw - 28) / 2, (ph - 32 - 28) / 2, 28, "", "mdi:camera-off-outline")) +
        `<div class="ab band" style="left:0;right:0;bottom:0;height:${P(32)};${unavail ? "" : "background:var(--p-scrim);"}"></div>` +
        T(10, ph - 32 + (32 - LH(16)) / 2, 16, 600, "", name, { w: pw - 60 }) +
        (unavail ? T(0, ph - 32 + (32 - LH(13)) / 2, 13, 400, sub, nv, { r: 10 }) : R(pw - 18, ph - 20, 8, 8, "var(--p-ok)", 4));
    }

    // ---- 1x1 ----
    if (small) {
      const named = ["sensor", "climate", "binary_sensor", "cover", "timer", "alarm", "lock"].includes(t.type) || unavail;
      if (!named) return I(12, 10, 22, icC, icon) + (t.type === "page_link" ? I(0, 11, 20, "var(--p-accent)", "mdi:chevron-right", { r: 12 }) : "") +
        T(12, ph - 10 - LH(16), 16, 600, "", sn, { w: pw - 24 });
      const num = ["sensor", "climate", "timer", "cover"].includes(t.type) && !unavail;
      const s = num ? 20 : 16;
      return I(12, 10, 18, icC, icon) + T(34, 10 + (18 - LH(13)) / 2, 13, 500, sub, sn, { w: pw - 46 }) +
        T(12, ph - 10 - LH(s), s, unavail ? 400 : t.type === "binary_sensor" ? 500 : 600, unavail ? sub : "", unavail ? nv : num ? val : word, { w: pw - 24, tab: t.type === "timer" });
    }

    // ---- Zeile (Hoehe 1, Breite >= 2) ----
    if (row) {
      if (t.type === "button") {
        const s = w >= 4 ? 20 : 20;
        return I(12, (ph - 28) / 2, 28, icC, icon) + T(52, (ph - LH(s)) / 2, s, 600, "", name, { w: pw - 64 });
      }
      if (t.type === "page_link") return I(12, (ph - 24) / 2, 24, "var(--p-accent)", icon) + T(48, (ph - LH(16)) / 2, 16, 600, "", name, { w: pw - 92 }) + I(0, (ph - 20) / 2, 20, "var(--p-accent)", "mdi:chevron-right", { r: 12 });
      if (t.type === "media" && w >= 4) {
        const bx = pw - 12 - 3 * 52 - 16;
        return I(10, (ph - 26) / 2, 26, icC, icon) + T(46, ph / 2 - 20, 16, 600, "", txt.title, { w: bx - 56 }) + T(46, ph / 2 + 1, 16, 400, sub, txt.line, { w: bx - 56 }) +
          ["mdi:minus", st?.state === "playing" ? "mdi:pause" : "mdi:play", "mdi:plus"].map((n, i) => R(bx + 8 + i * 60, 10, 52, 52, k.btnBg, 8, `<div class="ctr">${bi(n)}</div>`)).join("");
      }
      if (t.type === "slider") {
        const st0 = parseFloat(st?.state), mn = +(st?.attributes?.min ?? 0), mx = +(st?.attributes?.max ?? 100);
        const f = isNaN(st0) ? 0 : Math.max(0, Math.min(1, (st0 - mn) / (mx - mn || 1)));
        const bx = 168, bw = pw - bx - 70;
        return I(10, (ph - 26) / 2, 26, icC || "var(--p-teal)", icon) + T(46, ph / 2 - 20, 16, 600, "", name, { w: bx - 56 }) + T(46, ph / 2 + 1, 16, 400, sub, t.room || "", { w: bx - 56 }) +
          R(bx, (ph - 14) / 2, bw, 14, "var(--p-track)", 7, R(0, 0, bw * f, 14, "var(--p-teal)", 7)) + T(0, (ph - LH(16)) / 2, 16, 400, "", unavail ? nv : Math.round(isNaN(st0) ? 0 : st0) + " %", { r: 12 });
      }
      if (t.type === "select") return I(10, (ph - 26) / 2, 26, icC, icon) + T(46, ph / 2 - 20, 16, 400, sub, name, { w: pw - 90 }) + T(46, ph / 2 + 1, 16, 600, "", unavail ? nv : st?.state || "", { w: pw - 90 }) + I(0, (ph - 20) / 2, 20, sub, "mdi:chevron-down", { r: 12 });
      if (t.type === "alerts") {
        const act = k.alerts;
        if (!act.length) return I(10, (ph - 26) / 2, 26, "var(--p-ok)", "mdi:check-circle-outline") + T(46, (ph - LH(16)) / 2, 16, 600, "", "Alles in Ordnung", { w: pw - 56 });
        return I(10, (ph - 26) / 2, 26, "", "mdi:bell-outline") + T(46, ph / 2 - 20, 16, 600, "", act.length === 1 ? "1 Hinweis" : `${act.length} Hinweise`, { w: pw - 56 }) + T(46, ph / 2 + 1, 16, 400, sub, act[0], { w: pw - 56 });
      }
      const valFirst = ["sensor", "climate", "weather", "timer"].includes(t.type) && !unavail;
      const isz = ["switch"].includes(t.type) ? 24 : 26;
      const a = valFirst ? val : t.type === "calendar" ? txt.title : t.type === "media" ? txt.title : name;
      const b = valFirst ? (t.type === "weather" ? word : name) : t.type === "calendar" ? txt.line : t.type === "media" ? txt.line : unavail ? "Nicht verfügbar" : t.type === "cover" && st?.attributes?.current_position !== undefined ? val + " offen"
        : t.type === "light" && on ? val
        : t.type === "group" && k.members.n ? `${k.members.on} von ${k.members.n} an` : t.type === "alarm" ? word.replace("· A", "· a").replace("· Z", "· z").replace("· N", "· n") : word;
      const s1 = valFirst ? 20 : 16, y0 = (ph - (LH(s1) + 2 + LH(16))) / 2;
      return I(10, (ph - isz) / 2, isz, icC, icon) + T(46, y0, s1, 600, "", a, { w: pw - 56, tab: t.type === "timer" }) + T(46, y0 + LH(s1) + 2, 16, 400, sub, b, { w: pw - 56 });
    }

    // ---- gross (ab 2x2) ----
    const head = (right, rw = 600) => I(12, 12, 28, icC, icon) + (right ? T(0, 12 + (28 - LH(20)) / 2, 20, unavail ? 400 : rw, unavail ? sub : rw === 600 ? "" : sub, unavail ? nv : right, { r: 12 }) : "");
    const nameB = (y) => T(12, y === undefined ? ph - 12 - LH(20) : y, 20, 600, "", name, { w: pw - 24 });
    if (unavail) return head(nv) + nameB();
    switch (t.type) {
      case "light": {
        const pct = on ? Math.round((st?.attributes?.brightness ?? 255) / 2.55) : 0;
        return head(on ? pct + " %" : "Aus", on ? 600 : 400) + nameB(ph / 2 - LH(20) / 2 - 2) +
          R(12, ph - 12 - 14, pw - 24, 14, on ? "var(--p-onTrack)" : "var(--p-track)", 7, R(0, 0, (pw - 24) * pct / 100, 14, on ? "var(--p-onText)" : "var(--p-accent)", 7));
      }
      case "cover":
        return head(val, 400) + nameB(12 + 28 + 10) + btnRow(3, ph - 12 - 52, 52, [bi("mdi:chevron-up"), bi("mdi:stop", 20), bi("mdi:chevron-down")]);
      case "climate": {
        const a = st?.attributes || {};
        const act = a.hvac_action === "heating" ? ["mdi:fire", "Heizt", "var(--p-temp)"] : a.hvac_action === "cooling" ? ["mdi:snowflake", "Kühlt", "var(--p-hum)"] : null;
        const vy = 12 + LH(16) + 14;
        return T(12, 12, 16, 600, sub, name, { w: pw - 100 }) + (act ? `<div class="ab sv" style="right:${P(12)};top:${P(12)};color:${act[2]};gap:${P(4)}"><ha-icon icon="${act[0]}" style="--mdc-icon-size:${P(16)}"></ha-icon><span style="font-size:${P(16)}">${act[1]}</span></div>` : "") +
          I(12, vy + 4, 24, "var(--p-temp)", "mdi:thermometer") + T(42, vy - 2, 28, 600, "", this._num(a.current_temperature) + "°") +
          T(42 + 78, vy - 4, 16, 400, sub, "Soll") + T(42 + 78, vy + 14, 16, 400, sub, this._num(a.temperature) + "°") +
          btnRow(2, ph - 12 - 52, 52, [bi("mdi:minus"), bi("mdi:plus")]);
      }
      case "sensor":
        return I(12, 12, 28, icC, icon) + T(12, ph - 12 - LH(20) - 6 - 48, 48, 600, "", val, { w: pw - 24 }) + T(12, ph - 12 - LH(20), 20, 500, "", name, { w: pw - 24 });
      case "weather": {
        const fc = k.fc || [];
        const hi = fc[0] ? `↑ ${this._num(fc[0].temperature, 0)}° ↓ ${this._num(fc[0].templow, 0)}°${fc[0].precipitation_probability !== undefined ? ` · ${fc[0].precipitation_probability} %` : ""}` : "";
        if (w >= 4) {
          const n = 4, bw = 55, x0 = pw - 12 - n * bw - (n - 1) * 6;
          const days = fc.slice(1, 1 + n).map((d, i) => R(x0 + i * (bw + 6), 10, bw, ph - 20, "var(--p-tileHi)", 8,
            T(0, 8, 16, 400, sub, new Date(d.datetime).toLocaleDateString("de-DE", { weekday: "short" }).replace(".", ""), { c: 1, w: bw }) +
            `<ha-icon class="ab" icon="${this._wxIcon(d.condition)}" style="left:${P((bw - 24) / 2)};top:${P(34)};--mdc-icon-size:${P(24)};color:var(--p-sun)"></ha-icon>` +
            T(0, 66, 16, 600, "", this._num(d.temperature, 0) + "°", { c: 1, w: bw }) + T(0, 92, 13, 400, sub, this._num(d.templow, 0) + "°", { c: 1, w: bw }))).join("");
          return I(12, 12, 28, "var(--p-sun)", this._wxIcon(st?.state)) + T(12, 50, 48, 600, "", val) + T(12, ph - 12 - LH(16), 16, 400, sub, word) + days;
        }
        return I(12, 12, 28, "var(--p-sun)", this._wxIcon(st?.state)) + (t.room ? T(0, 12 + (28 - LH(16)) / 2, 16, 400, sub, t.room, { r: 12 }) : "") +
          T(12, 44, 48, 600, "", val) + T(12, 100, 16, 400, "", word) + (hi ? T(12, 100 + LH(16) + 2, 16, 400, sub, hi) : "");
      }
      case "calendar": {
        const ev = k.ev || [];
        const list = (x, y, wmax, items) => items.slice(0, 3).map((e, i) => `<div class="ab sv" style="left:${P(x)};top:${P(y + i * 28)};max-width:${P(wmax)};gap:${P(8)}"><span class="cdot" style="background:${e.color}"></span><b>${esc(e.time)}</b><span class="el">${esc(e.title)}</span></div>`).join("");
        if (w >= 4) {
          const half = pw / 2;
          return T(16, 12, 16, 400, sub, "Heute") + list(16, 40, half - 28, ev.filter((e) => e.day === 0)) + R(half, 12, 1, ph - 24, "var(--p-track)", 0) +
            T(half + 16, 12, 16, 400, sub, "Morgen") + list(half + 16, 40, half - 28, ev.filter((e) => e.day === 1));
        }
        return T(12, 12, 16, 400, sub, "Heute") + list(12, 40, pw - 24, ev.filter((e) => e.day === 0));
      }
      case "alarm": {
        const armed = st && st.state !== "disarmed";
        return head(word, 400) + nameB(12 + 28 + 12) + (armed
          ? btnRow(1, ph - 12 - 52, 52, [`<b style="font-size:${P(16)};color:var(--p-alarm)">Unscharf</b>`])
          : btnRow(2, ph - 12 - 52, 52, [`<b style="font-size:${P(13)}">Abwesend</b>`, `<b style="font-size:${P(13)}">Zuhause</b>`]));
      }
      case "media": {
        const a = st?.attributes || {};
        const f = a.media_duration ? Math.min(1, (a.media_position || 0) / a.media_duration) : 0;
        return T(12, 12, 16, 400, sub, txt.line, { w: pw - 24 }) + T(12, 12 + LH(16) + 2, 20, 600, "", txt.title, { w: pw - 24 }) +
          R(12, 12 + LH(16) + 2 + LH(20) + 12, pw - 24, 4, "var(--p-track)", 2, R(0, 0, (pw - 24) * f, 4, "var(--p-teal)", 2)) +
          btnRow(3, ph - 12 - 52, 52, [bi("mdi:skip-previous", 20), bi(st?.state === "playing" ? "mdi:pause" : "mdi:play", 20), bi("mdi:skip-next", 20)]);
      }
      case "alerts": {
        const act = k.alerts;
        if (!act.length) return I(12, 12, 28, "var(--p-ok)", "mdi:check-circle-outline") + nameB(undefined).replace(esc(name), "Alles in Ordnung");
        return I(12, 12, 20, "var(--p-sun)", "mdi:bell-outline") + T(40, 12, 16, 400, sub, act.length === 1 ? "1 Hinweis" : `${act.length} Hinweise`) +
          act.slice(0, 3).map((a, i) => R(12, 44 + i * 30 + 6, 8, 8, "var(--p-sun)", 4) + T(28, 44 + i * 30, 16, 400, "", a, { w: pw - 40 })).join("");
      }
      case "group": {
        const m = k.members;
        return head(m.n ? `${m.on} / ${m.n}` : word) + nameB(ph / 2 - LH(20) / 2) +
          (m.n ? Array.from({ length: m.n }, (_, i) => R(12 + i * ((pw - 24 - (m.n - 1) * 6) / m.n + 6), ph - 12 - 10, (pw - 24 - (m.n - 1) * 6) / m.n, 10, i < m.on ? "var(--p-onText)" : "var(--p-onTrack)", 5)).join("") : "");
      }
      case "page_link":
        return I(12, 12, 28, "var(--p-accent)", icon) + I(0, 14, 20, "var(--p-accent)", "mdi:chevron-right", { r: 12 }) + nameB();
      case "button":
        return I(12, 12, 28, icC, icon) + nameB();
      default:                 // switch, binary_sensor, lock, timer, select, slider (gross)
        return head(t.type === "timer" ? val : word, on ? 600 : 400) + nameB();
    }
  }

  _wxIcon(c) {
    return "mdi:" + ({ sunny: "weather-sunny", "clear-night": "weather-night", cloudy: "weather-cloudy", partlycloudy: "weather-partly-cloudy",
      rainy: "weather-rainy", pouring: "weather-pouring", snowy: "weather-snowy", "snowy-rainy": "weather-snowy-rainy", fog: "weather-fog",
      hail: "weather-hail", lightning: "weather-lightning", "lightning-rainy": "weather-lightning-rainy", windy: "weather-windy",
      "windy-variant": "weather-windy-variant", exceptional: "alert-circle-outline" }[c] || "weather-partly-cloudy");
  }

  // Standard-Icon wie Panel (icons.c icon_default + Umriss-Variante, wo MDI eine hat)
  _defIcon(eid, st, type) {
    const dom = String(eid || "").split(".")[0], dc = st?.attributes?.device_class || "", s = st?.state || "";
    const on = ["on", "open", "opening", "playing", "unlocked", "active", "home"].includes(s);
    const m = type === "page_link" ? "arrow-right-circle-outline"
      : dom === "light" ? "lightbulb-outline" : dom === "switch" ? (on ? "power-plug-outline" : "power-plug-off-outline")
      : dom === "input_boolean" ? (on ? "toggle-switch-outline" : "toggle-switch-off-outline") : dom === "fan" ? (on ? "fan" : "fan-off")
      : dom === "cover" ? (s === "closed" ? "window-shutter" : "window-shutter-open") : dom === "climate" ? "thermometer"
      : dom === "scene" ? "palette-outline" : dom === "script" ? "script-text-play-outline" : ["button", "input_button"].includes(dom) ? "gesture-tap-button"
      : dom === "lock" ? (s === "locked" ? "lock-outline" : "lock-open-variant-outline") : dom === "alarm_control_panel" ? (s === "disarmed" ? "shield-off-outline" : "shield-home-outline")
      : dom === "media_player" ? "speaker" : dom === "weather" ? this._wxIcon(s).slice(4) : dom === "calendar" ? "calendar-outline" : dom === "timer" ? "timer-outline"
      : dom === "camera" ? "cctv" : ["input_select", "select"].includes(dom) ? "format-list-bulleted" : ["input_number", "number"].includes(dom) ? "tune-variant"
      : dom === "group" ? "lightbulb-group-outline"
      : dom === "binary_sensor" ? (["door", "garage_door"].includes(dc) ? (on ? "door-open" : "door-closed") : ["window", "opening"].includes(dc) ? (on ? "window-open-variant" : "window-closed-variant")
        : ["motion", "occupancy", "presence"].includes(dc) ? (on ? "motion-sensor" : "motion-sensor-off") : dc === "moisture" ? (on ? "water-alert-outline" : "water-check-outline")
        : ["smoke", "gas", "safety", "problem"].includes(dc) ? (on ? "alert-outline" : "check-circle-outline") : (on ? "checkbox-marked-circle-outline" : "checkbox-blank-circle-outline"))
      : dom === "sensor" ? ({ temperature: "thermometer", humidity: "water-percent", power: "flash-outline", energy: "flash-outline", illuminance: "brightness-5",
        battery: "battery-outline", co2: "molecule-co2", carbon_dioxide: "molecule-co2" }[dc] || "eye-outline")
      : type === "alerts" ? "bell-alert-outline" : "help-circle-outline";
    return "mdi:" + m;
  }

  // Zustandswort wie Panel (deutsch, je nach Groesse)
  _word(t, st, w, h) {
    if (!st) return "";
    const s = st.state, a = st.attributes || {}, dc = a.device_class, small = w === 1 && h === 1;
    if (s === "unavailable") return "Nicht verfügbar";
    if (t.type === "binary_sensor") return ["door", "garage_door"].includes(dc) ? (s === "on" ? "Offen" : "Geschlossen")
      : ["window", "opening"].includes(dc) ? (s === "on" ? "Offen" : "Zu") : (s === "on" ? "An" : "Aus");
    if (t.type === "lock") return small ? (s === "locked" ? "Zu" : "Offen") : ({ locked: "Verriegelt", unlocked: "Entriegelt", jammed: "Blockiert" }[s] || s);
    if (t.type === "alarm") return small ? (s === "disarmed" ? "Aus" : "Scharf")
      : ({ disarmed: "Unscharf", armed_away: "Scharf · Abwesend", armed_home: "Scharf · Zuhause", armed_night: "Scharf · Nacht", triggered: "Alarm!", arming: "Wird scharf" }[s] || s);
    if (t.type === "weather") return ({ sunny: "Sonnig", "clear-night": "Klar", cloudy: "Bewölkt", partlycloudy: "Teils bewölkt", rainy: "Regen", pouring: "Schauer",
      snowy: "Schnee", "snowy-rainy": "Schneeregen", fog: "Nebel", hail: "Hagel", lightning: "Gewitter", "lightning-rainy": "Gewitter", windy: "Windig", "windy-variant": "Windig" }[s] || s);
    if (t.type === "timer") return { active: "Läuft", paused: "Pause", idle: "Bereit" }[s] || s;
    if (t.type === "cover") return { open: "Offen", closed: "Geschlossen", opening: "Öffnet", closing: "Schließt" }[s] || s;
    if (t.type === "media") return { playing: "Spielt", paused: "Pause", idle: "Bereit", off: "Aus", on: "An" }[s] || s;
    return { on: "An", off: "Aus", open: "Offen", closed: "Zu", home: "Zuhause", not_home: "Abwesend" }[s] || s;
  }

  _txt(t, st) {
    const a = st?.attributes || {};
    if (t.type === "media") return { title: a.media_title || a.friendly_name || t.entity || "", line: [a.media_channel || a.source || a.app_name, t.room].filter(Boolean).join(" · ") };
    if (t.type === "calendar") {
      const ev = this._extra("ev", t) || [];
      return ev.length ? { title: `${ev[0].time} ${ev[0].title}`, line: "nächster Termin" } : { title: "Keine Termine", line: "" };
    }
    return { title: "", line: "" };
  }

  // aktive Hinweise wie Panel (alert_text): eigener Text, sonst Name + Zustandswort
  _alerts(t) {
    if (t.type !== "alerts") return [];
    return (t.entities || []).map((x) => (typeof x === "string" ? { entity: x } : x || {})).filter((x) => {
      const s = this._hass?.states?.[x.entity]?.state;
      return ["on", "open", "unlocked", "problem", "detected"].includes(s);
    }).map((x) => {
      const st = this._hass?.states?.[x.entity], dc = st?.attributes?.device_class;
      return x.text || `${st?.attributes?.friendly_name || x.entity} ${["window", "door", "opening", "garage_door"].includes(dc) ? "offen" : "an"}`;
    });
  }

  _members(st) {
    const ids = st?.attributes?.entity_id;
    if (!Array.isArray(ids)) return { n: 0, on: 0 };
    const av = ids.map((e) => this._hass?.states?.[e]).filter((x) => x && x.state !== "unavailable");
    return { n: av.length, on: av.filter((x) => x.state === "on").length };
  }

  // Vorhersagen / Termine fuer die Vorschau (wie Panel aus HA), einmal je Entity geladen
  _extra(kind, t) {
    this._xc = this._xc || {};
    if (kind === "fc" && t.type === "weather" && t.entity) {
      const key = "fc:" + t.entity;
      if (!(key in this._xc)) {
        this._xc[key] = [];
        try {
          this._hass?.connection?.subscribeMessage((m) => { this._xc[key] = m.forecast || []; this._renderPreview(); },
            { type: "weather/subscribe_forecast", forecast_type: "daily", entity_id: t.entity }).then((u) => { this._xu = (this._xu || []).concat(u); }).catch(() => {});
        } catch (e) { /* alt */ }
      }
      return this._xc[key];
    }
    if (kind === "ev" && t.type === "calendar") {
      const ids = (t.entities || [t.entity]).filter(Boolean), key = "ev:" + ids.join(",");
      if (!(key in this._xc)) {
        this._xc[key] = [];
        const d0 = new Date(); d0.setHours(0, 0, 0, 0);
        const d2 = new Date(d0.getTime() + 2 * 864e5), colors = ["var(--p-violet,#A78BFA)", "var(--p-teal)", "var(--p-sun)", "#F472B6"];
        Promise.all(ids.map((e, ci) => (this._hass?.callApi ? this._hass.callApi("GET", `calendars/${e}?start=${d0.toISOString()}&end=${d2.toISOString()}`) : Promise.resolve([]))
          .then((r) => (r || []).map((x) => ({ ...x, color: colors[ci % 4] }))).catch(() => []))).then((all) => {
          const ev = all.flat().map((x) => {
            const s = new Date(x.start?.dateTime || x.start?.date || x.start), allday = !x.start?.dateTime;
            return { day: Math.floor((s - d0) / 864e5), time: allday ? "ganztägig" : s.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }), title: x.summary || "", color: x.color, s: +s + (allday ? 864e5 : 0) };
          }).filter((x) => x.day >= 0 && x.day < 2).sort((a, b) => a.s - b.s);
          this._xc[key] = ev; if (ev.length) this._renderPreview();
        });
      }
      return this._xc[key];
    }
    return null;
  }

  _num(v, d = 1) {
    if (v === undefined || v === null || isNaN(+v)) return "–";
    return (+v).toFixed(d).replace(".", ",");
  }

  // Zustand wie auf dem Panel: deutsch, "21,5°", "48 %"
  _fmt(t, st) {
    if (!st) return "";
    if (st.state === "unavailable") return "n. v.";
    if (t.type === "timer") {
      const r = (st.state === "idle" ? st.attributes?.duration : st.attributes?.remaining) || "";
      const p = String(r).split(":").map(Number);
      return p.length === 3 ? (p[0] ? `${p[0]}:` : "") + String(p[1]).padStart(2, "0") + ":" + String(p[2]).padStart(2, "0") : this._word(t, st, 2, 1);
    }
    if (t.unit && !isNaN(parseFloat(st.state)) && isFinite(st.state))      // Einheit aus der Konfig
      st = { ...st, attributes: { ...(st.attributes || {}), unit_of_measurement: t.unit } };
    const a = st.attributes || {}, s = st.state;
    const words = { on: "An", off: "Aus", open: "Offen", closed: "Zu", locked: "Verriegelt", unlocked: "Entriegelt",
      playing: "Spielt", paused: "Pause", idle: "Bereit", active: "Läuft", disarmed: "Unscharf", heat: "Heizen", auto: "Auto" };
    if (t.type === "light" && s === "on" && a.brightness) return Math.round(a.brightness / 2.55) + " %";
    if (t.type === "cover" && a.current_position !== undefined) return a.current_position + " %";
    if (t.type === "climate") return this._num(a.current_temperature) + "°";
    if (t.type === "weather") return this._num(a.temperature, 0) + "°";
    if (t.type === "media" && a.media_title) return a.media_title;
    if (t.type === "binary_sensor" && ["door", "window", "opening", "garage_door"].includes(a.device_class)) return s === "on" ? "Offen" : "Zu";
    if (!isNaN(parseFloat(s)) && isFinite(s)) {
      const u = a.unit_of_measurement || "";
      const n = t.decimals !== undefined ? this._num(s, t.decimals) : s.includes(".") ? this._num(s, 1) : s;
      return u === "°C" || u === "°F" ? n + "°" : n + (u ? " " + u : "");
    }
    return words[s] || s;
  }

  _cellAt(e) {
    const rc = this.shadowRoot.getElementById("preview").getBoundingClientRect();
    const { cols, rows } = this._grid;
    return {
      x: Math.max(0, Math.min(cols - 1, Math.floor((e.clientX - rc.left) / rc.width * cols))),
      y: Math.max(0, Math.min(rows - 1, Math.floor((e.clientY - rc.top) / rc.height * rows))),
    };
  }

  _down(e) {
    const path = e.composedPath();
    const rs = path.find((n) => n.dataset?.resize);
    const tl = path.find((n) => n.classList?.contains("tile"));
    const c = this._cellAt(e);
    if (!rs && !tl) { this._addDialog(c.x, c.y); return; }
    const t = this._pg.tiles.find((x) => x.id === (rs ? rs.dataset.resize : tl.dataset.id));
    if (this._sel !== t.id || this._tab !== "tile") {
      this._sel = t.id; this._tab = "tile"; this._renderTabs(); this._renderSide();
    }
    if (t.w === "full") t.w = this._grid.cols;
    this._drag = { t, mode: rs ? "size" : "move", sx: c.x, sy: c.y, x: t.x, y: t.y, w: t.w, h: t.h };
    try { this.shadowRoot.getElementById("preview").setPointerCapture(e.pointerId); } catch (x) { /* Test */ }
    this._renderPreview();
  }

  _move(e) {
    const d = this._drag;
    if (!d) return;
    const c = this._cellAt(e), { cols, rows } = this._grid, t = d.t;
    if (d.mode === "move") {
      d.x = Math.max(0, Math.min(cols - t.w, t.x + c.x - d.sx));
      d.y = Math.max(0, Math.min(rows - t.h, t.y + c.y - d.sy));
    } else {
      // nur gezeichnete Groessen (8.7): naechstliegende erlaubte, die ins Raster passt
      const ww = t.w + c.x - d.sx, wh = t.h + c.y - d.sy;
      const al = sizesOf(t.type, cols).filter(([w, h]) => t.x + w <= cols && t.y + h <= rows);
      if (al.length) [d.w, d.h] = al.reduce((b, s) => Math.abs(s[0] - ww) + Math.abs(s[1] - wh) < Math.abs(b[0] - ww) + Math.abs(b[1] - wh) ? s : b);
    }
    const g = this.shadowRoot.getElementById("ghost");
    Object.assign(g.style, { left: d.x / cols * 100 + "%", top: d.y / rows * 100 + "%",
      width: d.w / cols * 100 + "%", height: d.h / rows * 100 + "%" });
    g.classList.toggle("bad", !this._free(d.x, d.y, d.w, d.h, t.id));
    g.hidden = d.x === t.x && d.y === t.y && d.w === t.w && d.h === t.h;
  }

  _up() {
    const d = this._drag;
    if (!d) return;
    this._drag = null;
    const t = d.t;
    if (d.x === t.x && d.y === t.y && d.w === t.w && d.h === t.h) { this._renderPreview(); return; }
    const ok = sizesOf(t.type, this._grid.cols).some(([w, h]) => w === d.w && h === d.h);
    if (!this._free(d.x, d.y, d.w, d.h, t.id)) this._showToast("Dort ist kein Platz – Kachel bleibt, wo sie war.", true);
    else if (!ok) this._showToast(`${TYPE[t.type].name}: nur ${sizesOf(t.type, this._grid.cols).map((s) => s.join("×")).join(", ")}.`, true);
    else Object.assign(t, { x: d.x, y: d.y, w: d.w, h: d.h });
    this._changed(true);
  }

  // ---------- Dialoge ----------
  _dialog(title, body, wire) {
    const d = this.shadowRoot.getElementById("dialog");
    d.innerHTML = `<div class="scrim"></div><div class="dlg"><div class="dlghead"><h2>${esc(title)}</h2>
      <button class="iconbtn" id="dlgclose"><ha-icon icon="mdi:close"></ha-icon></button></div><div class="dlgbody">${body}</div></div>`;
    const close = () => (d.innerHTML = "");
    d.querySelector(".scrim").addEventListener("click", close);
    d.querySelector("#dlgclose").addEventListener("click", close);
    wire(d, close);
  }

  _addDialog(x, y) {
    const body = `<p class="muted">Die Größe kannst du danach am Punkt unten rechts ändern – sie rastet nur auf die gezeichneten Größen ein.</p>
      <div class="typegrid">${TYPES.map(([k, n, i]) => `<button class="typebtn" data-type="${k}"><ha-icon icon="${i}"></ha-icon><span>${n}</span></button>`).join("")}</div>`;
    this._dialog("Kachel hinzufügen", body, (d, close) => d.querySelectorAll("[data-type]").forEach((b) =>
      b.addEventListener("click", () => { close(); this._addTile(b.dataset.type, x, y); })));
  }

  _addTile(type, x, y) {
    const { cols } = this._grid;
    const al = sizesOf(type, cols);
    const min = al[0];
    let want = ["light", "cover", "climate"].includes(type) ? [2, 2] : min;
    if (type === "status" || type === "heading") { x = 0; want = [cols, 1]; }
    if (type === "camera") want = [4, 3];      // 16:9; nach Wahl der Kamera: Seitenverhaeltnis des Bildes
    let pos = null;
    for (const [tw, th] of [want, min]) {
      for (const [ox, oy] of [[x, y], [x - tw + 1, y], [x, y - th + 1], [x - tw + 1, y - th + 1]])
        if (this._free(ox, oy, tw, th)) { pos = [ox, oy, tw, th]; break; }
      if (pos) break;
    }
    if (!pos) { this._showToast(`Hier ist nicht genug Platz (${TYPE[type].name} braucht ${min[0]}×${min[1]}).`, true); return; }
    const t = { id: this._newId(), type, x: pos[0], y: pos[1], w: pos[2], h: pos[3] };
    if (type === "page_link") t.page = this._cfg.pages.find((p) => p !== this._pg)?.id || this._pg.id;
    if (type === "heading") t.label = "Überschrift";
    if (type === "camera") t.refresh = 5;
    this._pg.tiles.push(t);
    this._sel = t.id; this._tab = "tile";
    this._renderTabs(); this._changed(true);
  }

  _panelDialog() {
    const body = `<div class="list">${this._panels.map((p) => `<button class="listitem ${p.panel_id === this._pid ? "act" : ""}" data-pid="${esc(p.panel_id)}">
        <ha-icon icon="mdi:tablet-dashboard"></ha-icon><div><div>${esc(p.name || p.panel_id)}</div>
        <div class="muted">${p.online ? "verbunden" : "nicht verbunden"}${p.ip ? " · " + esc(p.ip) : ""} · Firmware ${esc(p.fw || "?")}</div></div>
        <span class="dot ${p.online ? "on" : ""}"></span></button>`).join("")}</div>
      ${this._panels.length > 1 ? `<h3>Layout übernehmen</h3><p class="muted">Ersetzt das Layout des aktuellen Panels durch eine Kopie (erst mit „Speichern“ wirksam).</p>
        <div class="list">${this._panels.filter((p) => p.panel_id !== this._pid).map((p) => `<button class="listitem" data-copy="${esc(p.panel_id)}">
        <ha-icon icon="mdi:content-copy"></ha-icon><div>Kopie von ${esc(p.name || p.panel_id)}</div></button>`).join("")}</div>` : ""}`;
    this._dialog("Panel wählen", body, (d, close) => {
      d.querySelectorAll("[data-pid]").forEach((b) => b.addEventListener("click", async () => {
        if (this._dirty && !confirm("Ungespeicherte Änderungen verwerfen?")) return;
        close(); this._pid = b.dataset.pid; await this._loadCfg(); this._renderAll();
      }));
      d.querySelectorAll("[data-copy]").forEach((b) => b.addEventListener("click", async () => {
        close();
        const other = await this._hass.callWS({ type: "tsw_panel/get_config", panel_id: b.dataset.copy });
        const keep = this._cfg.panel;
        this._cfg = clone(other); this._cfg.panel = keep; this._page = 0; this._sel = null;
        this._renderAll(); this._showToast("Layout übernommen – zum Übertragen „Speichern“.");
      }));
    });
  }

  _addPage() {
    const n = this._cfg.pages.length + 1;
    const title = `Seite ${n}`;
    let id = slug(title), k = 2;
    while (this._cfg.pages.some((p) => p.id === id)) id = slug(title) + "_" + k++;
    this._cfg.pages.push({ id, title, tiles: [{ id: this._newId(), type: "status", x: 0, y: 0, w: this._grid.cols, h: 1 }] });
    this._page = this._cfg.pages.length - 1; this._sel = null; this._tab = "page";
    this._renderTabs(); this._changed(true);
  }

  _deleteTile() {
    this._pg.tiles = this._pg.tiles.filter((t) => t.id !== this._sel);
    this._sel = null; this._changed(true);
  }

  _duplicate() {
    const t = clone(this._tile); t.id = this._newId();
    const { cols, rows } = this._grid, w = this._w(t);
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++)
      if (this._free(x, y, w, t.h)) { Object.assign(t, { x, y }); this._pg.tiles.push(t); this._sel = t.id; this._changed(true); return; }
    this._showToast("Kein freier Platz für die Kopie.", true);
  }

  _showToast(text, warn = false) {
    const t = this.shadowRoot.getElementById("toast");
    if (!t) return;
    t.textContent = text; t.hidden = false; t.classList.toggle("warn", warn);
    clearTimeout(this._toastT); this._toastT = setTimeout(() => (t.hidden = true), warn ? 6000 : 4000);
  }

  // ---------- Seitenleiste ----------
  _form(schema, data, onChange) {
    if (!this._native) return fallbackForm(schema, data, onChange, this._hass);
    const el = document.createElement("ha-form");
    el.hass = this._hass; el.schema = schema; el.data = data;
    el.computeLabel = (s) => LABELS[s.name] ?? s.label ?? s.name;
    el.addEventListener("value-changed", (e) => { e.stopPropagation(); el.data = e.detail.value; onChange({ ...e.detail.value }); });
    return el;
  }

  _actionSchema(a, allowDefault) {
    const s = [{ name: "action", selector: sel(allowDefault ? ACTIONS : ACTIONS.slice(1)) }];
    if (a?.action === "page") s.push({ name: "page", selector: sel(this._cfg.pages.map((p) => [p.id, p.title])) });
    if (a?.action === "toggle" || a?.action === "detail") s.push({ name: "entity", selector: { entity: {} } });
    if (a?.action === "service") s.push({ name: "service", selector: { text: {} } }, { name: "entity_id", selector: { entity: {} } },
      { name: "data", selector: { object: {} } });
    return s;
  }
  _actionData(a) {
    return { action: a?.action || "", page: a?.page, entity: a?.entity, service: a?.service, entity_id: a?.target?.entity_id, data: a?.data };
  }
  _actionFrom(v) {
    if (!v.action) return null;
    const a = { action: v.action };
    if (v.action === "page") a.page = v.page || this._cfg.pages[0].id;
    if ((v.action === "toggle" || v.action === "detail") && v.entity) a.entity = v.entity;
    if (v.action === "service") {
      a.service = (v.service || "").trim();
      if (v.entity_id) a.target = { entity_id: v.entity_id };
      if (v.data && typeof v.data === "object" && Object.keys(v.data).length) a.data = v.data;
    }
    return a;
  }

  _section(host, title, el, sub) {
    const s = document.createElement("div");
    s.className = "section";
    s.innerHTML = `${title ? `<h3>${title}</h3>` : ""}${sub ? `<p class="muted">${sub}</p>` : ""}`;
    s.appendChild(el);
    host.appendChild(s);
    return s;
  }

  _actionSection(host, title, cur, allowDefault, sub, set) {
    const wrap = document.createElement("div");
    const render = () => {
      wrap.innerHTML = "";
      const a = cur();
      wrap.appendChild(this._form(this._actionSchema(a, allowDefault), this._actionData(a), (v) => {
        const before = cur()?.action || "";
        set(this._actionFrom(v));
        this._changed();
        if ((v.action || "") !== before) render();
      }));
    };
    render();
    this._section(host, title, wrap, sub);
  }

  _renderSide() {
    const host = this.shadowRoot.getElementById("side");
    if (!host) return;
    host.innerHTML = "";
    const c = this._cfg;
    if (this._tab === "tile") return this._sideTile(host);
    if (this._tab === "page") return this._sidePage(host);
    if (this._tab === "keys") return this._sideKeys(host);
    // Panel / Anzeige
    const d = c.display || {}, ss = c.screensaver || {}, sl = ss.slots || [];
    const num = (min, max, mode = "box") => ({ number: { min, max, mode, step: 1 } });
    const data = {
      name: c.panel?.name, theme: c.theme === "light" ? "light" : "dark",
      brightness: d.brightness ?? 180, dim_brightness: d.dim_brightness ?? 20,
      dim_after_s: d.dim_after_s ?? 60, off_after_s: d.off_after_s ?? 600, show_date: ss.show_date !== false,
      slot1: sl[0]?.entity, slot1_icon: sl[0]?.icon, slot1_suffix: sl[0]?.suffix,
      slot2: sl[1]?.entity, slot2_icon: sl[1]?.icon, slot2_suffix: sl[1]?.suffix, alerts: (ss.alerts || []).map(alertId),
      slot1_unit: sl[0]?.unit, slot2_unit: sl[1]?.unit,
    };
    const g = (schema) => ({ type: "grid", name: "", schema });
    this._section(host, "Panel", this._form([
      { name: "name", selector: { text: {} } },
      { name: "theme", selector: sel([["dark", "Dunkel"], ["light", "Hell"]]) },
    ], data, (v) => { c.panel = c.panel || {}; c.panel.name = v.name || ""; c.theme = v.theme; this._changed(); }));
    this._section(host, "Bildschirm", this._form([
      { name: "brightness", selector: num(1, 255, "slider") }, { name: "dim_brightness", selector: num(0, 255, "slider") },
      g([{ name: "dim_after_s", selector: num(0, 86400) }, { name: "off_after_s", selector: num(0, 86400) }]),
    ], data, (v) => {
      c.display = { brightness: v.brightness, dim_brightness: v.dim_brightness, dim_after_s: v.dim_after_s, off_after_s: v.off_after_s };
      this._changed();
    }), "Im gedimmten Zustand zeigt das Panel den Bildschirmschoner mit großer Uhr.");
    this._section(host, "Bildschirmschoner", this._form([
      { name: "show_date", selector: { boolean: {} } },
      { name: "slot1", selector: { entity: {} } }, g([{ name: "slot1_icon", selector: { icon: {} } }, { name: "slot1_suffix", selector: { text: {} } }]),
      { name: "slot1_unit", selector: { text: {} } },
      { name: "slot2", selector: { entity: {} } }, g([{ name: "slot2_icon", selector: { icon: {} } }, { name: "slot2_suffix", selector: { text: {} } }]),
      { name: "slot2_unit", selector: { text: {} } },
      { name: "alerts", selector: { entity: { multiple: true } } },
    ], data, (v) => {
      const slot = (i) => v[`slot${i}`] ? Object.fromEntries(Object.entries({ entity: v[`slot${i}`], icon: v[`slot${i}_icon`], suffix: v[`slot${i}_suffix`], unit: v[`slot${i}_unit`] }).filter(([, x]) => x)) : null;
      const old = Object.fromEntries((ss.alerts || []).filter((e) => typeof e === "object").map((e) => [e.entity, e]));
      c.screensaver = { show_date: !!v.show_date, slots: [slot(1), slot(2)].filter(Boolean), alerts: (v.alerts || []).map((id) => old[id] || id) };
      if ((v.alerts || []).length !== data.alerts.length) { this._changed(true); return; }
      this._changed();
    }));
    if ((ss.alerts || []).length) this._alertTexts(host, c.screensaver, "alerts");
  }

  _sideTile(host) {
    const c = this._cfg, t = this._tile;
    if (!t) {
      host.innerHTML = `<div class="emptyside"><ha-icon icon="mdi:cursor-default-click-outline"></ha-icon>
        <p>Kachel in der Vorschau antippen, um sie zu bearbeiten – oder ein freies Feld, um eine neue hinzuzufügen.</p></div>`;
      return;
    }
    const head = document.createElement("div");
    head.className = "tilehead";
    head.innerHTML = `<ha-icon icon="${TYPE[t.type]?.icon}"></ha-icon><div class="grow"><div class="ttitle">${esc(TYPE[t.type]?.name || t.type)}</div>
      <div class="muted">${this._w(t)}×${t.h} Felder · Spalte ${t.x + 1}, Zeile ${t.y + 1}</div></div>
      <button class="iconbtn" id="dup" title="Duplizieren"><ha-icon icon="mdi:content-duplicate"></ha-icon></button>
      <button class="iconbtn danger" id="del" title="Löschen"><ha-icon icon="mdi:delete-outline"></ha-icon></button>`;
    host.appendChild(head);
    head.querySelector("#del").addEventListener("click", () => this._deleteTile());
    head.querySelector("#dup").addEventListener("click", () => this._duplicate());

    const schema = [{ name: "type", selector: sel(TYPES.map(([k, n]) => [k, n])) }];
    if (!NO_ENTITY.includes(t.type)) schema.push({ name: "entity", selector: { entity: { domain: DOMAINS[t.type] } } });
    if (t.type === "alerts") schema.push({ name: "entities", selector: { entity: { multiple: true } } });
    if (t.type === "camera") schema.push({ name: "refresh", selector: { number: { min: 1, max: 60, step: 1, mode: "box", unit_of_measurement: "s" } } });
    if (t.type === "page_link") schema.push({ name: "page", selector: sel(c.pages.map((p) => [p.id, p.title])) });
    const custom = typeof t.title === "string" && t.title !== "page";
    if (t.type === "status") {
      schema.push({ name: "title_mode", selector: sel([["page", "Seitenname"], ["custom", "Eigener Text"], ["none", "Kein Titel"]]) });
      if (custom) schema.push({ name: "title_text", selector: { text: {} } });
    } else schema.push({ name: "label", selector: { text: {} } });
    if (!["status", "heading"].includes(t.type)) schema.push({ name: "short_name", selector: { text: {} } });
    if (["sensor", "slider"].includes(t.type)) schema.push({ type: "grid", name: "", schema: [{ name: "unit", selector: { text: {} } },
      { name: "decimals", selector: sel([["", "automatisch"], ["0", "0"], ["1", "1"], ["2", "2"], ["3", "3"]]) }] });
    if (!["status", "heading"].includes(t.type)) schema.push({ name: "icon", selector: { icon: {} } });
    if (!["status", "heading", "page_link"].includes(t.type))
      schema.push({ name: "tint", selector: sel([["", "Standard"], ...TINTS.map(([k, n]) => [k, n])]) });
    const data = {
      type: t.type, entity: t.entity, entities: (t.entities || []).map(alertId), page: t.page, label: t.label, icon: t.icon, tint: t.tint || "",
      short_name: t.short_name || "", refresh: t.refresh ?? 5, unit: t.unit || "", decimals: t.decimals === undefined ? "" : String(t.decimals),
      title_mode: t.title === null ? "none" : custom ? "custom" : "page", title_text: custom ? t.title : "",
    };
    this._section(host, "", this._form(schema, data, (v) => {
      if (v.type !== t.type) {
        t.type = v.type;
        const [nw, nh] = fitSize(v.type, this._w(t), t.h, this._grid.cols);
        if (this._free(t.x, t.y, nw, nh, t.id)) { t.w = nw; t.h = nh; }
        else this._showToast(`${TYPE[v.type].name}: Größe ${nw}×${nh} passt hier nicht – bitte verschieben.`, true);
        if (NO_ENTITY.includes(v.type)) delete t.entity;
        if (v.type === "page_link" && !t.page) t.page = c.pages.find((p) => p !== this._pg)?.id || c.pages[0].id;
        this._changed(true); return;
      }
      const camNew = t.type === "camera" && v.entity && v.entity !== t.entity;
      for (const k of ["entity", "page", "label", "icon", "tint", "short_name", "unit"]) { if (v[k]) t[k] = v[k]; else delete t[k]; }
      if (camNew) this._camAspect(t);
      if (v.decimals === "" || v.decimals === undefined) delete t.decimals; else t.decimals = +v.decimals;
      if (t.type === "camera") t.refresh = Math.min(60, Math.max(1, Math.round(v.refresh || 5)));
      if (t.type === "alerts") {     // Texte je Eintrag behalten
        const old = Object.fromEntries((t.entities || []).filter((e) => typeof e === "object").map((e) => [e.entity, e]));
        t.entities = (v.entities || []).map((id) => old[id] || id);
        if ((v.entities || []).length !== (data.entities || []).length) { this._changed(true); return; }
      }
      if (t.type === "status") {
        const before = t.title === null ? "none" : typeof t.title === "string" && t.title !== "page" ? "custom" : "page";
        if (v.title_mode === "none") t.title = null;
        else if (v.title_mode === "custom") t.title = v.title_text || (before === "custom" ? t.title : "Titel");
        else delete t.title;
        if (v.title_mode !== before) { this._changed(true); return; }
      }
      this._changed();
    }));
    // 0.5.0 (Design v1.2 Nr. 12/18): optionale Zusatzangaben fuer die Detailseiten
    const st = t.entity ? this._hass?.states?.[t.entity] : null;
    const extra = (field, list, mk, title, sub) => {
      if (!list?.length) return;
      const cur = t[field] || {};
      const schema = list.map((k) => ({ name: `x_${k}`, label: k, selector: mk() }));
      const data = Object.fromEntries(list.map((k) => [`x_${k}`, cur[k] ?? ""]));
      this._section(host, title, this._form(schema, data, (v) => {
        const out = {};
        for (const k of list) { const x = v[`x_${k}`]; if (x !== "" && x !== undefined && x !== null) out[k] = x; }
        if (Object.keys(out).length) t[field] = out; else delete t[field];
        this._changed();
      }), sub);
    };
    if (t.type === "climate")
      extra("preset_temps", st?.attributes?.preset_modes, () => ({ number: { min: 5, max: 35, step: 0.5, mode: "box", unit_of_measurement: "°C" } }),
        "Temperatur je Voreinstellung", "Optional – erscheint im Klima-Detail hinter der Voreinstellung.");
    if (t.type === "select")
      extra("descriptions", st?.attributes?.options, () => ({ text: {} }),
        "Beschreibung je Option", "Optional – Zeile unter der Option im Auswahl-Detail.");
    if (this._w(t) === 1 && t.h === 1 && !["status"].includes(t.type))
      this._section(host, "", document.createTextNode(""), "1×1: Kurzname kurz halten (≈ 7 Zeichen).");
    if (t.type === "alerts" && (t.entities || []).length) this._alertTexts(host, t, "entities");
    if (t.type === "status") this._statusSlots(host, t);
    // Regel (Nutzer 2026-12-02): Tippen = direkte Aktion, wo es eine gibt; sonst oeffnet Tippen die Detailseite. Halten = Detailseite.
    const det = { light: "Lichtseite", cover: "Rolloseite", climate: "Klimaseite", weather: "Wetterseite", calendar: "Kalenderseite", alarm: "PIN-Seite",
      media: "Medienseite", lock: "Schlossseite", select: "Auswahlseite", group: "Gruppenseite", camera: "Kameraseite" }[t.type];
    const direct = { light: "schaltet", switch: "schaltet", button: "löst die Szene bzw. das Skript aus", group: "schaltet alle",
      media: "Play/Pause", timer: "Start/Pause (Halten: abbrechen)" }[t.type];
    const hint = direct ? `Standard: Tippen ${direct}${det ? `, Halten öffnet die ${det}` : ""}.` : det ? `Standard: Tippen und Halten öffnen die ${det}.` : "";
    this._actionSection(host, "Beim Tippen", () => t.tap, true, hint, (a) => { if (a) t.tap = a; else delete t.tap; });
    this._actionSection(host, "Beim Halten", () => t.hold, true, "", (a) => { if (a) t.hold = a; else delete t.hold; });
  }

  // Kamera: Standardgroesse = Seitenverhaeltnis des Bildes, Breite bleibt, Hoehe bis zum naechsten Rasterpunkt
  _camAspect(t) {
    const url = this._hass?.states?.[t.entity]?.attributes?.entity_picture;
    if (!url) return;
    const img = new Image();
    img.onload = () => {
      if (!img.naturalWidth) return;
      const { cols, rows } = this._grid, cw = 800 / cols, ch = 480 / rows, w = this._w(t);
      const h = Math.max(2, Math.min(rows - t.y, Math.round((w * cw - 8) * img.naturalHeight / img.naturalWidth / ch + 8 / ch)));
      if (h !== t.h && this._free(t.x, t.y, w, h, t.id)) { t.h = h; this._changed(true); }
    };
    img.src = url;
  }

  // UEBERGABE 8.10 Nr. 6: Text je Hinweis optional (sonst Name + Zustandswort)
  _alertTexts(host, obj, key) {
    const list = obj[key] || [];
    const schema = list.map((e, i) => ({ name: `a${i}`, label: alertId(e), selector: { text: {} } }));
    const data = Object.fromEntries(list.map((e, i) => [`a${i}`, typeof e === "object" ? e.text || "" : ""]));
    this._section(host, "Hinweistexte", this._form(schema, data, (v) => {
      obj[key] = list.map((e, i) => { const id = alertId(e), tx = (v[`a${i}`] || "").slice(0, 64);
        return tx ? { entity: id, text: tx } : id; });
      this._changed();
    }), "Optional – leer: Name + Zustand (z. B. „Fenster Bad offen“).");
  }

  // UEBERGABE 8.6: Statuskachel – 0 bis 2 Werte (Entity, Icon, Zusatz); angezeigt nur bei voller Breite und 4×2
  _statusSlots(host, t) {
    const sl = t.slots || [];
    const g = (schema) => ({ type: "grid", name: "", schema });
    const schema = [];
    sl.forEach((_, i) => schema.push({ name: `slot${i + 1}`, selector: { entity: {} } },
      g([{ name: `slot${i + 1}_icon`, selector: { icon: {} } }, { name: `slot${i + 1}_suffix`, selector: { text: {} } }]),
      g([{ name: `slot${i + 1}_unit`, selector: { text: {} } },
         { name: `slot${i + 1}_dec`, selector: sel([["", "automatisch"], ["0", "0"], ["1", "1"], ["2", "2"], ["3", "3"]]) }])));
    const data = Object.fromEntries(sl.flatMap((s, i) => [[`slot${i + 1}`, s.entity], [`slot${i + 1}_icon`, s.icon || ""], [`slot${i + 1}_suffix`, s.suffix || ""], [`slot${i + 1}_unit`, s.unit || ""], [`slot${i + 1}_dec`, s.decimals === undefined ? "" : String(s.decimals)]]));
    const shown = (this._w(t) === this._grid.cols && t.h === 1) || (this._w(t) === 4 && t.h === 2);
    const box = document.createElement("div");
    if (schema.length) box.appendChild(this._form(schema, data, (v) => {
      t.slots = sl.map((_, i) => Object.fromEntries(Object.entries({ entity: v[`slot${i + 1}`], icon: v[`slot${i + 1}_icon`],
        suffix: v[`slot${i + 1}_suffix`], unit: v[`slot${i + 1}_unit`],
        decimals: v[`slot${i + 1}_dec`] === "" || v[`slot${i + 1}_dec`] === undefined ? undefined : +v[`slot${i + 1}_dec`] })
        .filter(([, x]) => x !== undefined && x !== ""))).filter((s) => s.entity);
      this._changed();
    }));
    const row = document.createElement("div");
    row.className = "btnrow";
    row.innerHTML = `<button class="txtbtn" id="sladd" ${sl.length >= 2 ? "disabled" : ""}><ha-icon icon="mdi:plus"></ha-icon>Wert hinzufügen</button>
      ${sl.length === 2 ? `<button class="txtbtn" id="slswap"><ha-icon icon="mdi:swap-vertical"></ha-icon>Reihenfolge tauschen</button>` : ""}
      <span class="grow"></span>${sl.map((_, i) => `<button class="txtbtn danger" data-sldel="${i}"><ha-icon icon="mdi:delete-outline"></ha-icon>Wert ${i + 1}</button>`).join("")}`;
    box.appendChild(row);
    row.querySelector("#sladd")?.addEventListener("click", () => { t.slots = [...sl, { entity: "" }]; this._renderSide(); });
    row.querySelector("#slswap")?.addEventListener("click", () => { t.slots = [sl[1], sl[0]]; this._changed(true); });
    row.querySelectorAll("[data-sldel]").forEach((b) => b.addEventListener("click", () => {
      t.slots = sl.filter((_, i) => i !== +b.dataset.sldel); if (!t.slots.length) delete t.slots; this._changed(true); }));
    this._section(host, "Werte (max. 2)", box,
      shown ? "Erscheinen rechts in der Statuskachel." : "Werden nur bei voller Breite und 4×2 angezeigt.");
  }

  _sidePage(host) {
    const c = this._cfg, p = this._pg;
    this._section(host, "", this._form([{ name: "ptitle", selector: { text: {} } }, { name: "start", selector: { boolean: {} } }],
      { ptitle: p.title, start: c.start_page === p.id }, (v) => {
        if (v.ptitle) p.title = v.ptitle;
        if (v.start) c.start_page = p.id;
        this._renderTabs(); this._changed();
      }));
    const btns = document.createElement("div");
    btns.className = "btnrow";
    btns.innerHTML = `<button class="txtbtn" id="pleft" ${this._page === 0 ? "disabled" : ""}><ha-icon icon="mdi:chevron-left"></ha-icon>Nach links</button>
      <button class="txtbtn" id="pright" ${this._page === c.pages.length - 1 ? "disabled" : ""}>Nach rechts<ha-icon icon="mdi:chevron-right"></ha-icon></button>
      <span class="grow"></span>
      <button class="txtbtn danger" id="pdel" ${c.pages.length < 2 ? "disabled" : ""}><ha-icon icon="mdi:delete-outline"></ha-icon>Seite löschen</button>`;
    host.appendChild(btns);
    const move = (d) => { const j = this._page + d; [c.pages[this._page], c.pages[j]] = [c.pages[j], c.pages[this._page]]; this._page = j; this._renderTabs(); this._changed(true); };
    btns.querySelector("#pleft").addEventListener("click", () => move(-1));
    btns.querySelector("#pright").addEventListener("click", () => move(1));
    btns.querySelector("#pdel").addEventListener("click", () => {
      if (!confirm(`Seite „${p.title}“ mit ${p.tiles.length} Kacheln löschen?`)) return;
      c.pages.splice(this._page, 1);
      if (c.start_page === p.id) c.start_page = c.pages[0].id;
      this._page = Math.max(0, this._page - 1); this._renderTabs(); this._changed(true);
    });
  }

  _sideKeys(host) {
    const c = this._cfg;
    const sk = c.softkeys = c.softkeys || clone(KEY_DEFAULTS);
    const info = document.createElement("p");
    info.className = "muted";
    info.innerHTML = "Die fünf Tasten rechts neben dem Bild. Jeder Druck löst zusätzlich das Ereignis <code>tsw_panel_key</code> aus – in Automationen als Gerätetrigger „Taste … kurz/lang gedrückt“.";
    host.appendChild(info);
    this._keySel = this._keySel || "light";
    const keys = document.createElement("div");
    keys.className = "keys";
    keys.innerHTML = KEYS.map(([k, n, i]) => `<button class="keybtn ${k === this._keySel ? "act" : ""}" data-key="${k}"><ha-icon icon="${i}"></ha-icon><span>${n}</span></button>`).join("");
    host.appendChild(keys);
    keys.querySelectorAll("[data-key]").forEach((b) => b.addEventListener("click", () => { this._keySel = b.dataset.key; this._renderSide(); }));
    const k = this._keySel;
    sk[k] = sk[k] || clone(KEY_DEFAULTS[k]);
    if (k === "light") {      // 0.8.0: Lichtschalter-Ersatz – Geraet waehlen = kurz umschalten, lang Geraeteseite (nur Lampe)
      const curE = sk.light.tap?.action === "toggle" ? sk.light.tap.entity : "";
      this._section(host, "Lichtschalter", this._form([{ name: "switch_entity",
        selector: { entity: { domain: ["light", "switch", "input_boolean", "fan"] } } }], { switch_entity: curE }, (v) => {
        const e = v.switch_entity;
        if (e) {
          sk.light.tap = { action: "toggle", entity: e };
          sk.light.hold = e.startsWith("light.") ? { action: "detail", entity: e } : { action: "none" };
        } else if (sk.light.tap?.action === "toggle") { sk.light.tap = { action: "none" }; sk.light.hold = { action: "none" }; }
        this._changed(); this._renderSide();
      }), "Kurz drücken schaltet das Gerät um, lang drücken öffnet die Lampen-Seite (nur bei Lampen). Unten frei belegbar.");
    }
    this._actionSection(host, "Kurz drücken", () => sk[k].tap, false, "", (a) => { sk[k].tap = a || { action: "none" }; });
    this._actionSection(host, "Lang drücken (0,8 s)", () => sk[k].hold, false, "", (a) => { sk[k].hold = a || { action: "none" }; });
  }
}

// ---------- Rueckfall-Formular (wenn ha-form nicht geladen werden kann) ----------
function fallbackForm(schema, data, onChange, hass) {
  const box = document.createElement("div");
  box.className = "fbform";
  const val = { ...data };
  for (const s of schema.flatMap((x) => (x.type === "grid" ? x.schema : [x]))) {
    const lab = document.createElement("label");
    lab.textContent = LABELS[s.name] ?? s.label ?? s.name;
    const sl = s.selector || {};
    let inp;
    if (sl.select) {
      inp = document.createElement("select");
      inp.innerHTML = sl.select.options.map((o) => `<option value="${esc(o.value)}">${esc(o.label)}</option>`).join("");
      inp.value = val[s.name] ?? "";
    } else if (sl.boolean) {
      inp = document.createElement("input"); inp.type = "checkbox"; inp.checked = !!val[s.name];
    } else if (sl.object) {
      inp = document.createElement("textarea"); inp.value = val[s.name] ? JSON.stringify(val[s.name]) : "";
    } else {
      inp = document.createElement("input");
      if (sl.number) { inp.type = "number"; inp.min = sl.number.min; inp.max = sl.number.max; inp.step = sl.number.step ?? 1; }
      inp.value = Array.isArray(val[s.name]) ? val[s.name].join(", ") : val[s.name] ?? "";
      if (sl.entity) {
        const id = "dl" + Math.random().toString(36).slice(2);
        inp.setAttribute("list", id);
        const dl = document.createElement("datalist"); dl.id = id;
        const doms = sl.entity.domain;
        dl.innerHTML = Object.keys(hass?.states || {}).filter((e) => !doms || doms.includes(e.split(".")[0])).sort()
          .map((e) => `<option value="${esc(e)}">`).join("");
        lab.appendChild(dl);
      }
    }
    inp.addEventListener("change", () => {
      let v = sl.boolean ? inp.checked : inp.value;
      if (sl.number) { const n = parseFloat(String(v).replace(",", ".")); v = isNaN(n) ? (s.name.startsWith("x_") ? "" : 0) : n; }  // x_: optional, leer erlaubt
      if (sl.entity?.multiple) v = String(v).split(/[\s,]+/).filter(Boolean);
      if (sl.object) { try { v = v ? JSON.parse(v) : undefined; } catch (e) { v = undefined; } }
      val[s.name] = v;
      onChange({ ...val });
    });
    lab.appendChild(inp);
    box.appendChild(lab);
  }
  return box;
}

const CSS = `
:host { display:block; height:100%; overflow:auto; background:var(--primary-background-color); color:var(--primary-text-color);
  font-family:var(--ha-font-family-body, Roboto, Noto, sans-serif); outline:none; }
ha-icon { --mdc-icon-size:20px; display:inline-flex; }
.toolbar { display:flex; align-items:center; gap:8px; height:var(--header-height, 56px); padding:0 12px; box-sizing:border-box;
  background:var(--app-header-background-color); color:var(--app-header-text-color, var(--text-primary-color));
  border-bottom:var(--app-header-border-bottom, none); position:sticky; top:0; z-index:4; }
.title { font-size:20px; font-weight:400; margin:0 12px 0 4px; white-space:nowrap; }
:host([narrow]) .title { display:none; }
.grow { flex:1; }
.pickbtn { display:flex; align-items:center; gap:8px; background:rgba(127,127,127,.15); color:inherit; border:0; border-radius:18px;
  padding:6px 8px 6px 14px; font:inherit; font-size:15px; cursor:pointer; }
.dot { width:8px; height:8px; border-radius:50%; background:var(--disabled-text-color, #999); flex:none; }
.dot.on { background:var(--success-color, #43a047); }
.unsaved { font-size:13px; opacity:.85; margin-right:4px; }
#barbtns { display:flex; align-items:center; gap:6px; }
.tbtn { display:flex; align-items:center; gap:6px; background:none; border:0; color:inherit; font:inherit; font-weight:500;
  padding:8px 14px; border-radius:18px; cursor:pointer; }
.tbtn:disabled { opacity:.4; cursor:default; }
.tbtn.save:not(:disabled) { background:var(--primary-color); color:var(--text-primary-color, #fff); }
:host([narrow]) .tbtn.save span { display:none; }
.content { display:flex; gap:16px; padding:16px; align-items:flex-start; flex-wrap:wrap; box-sizing:border-box; }
.col.main { flex:1 1 600px; min-width:0; }
.col.side { flex:0 1 400px; min-width:300px; }
:host([narrow]) .col.side { flex:1 1 100%; min-width:0; }
.card { background:var(--ha-card-background, var(--card-background-color)); border-radius:var(--ha-card-border-radius, 12px);
  border:1px solid var(--divider-color); box-shadow:var(--ha-card-box-shadow, none); padding:4px 16px 16px; }
.card.empty { text-align:center; padding:48px 16px; flex:1; }
.card.empty ha-icon { --mdc-icon-size:48px; color:var(--secondary-text-color); }
.tabs { display:flex; gap:2px; border-bottom:1px solid var(--divider-color); margin:0 -16px 14px; padding:0 8px; overflow-x:auto; }
.tab { display:flex; align-items:center; gap:6px; background:none; border:0; border-bottom:2px solid transparent; color:var(--secondary-text-color);
  font:inherit; font-weight:500; font-size:14px; padding:12px 14px 10px; cursor:pointer; white-space:nowrap; }
.tab.act { color:var(--primary-color); border-bottom-color:var(--primary-color); }
.tab ha-icon { --mdc-icon-size:18px; }
.preview { position:relative; width:100%; aspect-ratio:800/480; border-radius:8px; overflow:hidden; user-select:none; touch-action:none;
  font-family:Inter, var(--ha-font-family-body, Roboto), sans-serif; background:var(--p-bg); color:var(--p-text); --s:1; }
.cell { position:absolute; box-sizing:border-box; padding:calc(var(--s)*4px); }
.cin { width:100%; height:100%; box-sizing:border-box; border-radius:calc(var(--s)*10px); border:1px dashed color-mix(in srgb, var(--p-sub) 35%, transparent);
  display:flex; align-items:center; justify-content:center; color:transparent; }
.cell.free { cursor:pointer; }
.cell.free:hover .cin { color:var(--p-sub); background:color-mix(in srgb, var(--p-sub) 14%, transparent); border-style:solid; }
.cell:not(.free) .cin { border-color:transparent; }
.tile { position:absolute; box-sizing:border-box; padding:calc(var(--s)*4px); cursor:grab; }
.tin { position:relative; width:100%; height:100%; box-sizing:border-box; border-radius:calc(var(--s)*10px); overflow:hidden;
  padding:calc(var(--s)*10px) calc(var(--s)*12px); background:var(--p-tile); color:var(--p-text); --sub:var(--p-sub); }
.tile.on .tin { background:var(--p-on); color:var(--p-onText); --sub:var(--p-onText); }
.tile.dis .tin { background:var(--p-dis); color:#636C78; --sub:#636C78; }
.tile.alarm .tin { background:#D93D42; color:#fff; --sub:#fff; }
.tile.link .tin { background:transparent; box-shadow:inset 0 0 0 calc(var(--s)*2px) var(--p-accent); }
.tile.link .ic { color:var(--p-accent); }
.tile.bare .tin { background:transparent; }
.tile.sel .tin { outline:3px solid var(--primary-color); outline-offset:1px; }
.ic { --mdc-icon-size:calc(var(--s)*var(--px)*1px); color:var(--sub); flex:none; }
.tile.on .ic, .tile.dis .ic, .tile.alarm .ic { color:inherit !important; }
.f-xl { font-size:calc(var(--s)*48px); line-height:1; font-weight:600; }
.f-value { font-size:calc(var(--s)*28px); line-height:1.2; font-weight:600; }
.f-title { font-size:calc(var(--s)*20px); line-height:1.3; font-weight:600; }
.f-label { font-size:calc(var(--s)*16px); line-height:1.35; font-weight:600; }
.f-body { font-size:calc(var(--s)*16px); line-height:1.35; font-weight:400; }
.sub { color:var(--sub); }
.el { white-space:nowrap; overflow:hidden; text-overflow:ellipsis; min-width:0; }
.c { text-align:center; }
.k1, .k4 { display:flex; flex-direction:column; justify-content:space-between; height:100%; }
.k2 { display:flex; align-items:center; gap:calc(var(--s)*10px); height:100%; }
.col { display:flex; flex-direction:column; min-width:0; flex:1; }
.r { display:flex; justify-content:space-between; align-items:center; gap:6px; }
.sl { height:calc(var(--s)*14px); border-radius:999px; background:var(--p-track,#2E3640); overflow:hidden; }
.tile.on .sl { background:#C99630; }
.sl > div { height:100%; border-radius:999px; background:var(--p-onText); }
.btns { display:flex; gap:calc(var(--s)*8px); }
.btns span { flex:1; height:calc(var(--s)*52px); border-radius:calc(var(--s)*8px); background:color-mix(in srgb, var(--p-text) 10%, transparent);
  display:flex; align-items:center; justify-content:center; }
.btns ha-icon { --mdc-icon-size:calc(var(--s)*24px); }
.btns.cl { align-items:center; } .btns.cl span { flex:0 0 calc(var(--s)*52px); } .btns.cl b { flex:1; text-align:center; }
.status { display:flex; align-items:center; height:100%; gap:calc(var(--s)*12px); }
.status.wide { justify-content:space-between; padding:0 calc(var(--s)*4px); }
.scol { display:flex; flex-direction:column; gap:calc(var(--s)*6px); }
.srow { display:flex; align-items:baseline; gap:calc(var(--s)*12px); }
.srow .f-body { color:var(--sub); }
.dots { display:flex; gap:calc(var(--s)*6px); }
.dots span { width:calc(var(--s)*6px); height:calc(var(--s)*6px); border-radius:999px; background:var(--p-track,#2E3640); }
.dots span.act { width:calc(var(--s)*18px); background:var(--p-accent); }
.abs { position:absolute; inset:0; }
.ab { position:absolute; white-space:nowrap; }
.el { overflow:hidden; text-overflow:ellipsis; }
.ab.ic { --mdc-icon-size:calc(var(--s)*var(--px)*1px); width:calc(var(--s)*var(--px)*1px); height:calc(var(--s)*var(--px)*1px); display:flex; }
.ctr { display:flex; align-items:center; justify-content:center; gap:calc(var(--s)*6px); width:100%; height:100%; }
.cimg { left:0; top:0; width:100%; height:100%; object-fit:contain; }
.cdot { display:inline-block; flex:none; width:calc(var(--s)*8px); height:calc(var(--s)*8px); border-radius:50%; }
.ab.sv { font-size:calc(var(--s)*16px); }
.ab.sv b { font-weight:600; }
.svals { display:flex; gap:calc(var(--s)*18px); align-items:center; }
.sv { display:flex; align-items:center; gap:calc(var(--s)*6px); font-size:calc(var(--s)*20px); font-weight:500; }
.sv .sub { font-size:calc(var(--s)*16px); font-weight:400; }
.r1 { display:flex; align-items:center; gap:calc(var(--s)*4px); min-width:0; }
.f-sm { font-size:calc(var(--s)*13px); line-height:1.2; font-weight:500; }
.cam { position:absolute; inset:0; display:flex; align-items:center; justify-content:center; }
.cam img { max-width:100%; max-height:100%; object-fit:contain; }
.cam .band { position:absolute; left:0; right:0; bottom:0; height:calc(var(--s)*32px); padding:0 calc(var(--s)*10px);
  display:flex; align-items:center; justify-content:space-between; background:rgba(13,16,20,.72); }
.cam .dot { width:calc(var(--s)*8px); height:calc(var(--s)*8px); border-radius:50%; background:#4CC38A; }
.hd { display:flex; align-items:center; height:100%; border-bottom:1px solid var(--p-track,#2E3640); }
.rs { position:absolute; right:0; bottom:0; width:18px; height:18px; border-radius:50%; background:var(--primary-color);
  border:2px solid #fff; cursor:nwse-resize; box-sizing:border-box; z-index:2; }
.ghost { position:absolute; box-sizing:border-box; border:2px dashed var(--primary-color); border-radius:8px;
  background:rgba(3,169,244,.15); pointer-events:none; z-index:3; }
.ghost.bad { border-color:var(--error-color, #db4437); background:rgba(219,68,55,.15); }
.hint { display:flex; align-items:center; gap:6px; font-size:12px; color:var(--secondary-text-color); margin-top:10px; }
.hint ha-icon { --mdc-icon-size:16px; }
.section { margin-bottom:8px; }
.section h3 { font-size:14px; font-weight:500; margin:18px 0 6px; color:var(--primary-text-color); }
.muted { font-size:12px; color:var(--secondary-text-color); margin:2px 0 8px; }
.emptyside { text-align:center; color:var(--secondary-text-color); padding:24px 8px; }
.emptyside ha-icon { --mdc-icon-size:40px; }
.tilehead { display:flex; align-items:center; gap:12px; margin-bottom:12px; }
.tilehead > ha-icon { --mdc-icon-size:24px; color:var(--primary-color); }
.ttitle { font-size:16px; font-weight:500; }
.iconbtn { background:none; border:0; color:var(--secondary-text-color); padding:8px; border-radius:50%; cursor:pointer; display:flex; }
.iconbtn:hover { background:rgba(127,127,127,.15); }
.iconbtn.danger, .txtbtn.danger { color:var(--error-color, #db4437); }
.btnrow { display:flex; gap:4px; margin-top:12px; flex-wrap:wrap; align-items:center; }
.txtbtn { display:flex; align-items:center; gap:4px; background:none; border:0; color:var(--primary-color); font:inherit; font-weight:500;
  font-size:14px; padding:8px 10px; border-radius:6px; cursor:pointer; }
.txtbtn:disabled { opacity:.4; cursor:default; }
.txtbtn:hover:not(:disabled) { background:rgba(127,127,127,.1); }
.keys { display:grid; grid-template-columns:repeat(5,1fr); gap:6px; margin:8px 0 4px; }
.keybtn { display:flex; flex-direction:column; align-items:center; gap:4px; background:none; border:1px solid var(--divider-color);
  border-radius:10px; padding:10px 2px; color:var(--primary-text-color); font:inherit; font-size:12px; cursor:pointer; }
.keybtn.act { border-color:var(--primary-color); background:rgba(3,169,244,.1); color:var(--primary-color); }
.scrim { position:fixed; inset:0; background:rgba(0,0,0,.45); z-index:10; }
.dlg { position:fixed; left:50%; top:50%; transform:translate(-50%,-50%); z-index:11; width:min(560px, 94vw); max-height:86vh; overflow:auto;
  background:var(--mdc-theme-surface, var(--card-background-color)); border-radius:var(--ha-dialog-border-radius, 24px);
  box-shadow:0 8px 32px rgba(0,0,0,.35); color:var(--primary-text-color); }
.dlghead { display:flex; align-items:center; padding:16px 12px 0 24px; }
.dlghead h2 { flex:1; font-size:22px; font-weight:400; margin:0; }
.dlgbody { padding:8px 24px 24px; }
.dlgbody h3 { font-size:14px; font-weight:500; margin:16px 0 2px; }
.typegrid { display:grid; grid-template-columns:repeat(auto-fill, minmax(112px, 1fr)); gap:8px; }
.typebtn { display:flex; flex-direction:column; align-items:center; gap:6px; padding:14px 6px; border:1px solid var(--divider-color);
  border-radius:12px; background:none; color:var(--primary-text-color); font:inherit; font-size:13px; cursor:pointer; }
.typebtn:hover { border-color:var(--primary-color); background:rgba(3,169,244,.08); }
.typebtn ha-icon { --mdc-icon-size:28px; color:var(--primary-color); }
.list { display:flex; flex-direction:column; gap:4px; }
.listitem { display:flex; align-items:center; gap:14px; text-align:left; background:none; border:0; border-radius:10px; padding:10px 12px;
  color:var(--primary-text-color); font:inherit; cursor:pointer; }
.listitem:hover, .listitem.act { background:rgba(127,127,127,.12); }
.listitem > div { flex:1; }
.toast { position:fixed; left:50%; bottom:24px; transform:translateX(-50%); z-index:12; max-width:min(640px, 92vw);
  background:var(--card-background-color, #333); color:var(--primary-text-color); padding:14px 20px; border-radius:8px;
  box-shadow:0 4px 16px rgba(0,0,0,.3); font-size:14px; border-left:4px solid var(--success-color, #43a047); }
.toast.warn { border-left-color:var(--warning-color, #ffa600); }
.fbform label { display:flex; flex-direction:column; gap:4px; font-size:12px; color:var(--secondary-text-color); margin-bottom:10px; }
.fbform input, .fbform select, .fbform textarea { font:inherit; font-size:14px; padding:10px; border-radius:6px; border:1px solid var(--divider-color);
  background:var(--card-background-color); color:var(--primary-text-color); }
code { font-size:12px; }
`;

if (!customElements.get("tsw-panel-editor")) customElements.define("tsw-panel-editor", TswPanelEditor);
