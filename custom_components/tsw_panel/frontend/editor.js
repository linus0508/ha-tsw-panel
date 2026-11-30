// TSW Panel – Layout-Editor (HA-Seitenleiste)  v0.2.0  2026-11-30
// Reines JavaScript (kein Build-Schritt). Spricht ueber hass.callWS mit der Integration:
// tsw_panel/list, get_config, save_config. Vorschau im Design "HA Wandpanel" (dunkel/hell).

const TYPES = [
  ["status", "Statusleiste"], ["heading", "Überschrift"], ["light", "Licht"], ["switch", "Schalter"],
  ["cover", "Rollo"], ["climate", "Klima"], ["sensor", "Sensor"], ["binary_sensor", "Kontakt/Melder"],
  ["button", "Szene/Skript/Taste"], ["page_link", "Seitenlink"], ["weather", "Wetter"],
  ["calendar", "Kalender"], ["alarm", "Alarmanlage"], ["media", "Medien"], ["alerts", "Hinweise"],
  ["lock", "Schloss"], ["select", "Auswahl"], ["slider", "Schieber"], ["timer", "Timer"], ["group", "Gruppe"],
];
const TYPE_NAME = Object.fromEntries(TYPES);
const DOMAINS = {
  light: ["light"], switch: ["switch", "input_boolean", "fan", "light"], cover: ["cover"],
  climate: ["climate"], sensor: ["sensor"], binary_sensor: ["binary_sensor"],
  button: ["scene", "script", "button", "input_button"], weather: ["weather"], calendar: ["calendar"],
  alarm: ["alarm_control_panel"], media: ["media_player"], lock: ["lock"],
  select: ["input_select", "select"], slider: ["input_number", "number"], timer: ["timer"],
  group: ["group", "light", "switch"], alerts: null,
};
const MIN_SIZE = { weather: [2, 1], calendar: [2, 1], media: [2, 1], alerts: [2, 1], select: [2, 1],
  slider: [4, 1], group: [2, 1], heading: [2, 1] };
const NO_ENTITY = ["status", "heading", "page_link", "alerts"];
const ACTIONS = [
  ["none", "Nichts"], ["screen_toggle", "Bildschirm an/aus"], ["screen_off", "Bildschirm aus"],
  ["home", "Startseite"], ["page", "Seite …"], ["page_prev", "Vorherige Seite"],
  ["page_next", "Nächste Seite"], ["info", "Infoseite"], ["service", "Aktion (Dienst) …"],
  ["reload", "Panel neu laden"],
];
const KEYS = [["power", "Power"], ["home", "Home"], ["light", "Licht"], ["up", "Pfeil hoch"], ["down", "Pfeil runter"]];
const KEY_DEFAULTS = {
  power: { tap: { action: "screen_toggle" }, hold: { action: "none" } },
  home: { tap: { action: "home" }, hold: { action: "info" } },
  light: { tap: { action: "none" }, hold: { action: "none" } },
  up: { tap: { action: "page_prev" }, hold: { action: "none" } },
  down: { tap: { action: "page_next" }, hold: { action: "none" } },
};
const THEME = {
  dark: { bg: "#0D1014", tile: "#1A1F26", text: "#ECEEF1", sub: "#9AA4B1", track: "#2E3640", on: "#F5B83D", onText: "#1C1405", accent: "#5AA9F0", alarm: "#D93D42" },
  light: { bg: "#E3E7EC", tile: "#FFFFFF", text: "#15181D", sub: "#56606C", track: "#D5DAE0", on: "#F2AE1C", onText: "#1C1405", accent: "#1F6FBF", alarm: "#C8323A" },
};

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const clone = (o) => JSON.parse(JSON.stringify(o));
const slug = (s) => (s || "seite").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
  .replace(/ß/g, "ss").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 24) || "seite";

class TswPanelEditor extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._panels = [];
    this._pid = null;
    this._cfg = null;
    this._saved = null;
    this._page = 0;
    this._sel = null;          // Kachel-ID
    this._tab = "tile";
    this._msg = "";
    this._err = [];
    this._drag = null;
  }

  set hass(h) {
    const first = !this._hass;
    this._hass = h;
    if (first) this._load();
    else if (this._cfg) this._renderPreview();   // Zustaende live in der Vorschau
  }
  set narrow(n) { this._narrow = n; }
  set panel(p) { this._panelInfo = p; }

  // ---------- Daten ----------
  async _load() {
    try {
      this._panels = await this._hass.callWS({ type: "tsw_panel/list" });
    } catch (e) {
      this._panels = [];
      this._msg = "Integration nicht erreichbar: " + (e.message || e.code || e);
    }
    if (!this._pid && this._panels.length) this._pid = this._panels[0].panel_id;
    if (this._pid) await this._loadCfg();
    this._render();
  }

  async _loadCfg() {
    const cfg = await this._hass.callWS({ type: "tsw_panel/get_config", panel_id: this._pid });
    this._cfg = clone(cfg);
    this._saved = JSON.stringify(cfg);
    this._page = Math.max(0, this._cfg.pages.findIndex((p) => p.id === this._cfg.start_page));
    this._sel = null;
    this._err = [];
  }

  get _dirty() { return this._cfg && JSON.stringify(this._cfg) !== this._saved; }
  get _grid() { return this._cfg?.grid || { cols: 8, rows: 6 }; }
  get _pg() { return this._cfg?.pages[this._page]; }
  get _tile() { return this._pg?.tiles.find((t) => t.id === this._sel); }

  async _save() {
    this._err = this._validate();
    if (this._err.length) { this._msg = ""; this._render(); return; }
    try {
      const r = await this._hass.callWS({ type: "tsw_panel/save_config", panel_id: this._pid, config: this._cfg });
      this._cfg.rev = r.rev;
      this._saved = JSON.stringify(this._cfg);
      this._msg = `Gespeichert (rev ${r.rev}) – Panel lädt das Layout sofort.`;
    } catch (e) {
      this._err = String(e.message || e).split("; ");
      this._msg = "";
    }
    this._render();
  }

  async _copyFrom(pid) {
    if (!pid || pid === this._pid) return;
    if (!confirm("Layout dieses Panels durch eine Kopie ersetzen? (Erst mit „Speichern“ wirksam)")) return;
    const other = await this._hass.callWS({ type: "tsw_panel/get_config", panel_id: pid });
    const keep = this._cfg.panel;
    this._cfg = clone(other);
    this._cfg.panel = keep;
    this._page = 0; this._sel = null;
    this._msg = "Layout kopiert – noch nicht gespeichert.";
    this._render();
  }

  // ---------- Pruefung (wie Integration, fuer sofortige Rueckmeldung) ----------
  _validate() {
    const err = [];
    const { cols, rows } = this._grid;
    const ids = new Set(this._cfg.pages.map((p) => p.id));
    if (!ids.has(this._cfg.start_page)) err.push("Startseite fehlt");
    for (const p of this._cfg.pages) {
      const used = {};
      for (const t of p.tiles) {
        const w = t.w === "full" ? cols : t.w;
        const where = `„${p.title}“, ${TYPE_NAME[t.type] || t.type}`;
        if (t.x < 0 || t.y < 0 || t.x + w > cols || t.y + t.h > rows) err.push(`${where}: außerhalb des Rasters`);
        const [mw, mh] = MIN_SIZE[t.type] || [1, 1];
        if (w < mw || t.h < mh) err.push(`${where}: mindestens ${mw}×${mh}`);
        if (!NO_ENTITY.includes(t.type) && !t.entity) err.push(`${where}: Entity fehlt`);
        if (t.type === "page_link" && !ids.has(t.page)) err.push(`${where}: Zielseite fehlt`);
        for (let x = t.x; x < t.x + w; x++) for (let y = t.y; y < t.y + t.h; y++) {
          const k = x + "," + y;
          if (used[k]) { err.push(`${where}: überlappt`); x = 99; break; }
          used[k] = t.id;
        }
      }
    }
    return err;
  }

  _overlaps(tile) {
    const { cols } = this._grid;
    const w = tile.w === "full" ? cols : tile.w;
    return this._pg.tiles.some((o) => {
      if (o.id === tile.id) return false;
      const ow = o.w === "full" ? cols : o.w;
      return tile.x < o.x + ow && o.x < tile.x + w && tile.y < o.y + o.h && o.y < tile.y + tile.h;
    });
  }

  _newId() {
    let n = 1;
    const all = new Set(this._cfg.pages.flatMap((p) => p.tiles.map((t) => t.id)));
    while (all.has("t" + n)) n++;
    return "t" + n;
  }

  // ---------- Darstellung ----------
  _render() {
    const r = this.shadowRoot;
    r.innerHTML = `<style>${CSS}</style>
      <div class="top">
        <h1>Wandpanels</h1>
        <select id="panelsel">${this._panels.map((p) =>
          `<option value="${esc(p.panel_id)}" ${p.panel_id === this._pid ? "selected" : ""}>${p.online ? "● " : "○ "}${esc(p.name || p.panel_id)}</option>`).join("")}</select>
        <span class="grow"></span>
        ${this._panels.length > 1 ? `<select id="copysel"><option value="">Layout kopieren von …</option>${this._panels
          .filter((p) => p.panel_id !== this._pid).map((p) => `<option value="${esc(p.panel_id)}">${esc(p.name || p.panel_id)}</option>`).join("")}</select>` : ""}
        <button id="reset" ${this._dirty ? "" : "disabled"}>Verwerfen</button>
        <button id="save" class="primary" ${this._dirty ? "" : "disabled"}>Speichern</button>
      </div>
      ${this._msg ? `<div class="msg">${esc(this._msg)}</div>` : ""}
      ${this._err.length ? `<div class="err"><b>Nicht gespeichert:</b><ul>${this._err.slice(0, 10).map((e) => `<li>${esc(e)}</li>`).join("")}</ul></div>` : ""}
      ${!this._cfg ? `<div class="empty">${this._panels.length ? "Lade …" : "Noch kein Panel angemeldet. Panel mit HA-Adresse und Token starten – es erscheint dann hier."}</div>` : `
      <div class="main">
        <div class="left">
          <div class="pages">${this._cfg.pages.map((p, i) =>
            `<button class="ptab ${i === this._page ? "act" : ""}" data-page="${i}">${p.id === this._cfg.start_page ? "⌂ " : ""}${esc(p.title)}</button>`).join("")}
            <button class="ptab add" id="addpage">+ Seite</button></div>
          <div class="previewwrap"><div class="preview" id="preview"></div></div>
          <div class="hint">Leeres Feld antippen = neue Kachel · Kachel ziehen = verschieben · Ecke ziehen = Größe</div>
        </div>
        <div class="right">
          <div class="tabs">${[["tile", "Kachel"], ["page", "Seite"], ["keys", "Tasten"], ["display", "Anzeige"]].map(([k, n]) =>
            `<button class="tab ${this._tab === k ? "act" : ""}" data-tab="${k}">${n}</button>`).join("")}</div>
          <div class="form" id="form">${this._form()}</div>
        </div>
      </div>`}`;
    this._wire();
    if (this._cfg) this._renderPreview();
  }

  _stateOf(eid) { return this._hass?.states?.[eid]; }

  _renderPreview() {
    const el = this.shadowRoot.getElementById("preview");
    if (!el) return;
    const th = THEME[this._cfg.theme === "light" ? "light" : "dark"];
    const { cols, rows } = this._grid;
    el.style.background = th.bg;
    el.style.setProperty("--cols", cols);
    el.style.setProperty("--rows", rows);
    let html = "";
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++)
      html += `<div class="cell" data-x="${x}" data-y="${y}" style="left:${x / cols * 100}%;top:${y / rows * 100}%;width:${100 / cols}%;height:${100 / rows}%"></div>`;
    for (const t of this._pg.tiles) {
      const w = t.w === "full" ? cols : t.w;
      const st = this._stateOf(t.entity);
      const on = st && ["on", "open", "playing", "unlocked", "active"].includes(st.state) && !["sensor", "cover", "climate", "weather"].includes(t.type);
      const transparent = ["status", "heading"].includes(t.type);
      const link = t.type === "page_link";
      const bg = transparent || link ? "transparent" : on ? th.on : th.tile;
      const fg = on ? th.onText : th.text;
      let label = t.label || (st?.attributes?.friendly_name) || (link ? this._cfg.pages.find((p) => p.id === t.page)?.title : "") || "";
      let value = "";
      if (t.type === "status") { label = t.title === null ? "" : (typeof t.title === "string" && t.title !== "page" ? t.title : this._pg.title); value = "12:34"; }
      else if (t.type === "heading") value = "";
      else if (st) value = st.state + (st.attributes?.unit_of_measurement ? " " + st.attributes.unit_of_measurement : "");
      else if (t.entity) value = "(Entity unbekannt)";
      const bad = this._overlaps(t) || t.x + w > cols || t.y + t.h > rows;
      html += `<div class="tile ${t.id === this._sel ? "sel" : ""} ${bad ? "bad" : ""}" data-id="${esc(t.id)}"
        style="left:calc(${t.x / cols * 100}% + 2px);top:calc(${t.y / rows * 100}% + 2px);width:calc(${w / cols * 100}% - 4px);height:calc(${t.h / rows * 100}% - 4px);
        background:${bg};color:${fg};${link ? `border:2px solid ${th.accent};` : ""}">
        <div class="tt">${esc(TYPE_NAME[t.type] || t.type)}${t.icon ? " · " + esc(t.icon.replace("mdi:", "")) : ""}</div>
        <div class="tl">${esc(label)}</div><div class="tv" style="color:${on ? th.onText : th.sub}">${esc(value)}</div>
        <div class="rs" data-resize="${esc(t.id)}"></div></div>`;
    }
    el.innerHTML = html;
  }

  _entityOptions(type) {
    const doms = DOMAINS[type];
    const ids = Object.keys(this._hass?.states || {}).filter((e) => !doms || doms.includes(e.split(".")[0])).sort();
    return ids.map((e) => `<option value="${esc(e)}">${esc(this._hass.states[e].attributes?.friendly_name || "")}</option>`).join("");
  }

  _actionEditor(path, a, allowDefault) {
    a = a || (allowDefault ? null : { action: "none" });
    const cur = a ? a.action : "";
    return `<div class="act" data-path="${path}">
      <select data-k="action">${allowDefault ? `<option value="" ${!a ? "selected" : ""}>Standard</option>` : ""}
        ${ACTIONS.map(([k, n]) => `<option value="${k}" ${k === cur ? "selected" : ""}>${n}</option>`).join("")}</select>
      ${cur === "page" ? `<select data-k="page">${this._cfg.pages.map((p) => `<option value="${esc(p.id)}" ${p.id === a.page ? "selected" : ""}>${esc(p.title)}</option>`).join("")}</select>` : ""}
      ${cur === "service" ? `<input data-k="service" placeholder="z. B. light.toggle" value="${esc(a.service || "")}">
        <input data-k="entity_id" list="dl-all" placeholder="Ziel-Entity" value="${esc(a.target?.entity_id || "")}">
        <input data-k="data" placeholder='Daten (JSON), z. B. {"brightness_pct":50}' value="${esc(a.data ? JSON.stringify(a.data) : "")}">` : ""}
    </div>`;
  }

  _form() {
    const c = this._cfg;
    if (this._tab === "tile") {
      const t = this._tile;
      if (!t) return `<p class="muted">Kachel in der Vorschau anklicken oder ein leeres Feld antippen, um eine neue anzulegen.</p>`;
      const needsEnt = !NO_ENTITY.includes(t.type);
      return `
        <label>Typ<select data-f="type">${TYPES.map(([k, n]) => `<option value="${k}" ${k === t.type ? "selected" : ""}>${n}</option>`).join("")}</select></label>
        ${needsEnt ? `<label>Entity<input data-f="entity" list="dl-ent" value="${esc(t.entity || "")}" placeholder="z. B. light.flur"></label>
          <datalist id="dl-ent">${this._entityOptions(t.type)}</datalist>` : ""}
        ${t.type === "alerts" ? `<label>Entities (eine je Zeile)<textarea data-f="entities" rows="4">${esc((t.entities || []).join("\n"))}</textarea></label>` : ""}
        ${t.type === "page_link" ? `<label>Zielseite<select data-f="page">${c.pages.map((p) => `<option value="${esc(p.id)}" ${p.id === t.page ? "selected" : ""}>${esc(p.title)}</option>`).join("")}</select></label>` : ""}
        ${t.type === "status" ? `<label>Titel<select data-f="title">
            <option value="page" ${t.title === undefined || t.title === "page" ? "selected" : ""}>Seitenname</option>
            <option value="__none" ${t.title === null ? "selected" : ""}>keiner</option>
            <option value="__custom" ${typeof t.title === "string" && t.title !== "page" ? "selected" : ""}>eigener Text …</option></select></label>
            ${typeof t.title === "string" && t.title !== "page" ? `<label>Text<input data-f="title_text" value="${esc(t.title)}"></label>` : ""}` : ""}
        <label>Beschriftung<input data-f="label" value="${esc(t.label || "")}" placeholder="Standard: Name aus HA"></label>
        <label>Icon<input data-f="icon" value="${esc(t.icon || "")}" placeholder="z. B. mdi:lightbulb (Standard aus HA)"></label>
        <div class="row4">
          <label>Spalte<input type="number" data-f="x" min="0" max="${this._grid.cols - 1}" value="${t.x}"></label>
          <label>Zeile<input type="number" data-f="y" min="0" max="${this._grid.rows - 1}" value="${t.y}"></label>
          <label>Breite<input type="number" data-f="w" min="1" max="${this._grid.cols}" value="${t.w === "full" ? this._grid.cols : t.w}"></label>
          <label>Höhe<input type="number" data-f="h" min="1" max="${this._grid.rows}" value="${t.h}"></label>
        </div>
        <h3>Tippen</h3>${this._actionEditor("tile.tap", t.tap, true)}
        <h3>Halten</h3>${this._actionEditor("tile.hold", t.hold, true)}
        <p class="muted">„Standard“: Schalten/Licht umschalten, Rollo/Klima öffnen die Detailseite, Halten bei Licht/Rollo/Klima = Detailseite.</p>
        <div class="btnrow"><button id="dup">Duplizieren</button><button id="del" class="danger">Kachel löschen</button></div>
        <datalist id="dl-all">${this._entityOptions("alerts")}</datalist>`;
    }
    if (this._tab === "page") {
      const p = this._pg;
      return `
        <label>Seitenname<input data-p="title" value="${esc(p.title)}"></label>
        <label class="chk"><input type="checkbox" data-p="start" ${c.start_page === p.id ? "checked" : ""}> Startseite (Home-Taste)</label>
        <div class="btnrow">
          <button id="pleft" ${this._page === 0 ? "disabled" : ""}>◀ nach links</button>
          <button id="pright" ${this._page === c.pages.length - 1 ? "disabled" : ""}>nach rechts ▶</button>
        </div>
        <div class="btnrow"><button id="pstatus">Statusleiste oben einfügen</button></div>
        <div class="btnrow"><button id="pdel" class="danger" ${c.pages.length < 2 ? "disabled" : ""}>Seite löschen</button></div>
        <p class="muted">ID: ${esc(p.id)} · ${p.tiles.length} Kacheln</p>`;
    }
    if (this._tab === "keys") {
      const sk = c.softkeys || {};
      return `<p class="muted">Jeder Druck geht zusätzlich als Ereignis <code>tsw_panel_key</code> an HA (Gerätetrigger „Taste … kurz/lang“).</p>` +
        KEYS.map(([k, n]) => `<h3>${n}</h3>
          <div class="keyrow"><span>tippen</span>${this._actionEditor(`key.${k}.tap`, sk[k]?.tap || KEY_DEFAULTS[k].tap, false)}</div>
          <div class="keyrow"><span>halten</span>${this._actionEditor(`key.${k}.hold`, sk[k]?.hold || KEY_DEFAULTS[k].hold, false)}</div>`).join("") +
        `<datalist id="dl-all">${this._entityOptions("alerts")}</datalist>`;
    }
    // Anzeige
    const d = c.display || {};
    const ss = c.screensaver || {};
    const slots = ss.slots || [];
    return `
      <label>Name des Panels<input data-d="name" value="${esc(c.panel?.name || "")}"></label>
      <label>Farbschema<select data-d="theme"><option value="dark" ${c.theme !== "light" ? "selected" : ""}>Dunkel</option>
        <option value="light" ${c.theme === "light" ? "selected" : ""}>Hell</option></select></label>
      <div class="row4">
        <label>Helligkeit<input type="number" min="1" max="255" data-d="brightness" value="${d.brightness ?? 180}"></label>
        <label>gedimmt<input type="number" min="0" max="255" data-d="dim_brightness" value="${d.dim_brightness ?? 20}"></label>
        <label>dimmen nach s<input type="number" min="0" data-d="dim_after_s" value="${d.dim_after_s ?? 60}"></label>
        <label>aus nach s<input type="number" min="0" data-d="off_after_s" value="${d.off_after_s ?? 600}"></label>
      </div>
      <p class="muted">0 s = nie. Im gedimmten Zustand zeigt das Panel den Bildschirmschoner.</p>
      <h3>Bildschirmschoner</h3>
      <label class="chk"><input type="checkbox" data-s="show_date" ${ss.show_date !== false ? "checked" : ""}> Datum anzeigen</label>
      ${[0, 1].map((i) => `<div class="row3">
        <label>Wert ${i + 1}<input data-slot="${i}" data-k="entity" list="dl-sens" value="${esc(slots[i]?.entity || "")}" placeholder="z. B. sensor.aussen"></label>
        <label>Icon<input data-slot="${i}" data-k="icon" value="${esc(slots[i]?.icon || "")}" placeholder="mdi:thermometer"></label>
        <label>Zusatz<input data-slot="${i}" data-k="suffix" value="${esc(slots[i]?.suffix || "")}" placeholder="außen"></label></div>`).join("")}
      <label>Meldungen (nur sichtbar, wenn aktiv; eine Entity je Zeile)<textarea data-s="alerts" rows="4">${esc((ss.alerts || []).join("\n"))}</textarea></label>
      <datalist id="dl-sens">${this._entityOptions("sensor")}</datalist>`;
  }

  // ---------- Ereignisse ----------
  _wire() {
    const r = this.shadowRoot;
    const $ = (id) => r.getElementById(id);
    $("panelsel")?.addEventListener("change", async (e) => {
      if (this._dirty && !confirm("Ungespeicherte Änderungen verwerfen?")) { e.target.value = this._pid; return; }
      this._pid = e.target.value; this._msg = ""; await this._loadCfg(); this._render();
    });
    $("copysel")?.addEventListener("change", (e) => this._copyFrom(e.target.value));
    $("save")?.addEventListener("click", () => this._save());
    $("reset")?.addEventListener("click", () => { this._cfg = JSON.parse(this._saved); this._sel = null; this._err = []; this._msg = ""; this._page = Math.min(this._page, this._cfg.pages.length - 1); this._render(); });
    r.querySelectorAll("[data-page]").forEach((b) => b.addEventListener("click", () => { this._page = +b.dataset.page; this._sel = null; this._render(); }));
    r.querySelectorAll("[data-tab]").forEach((b) => b.addEventListener("click", () => { this._tab = b.dataset.tab; this._render(); }));
    $("addpage")?.addEventListener("click", () => this._addPage());
    const pv = $("preview");
    if (pv) {
      pv.addEventListener("pointerdown", (e) => this._down(e));
      pv.addEventListener("pointermove", (e) => this._move(e));
      pv.addEventListener("pointerup", (e) => this._up(e));
    }
    const form = $("form");
    if (form) {
      form.addEventListener("change", (e) => this._formChange(e));
      form.addEventListener("click", (e) => this._formClick(e));
    }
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
    const rs = e.target.closest("[data-resize]");
    const tl = e.target.closest(".tile");
    const c = this._cellAt(e);
    if (rs || tl) {
      const t = this._pg.tiles.find((x) => x.id === (rs ? rs.dataset.resize : tl.dataset.id));
      this._sel = t.id;
      this._tab = "tile";
      if (t.w === "full") t.w = this._grid.cols;
      this._drag = { id: t.id, mode: rs ? "size" : "move", sx: c.x, sy: c.y, ox: t.x, oy: t.y, ow: t.w, oh: t.h, moved: false };
      try { e.target.setPointerCapture?.(e.pointerId); } catch { /* synthetische Ereignisse */ }
      this._renderPreview();
      return;
    }
    // leeres Feld: neue Kachel 1x1
    const id = this._newId();
    const t = { id, type: "sensor", entity: "", x: c.x, y: c.y, w: 1, h: 1 };
    this._pg.tiles.push(t);
    this._sel = id;
    this._tab = "tile";
    this._render();
  }

  _move(e) {
    const d = this._drag;
    if (!d) return;
    const c = this._cellAt(e);
    const t = this._pg.tiles.find((x) => x.id === d.id);
    const { cols, rows } = this._grid;
    if (d.mode === "move") {
      t.x = Math.max(0, Math.min(cols - t.w, d.ox + c.x - d.sx));
      t.y = Math.max(0, Math.min(rows - t.h, d.oy + c.y - d.sy));
    } else {
      t.w = Math.max(1, Math.min(cols - t.x, d.ow + c.x - d.sx));
      t.h = Math.max(1, Math.min(rows - t.y, d.oh + c.y - d.sy));
    }
    if (t.x !== d.ox || t.y !== d.oy || t.w !== d.ow || t.h !== d.oh) d.moved = true;
    this._renderPreview();
  }

  _up() {
    if (!this._drag) return;
    this._drag = null;
    this._render();
  }

  _addPage() {
    const title = prompt("Name der neuen Seite", "Neue Seite");
    if (!title) return;
    let id = slug(title), n = 2;
    while (this._cfg.pages.some((p) => p.id === id)) id = slug(title) + "_" + n++;
    const cols = this._grid.cols;
    this._cfg.pages.push({ id, title, tiles: [{ id: this._newId(), type: "status", x: 0, y: 0, w: cols, h: 1 }] });
    this._page = this._cfg.pages.length - 1;
    this._sel = null;
    this._tab = "page";
    this._render();
  }

  _setAction(path, el) {
    const box = el.closest(".act");
    const get = (k) => box.querySelector(`[data-k="${k}"]`)?.value ?? "";
    const action = get("action");
    let a = null;
    if (action) {
      a = { action };
      if (action === "page") a.page = get("page") || this._cfg.pages[0].id;
      if (action === "service") {
        a.service = get("service").trim();
        const ent = get("entity_id").trim();
        if (ent) a.target = { entity_id: ent };
        const data = get("data").trim();
        if (data) { try { a.data = JSON.parse(data); } catch { alert("Daten sind kein gültiges JSON – ignoriert."); } }
      }
    }
    const [scope, ...rest] = path.split(".");
    if (scope === "tile") {
      const t = this._tile;
      if (a) t[rest[0]] = a; else delete t[rest[0]];
    } else {
      const sk = this._cfg.softkeys = this._cfg.softkeys || clone(KEY_DEFAULTS);
      sk[rest[0]] = sk[rest[0]] || clone(KEY_DEFAULTS[rest[0]]);
      sk[rest[0]][rest[1]] = a || { action: "none" };
    }
  }

  _formChange(e) {
    const el = e.target;
    const c = this._cfg;
    const act = el.closest(".act");
    if (act) { this._setAction(act.dataset.path, el); this._render(); return; }
    if (el.dataset.f) {
      const t = this._tile, f = el.dataset.f, v = el.value;
      if (["x", "y", "w", "h"].includes(f)) t[f] = Math.max(f === "w" || f === "h" ? 1 : 0, parseInt(v, 10) || 0);
      else if (f === "entities") t.entities = v.split(/[\s,]+/).filter(Boolean);
      else if (f === "title") { if (v === "page") delete t.title; else if (v === "__none") t.title = null; else t.title = t.title && t.title !== "page" ? t.title : "Titel"; }
      else if (f === "title_text") t.title = v;
      else if (f === "type") {
        t.type = v;
        const [mw, mh] = MIN_SIZE[v] || [1, 1];
        t.w = Math.max(t.w === "full" ? this._grid.cols : t.w, mw); t.h = Math.max(t.h, mh);
        if (v === "page_link" && !t.page) t.page = c.pages.find((p) => p !== this._pg)?.id || c.pages[0].id;
        if (NO_ENTITY.includes(v)) delete t.entity;
        if (v === "status") { t.x = 0; t.w = this._grid.cols; t.h = 1; }
      } else if (v === "") delete t[f];
      else t[f] = v.trim();
    } else if (el.dataset.p) {
      if (el.dataset.p === "title") this._pg.title = el.value;
      if (el.dataset.p === "start" && el.checked) c.start_page = this._pg.id;
    } else if (el.dataset.d) {
      const k = el.dataset.d;
      if (k === "name") { c.panel = c.panel || {}; c.panel.name = el.value; }
      else if (k === "theme") c.theme = el.value;
      else { c.display = c.display || {}; c.display[k] = parseInt(el.value, 10) || 0; }
    } else if (el.dataset.s) {
      c.screensaver = c.screensaver || { show_date: true, slots: [], alerts: [] };
      if (el.dataset.s === "show_date") c.screensaver.show_date = el.checked;
      if (el.dataset.s === "alerts") c.screensaver.alerts = el.value.split(/[\s,]+/).filter(Boolean);
    } else if (el.dataset.slot !== undefined) {
      c.screensaver = c.screensaver || { show_date: true, slots: [], alerts: [] };
      const sl = c.screensaver.slots = c.screensaver.slots || [];
      const i = +el.dataset.slot;
      sl[i] = sl[i] || {};
      if (el.value.trim()) sl[i][el.dataset.k] = el.value.trim(); else delete sl[i][el.dataset.k];
      c.screensaver.slots = sl.filter((s) => s && s.entity);
    }
    this._err = [];
    this._render();
  }

  _formClick(e) {
    const id = e.target.id;
    const c = this._cfg;
    if (id === "del") { this._pg.tiles = this._pg.tiles.filter((t) => t.id !== this._sel); this._sel = null; }
    else if (id === "dup") {
      const t = clone(this._tile); t.id = this._newId();
      const { cols, rows } = this._grid;
      outer: for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
        t.x = x; t.y = y;
        if (x + t.w <= cols && y + t.h <= rows && !this._overlaps(t)) break outer;
      }
      this._pg.tiles.push(t); this._sel = t.id;
    } else if (id === "pdel") {
      if (!confirm(`Seite „${this._pg.title}“ löschen?`)) return;
      const gone = this._pg.id;
      c.pages.splice(this._page, 1);
      if (c.start_page === gone) c.start_page = c.pages[0].id;
      this._page = Math.max(0, this._page - 1);
    } else if (id === "pleft" || id === "pright") {
      const j = this._page + (id === "pleft" ? -1 : 1);
      [c.pages[this._page], c.pages[j]] = [c.pages[j], c.pages[this._page]];
      this._page = j;
    } else if (id === "pstatus") {
      const cols = this._grid.cols;
      if (this._pg.tiles.some((t) => t.y === 0)) { alert("Zeile 1 ist belegt – erst Kacheln verschieben."); return; }
      this._pg.tiles.push({ id: this._newId(), type: "status", x: 0, y: 0, w: cols, h: 1 });
    } else return;
    this._render();
  }
}

const CSS = `
:host { display:block; height:100%; background:var(--primary-background-color); color:var(--primary-text-color);
  font-family:var(--paper-font-body1_-_font-family, Roboto, sans-serif); overflow:auto; }
.top { display:flex; align-items:center; gap:10px; padding:8px 16px; background:var(--app-header-background-color, var(--primary-color));
  color:var(--app-header-text-color, #fff); position:sticky; top:0; z-index:2; flex-wrap:wrap; }
.top h1 { font-size:20px; font-weight:400; margin:0 8px 0 0; }
.top select { max-width:260px; }
.grow { flex:1; }
button { font:inherit; padding:6px 14px; border-radius:6px; border:1px solid var(--divider-color, #ccc);
  background:var(--card-background-color, #fff); color:var(--primary-text-color); cursor:pointer; }
button:disabled { opacity:.45; cursor:default; }
button.primary { background:var(--primary-color); color:var(--text-primary-color, #fff); border-color:transparent; }
button.danger { color:var(--error-color, #c00); }
select, input, textarea { font:inherit; padding:6px 8px; border-radius:6px; border:1px solid var(--divider-color, #ccc);
  background:var(--card-background-color, #fff); color:var(--primary-text-color); box-sizing:border-box; }
.msg { margin:12px 16px 0; padding:10px 14px; border-radius:8px; background:var(--success-color, #2e7d32); color:#fff; }
.err { margin:12px 16px 0; padding:10px 14px; border-radius:8px; background:var(--error-color, #c62828); color:#fff; }
.err ul { margin:4px 0 0 18px; padding:0; }
.empty { padding:40px 16px; color:var(--secondary-text-color); }
.main { display:flex; gap:16px; padding:16px; align-items:flex-start; flex-wrap:wrap; }
.left { flex:1 1 560px; min-width:320px; }
.right { flex:0 1 380px; min-width:300px; background:var(--card-background-color, #fff); border-radius:12px; padding:12px;
  box-shadow:var(--ha-card-box-shadow, 0 1px 3px rgba(0,0,0,.2)); }
.pages { display:flex; gap:6px; flex-wrap:wrap; margin-bottom:8px; }
.ptab.act, .tab.act { background:var(--primary-color); color:var(--text-primary-color, #fff); border-color:transparent; }
.ptab.add { border-style:dashed; }
.previewwrap { width:100%; max-width:960px; }
.preview { position:relative; width:100%; aspect-ratio:800/480; border-radius:10px; overflow:hidden; user-select:none; touch-action:none;
  font-family:Inter, Roboto, sans-serif; }
.cell { position:absolute; box-sizing:border-box; border:1px dashed rgba(127,127,127,.18); }
.cell:hover { background:rgba(127,127,127,.12); }
.tile { position:absolute; box-sizing:border-box; border-radius:8px; padding:6px 8px; overflow:hidden; cursor:grab; font-size:12px; }
.tile.sel { outline:3px solid #5AA9F0; outline-offset:-1px; z-index:1; }
.tile.bad { outline:3px solid #D93D42; }
.tt { font-size:10px; opacity:.6; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.tl { font-weight:600; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.tv { white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.rs { position:absolute; right:0; bottom:0; width:14px; height:14px; cursor:nwse-resize;
  background:linear-gradient(135deg, transparent 50%, rgba(127,127,127,.7) 50%); }
.hint { font-size:12px; color:var(--secondary-text-color); margin-top:6px; }
.tabs { display:flex; gap:6px; margin-bottom:10px; flex-wrap:wrap; }
.form label { display:flex; flex-direction:column; gap:3px; font-size:13px; color:var(--secondary-text-color); margin-bottom:10px; }
.form label.chk { flex-direction:row; align-items:center; gap:8px; color:var(--primary-text-color); }
.form input, .form select, .form textarea { width:100%; color:var(--primary-text-color); }
.form input[type=checkbox] { width:auto; }
.row4 { display:grid; grid-template-columns:repeat(4,1fr); gap:8px; }
.row3 { display:grid; grid-template-columns:2fr 1.3fr 1fr; gap:8px; }
.form h3 { font-size:14px; margin:12px 0 6px; }
.act { display:flex; flex-direction:column; gap:6px; margin-bottom:8px; }
.keyrow { display:grid; grid-template-columns:56px 1fr; gap:8px; align-items:start; }
.keyrow span { font-size:13px; color:var(--secondary-text-color); padding-top:8px; }
.btnrow { display:flex; gap:8px; margin:10px 0; flex-wrap:wrap; }
.muted { font-size:12px; color:var(--secondary-text-color); }
code { font-size:12px; }
`;

customElements.define("tsw-panel-editor", TswPanelEditor);
