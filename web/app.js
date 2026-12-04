// The page: presets, sliders built from controls.js, two pictures, and the Hit button.
// Sound plays only when the person at the page hits or lets a slider go.

(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const token = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const px = (name) => parseFloat(token(name));

  const INK = {
    accent: token("--accent"),
    hover: token("--accent-hover"),
    panel: token("--panel-bg"),
    grid: token("--border"),
    text: token("--text"),
    dim: token("--text-dim"),
  };
  const UNIT = px("--unit");
  const LABEL_PX = px("--text-xs");
  const FONT = `${token("--weight-normal")} ${token("--text-xs")} ${token("--font-ui")}`;
  const LINE = px("--plot-line");
  const DOT = px("--plot-dot") / 2;

  // A render slower than this waits for the slider to be let go.
  const LIVE_MS = 30;

  // The old hit fades over this long when a new one starts.
  const CUT_S = 0.004;

  // A pointer coming up and the change event that follows it count as one let-go.
  const LET_GO_MS = 60;

  const PITCH_LOW = 20, PITCH_HIGH = 20000;
  const PITCH_LINES = [50, 100, 200, 500, 1000, 2000, 5000, 10000];
  const PITCH_LABELS = { 100: "100 Hz", 1000: "1 kHz", 10000: "10 kHz" };
  const LOUD_FLOOR = -60, LOUD_LINES = [0, -20, -40, -60];
  const RING_LOW = 0.001, RING_HIGH = 20, RING_LINES = [0.01, 0.1, 1, 10];
  const POINT_REACH = 3 * UNIT;

  // A partials picture shorter than this drops its titles and names the units on the scale.
  const SHORT_BELOW = 200;

  const state = Object.assign({}, Synth.DEFAULTS, { material: 0 });
  let materialByHand = false;
  let loaded = null;
  let result = null;
  let rendered = "";
  let renderMs = 0;
  let letGoAt = 0;
  let pointed = null;
  let waveAt = null;
  let marks = [];
  let columns = null;

  const sliders = new Map();
  const waveInputs = [];
  const presetButtons = new Map();

  // ── Words ────────────────────────────────────────────────────────────────

  const minus = (text) => text.replace("-", "−");

  function valueText(c, v) {
    if (c.id === "material" && materialByHand) return "set by hand";
    return minus(v.toFixed(c.digits)) + (c.unit ? " " + c.unit : "");
  }

  function timeText(s) {
    if (s >= 1) return s.toFixed(2) + " s";
    const ms = s * 1000;
    return ms.toFixed(ms < 10 ? 2 : ms < 100 ? 1 : 0) + " ms";
  }

  const pitchText = (hz) => hz.toFixed(hz < 100 ? 1 : 0) + " Hz";

  function loudText(q, top) {
    if (!q.heard) return "not played";
    const a = Math.abs(q.a);
    if (a === 0 || top === 0) return "silent";
    return minus((20 * Math.log10(a / top)).toFixed(1)) + " dB";
  }

  const nameText = (q) => q.n + (q.twin ? " twin" : "");

  const topOf = (parts) => Math.max(0, ...parts.filter((q) => q.heard).map((q) => Math.abs(q.a)));

  // ── Sliders ──────────────────────────────────────────────────────────────

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text) node.textContent = text;
    return node;
  }

  function buildControl(c) {
    const box = el("div", "control");
    const top = el("div", "control-top");
    const label = el("label", "", c.label);
    label.htmlFor = "slider-" + c.id;
    const value = el("span", "control-value");
    top.append(label, value);

    const input = el("input");
    input.type = "range";
    input.id = "slider-" + c.id;
    input.min = c.whole ? c.min : 0;
    input.max = c.whole ? c.max : Controls.STEPS;
    input.step = 1;

    input.addEventListener("input", () => {
      const v = c.whole ? Number(input.value) : Controls.toValue(c, input.value / Controls.STEPS);
      setValue(c.id, v);
      loaded = null;
      showValues();
      whileDragging();
    });
    input.addEventListener("change", letGo);
    input.addEventListener("pointerup", letGo);

    box.append(top, input, el("p", "support", c.about));
    sliders.set(c.id, { c, input, value, box });
    return box;
  }

  function buildWaves(waves) {
    const box = el("div", "control");
    box.setAttribute("role", "radiogroup");
    box.setAttribute("aria-label", "Wave shape");
    const top = el("div", "control-top");
    top.append(el("span", "control-name", "Wave shape"));
    const row = el("div", "waves");
    for (const wave of waves) {
      const choice = el("label", "wave-choice");
      const input = el("input");
      input.type = "radio";
      input.name = "wave";
      input.value = wave.id;
      input.addEventListener("change", () => {
        state.wave = wave.id;
        loaded = null;
        refresh($("hit-on-release").checked);
      });
      choice.append(input, el("span", "", wave.label));
      row.append(choice);
      waveInputs.push(input);
    }
    box.append(top, row, el("p", "support", "The wave each partial is built from."));
    return box;
  }

  function buildGroups() {
    for (const g of Controls.GROUPS) {
      const section = el("section", "group");
      const head = el("div", "group-head");
      head.append(el("h2", "", g.title), el("p", "support", g.about));
      section.append(head);
      for (const c of g.controls) section.append(buildControl(c));
      if (g.waves) section.append(buildWaves(g.waves));
      for (const c of g.waveControls || []) section.append(buildControl(c));
      $("groups").append(section);
    }
  }

  function buildPresets() {
    for (const preset of Presets.PRESETS) {
      const button = el("button", "button", preset.name);
      button.type = "button";
      button.addEventListener("click", () => {
        Object.assign(state, Presets.settingsOf(preset));
        materialByHand = Presets.byHand(preset);
        loaded = preset;
        refresh($("hit-on-release").checked);
      });
      presetButtons.set(preset, button);
      $("presets").append(button);
    }
  }

  // The wood to metal slider owns the two ring times until one is moved by hand.
  function setValue(id, v) {
    state[id] = v;
    if (id === "material") {
      Object.assign(state, Synth.materialToRing(v / 100));
      materialByHand = false;
    } else if (id === "ringLow" || id === "ringHigh") {
      materialByHand = true;
    }
  }

  function showValues() {
    for (const { c, input, value, box } of sliders.values()) {
      const off = Boolean(c.onlyFor) && state.wave !== c.onlyFor;
      input.disabled = off;
      box.classList.toggle("off", off);
      const v = state[c.id];
      const at = String(c.whole ? v : Math.round(Controls.toTravel(c, v) * Controls.STEPS));
      if (input.value !== at) input.value = at;
      value.textContent = valueText(c, v);
      input.setAttribute("aria-valuetext", value.textContent);
    }
    for (const input of waveInputs) input.checked = input.value === state.wave;
    for (const [preset, button] of presetButtons) button.setAttribute("aria-pressed", String(preset === loaded));
  }

  // ── Drawing ──────────────────────────────────────────────────────────────

  function fit(canvas) {
    const box = canvas.getBoundingClientRect();
    const scale = window.devicePixelRatio || 1;
    canvas.width = Math.round(box.width * scale);
    canvas.height = Math.round(box.height * scale);
    const g = canvas.getContext("2d");
    g.setTransform(scale, 0, 0, scale, 0, 0);
    g.font = FONT;
    g.textBaseline = "middle";
    return { g, w: box.width, h: box.height };
  }

  function gridLine(g, x0, y0, x1, y1) {
    g.strokeStyle = INK.grid;
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(x0, y0);
    g.lineTo(x1, y1);
    g.stroke();
  }

  const LEFT = 11 * UNIT, RIGHT = 3 * UNIT, ROW = Math.round(LABEL_PX * 1.6);

  function drawPartials(parts) {
    const { g, w, h } = fit($("partials"));
    const right = w - RIGHT;
    const span = Math.log10(PITCH_HIGH / PITCH_LOW);
    const xOf = (hz) => LEFT + (right - LEFT) * Math.log10(hz / PITCH_LOW) / span;

    // Two charts share the pitch axis. Each has a title row above its plot, unless the picture is short.
    const short = h < SHORT_BELOW;
    const HEAD = short ? ROW / 2 : 1.5 * ROW;
    const GAP = short ? ROW / 2 : 2 * UNIT;
    const plotH = (h - 2 * HEAD - ROW - GAP) / 2;
    const loud = { top: HEAD, bottom: HEAD + plotH };
    const ring = { top: loud.bottom + GAP + HEAD, bottom: h - ROW };

    const loudY = (db) => loud.bottom - (loud.bottom - loud.top) * (Math.max(db, LOUD_FLOOR) - LOUD_FLOOR) / -LOUD_FLOOR;
    const ringSpan = Math.log10(RING_HIGH / RING_LOW);
    const ringY = (s) => ring.bottom - (ring.bottom - ring.top)
      * Math.log10(Math.min(RING_HIGH, Math.max(RING_LOW, s)) / RING_LOW) / ringSpan;

    g.fillStyle = INK.dim;
    if (!short) {
      g.textAlign = "left";
      g.fillText("Loudness (dB)", 0, ROW / 2);
      g.fillText("Ring time (s)", 0, ring.top - HEAD + ROW / 2);
    }

    const loudWords = short ? { 0: "0 dB", [LOUD_FLOOR]: String(LOUD_FLOOR) } : Object.fromEntries(LOUD_LINES.map((db) => [db, String(db)]));
    const ringWords = short ? { 10: "10 s", 0.01: "0.01 s" } : Object.fromEntries(RING_LINES.map((s) => [s, String(s)]));
    g.textAlign = "right";
    for (const db of LOUD_LINES) {
      gridLine(g, LEFT, loudY(db), right, loudY(db));
      if (db in loudWords) g.fillText(minus(loudWords[db]), LEFT - 2 * UNIT, loudY(db));
    }
    for (const s of RING_LINES) {
      gridLine(g, LEFT, ringY(s), right, ringY(s));
      if (s in ringWords) g.fillText(ringWords[s], LEFT - 2 * UNIT, ringY(s));
    }
    gridLine(g, LEFT, ring.bottom, right, ring.bottom);

    g.textAlign = "center";
    for (const hz of PITCH_LINES) {
      gridLine(g, xOf(hz), loud.top, xOf(hz), loud.bottom);
      gridLine(g, xOf(hz), ring.top, xOf(hz), ring.bottom);
      if (PITCH_LABELS[hz]) g.fillText(PITCH_LABELS[hz], xOf(hz), h - ROW / 2);
    }

    const top = topOf(parts);
    marks = [];
    for (const q of parts) {
      if (!q.heard || q.f < PITCH_LOW || q.f > PITCH_HIGH) continue;
      const a = Math.abs(q.a);
      const db = a > 0 && top > 0 ? 20 * Math.log10(a / top) : -Infinity;
      marks.push({ q, x: xOf(q.f), loudY: loudY(db), ringY: ringY(q.t60) });
    }
    for (const m of marks) {
      const ink = m.q === pointed ? INK.text : INK.accent;
      for (const [base, y] of [[loud.bottom, m.loudY], [ring.bottom, m.ringY]]) {
        g.strokeStyle = ink;
        g.lineWidth = LINE;
        g.beginPath();
        g.moveTo(m.x, base);
        g.lineTo(m.x, y);
        g.stroke();
        g.beginPath();
        g.arc(m.x, y, DOT, 0, 2 * Math.PI);
        g.fillStyle = ink;
        g.fill();
        g.strokeStyle = INK.panel;
        g.stroke();
      }
    }
  }

  function buildColumns(samples, width) {
    const n = Math.max(1, Math.floor(width));
    const low = new Float32Array(n), high = new Float32Array(n);
    for (let x = 0; x < n; x++) {
      const from = Math.floor(x * samples.length / n);
      const to = Math.max(from + 1, Math.floor((x + 1) * samples.length / n));
      let lo = Infinity, hi = -Infinity;
      for (let i = from; i < to && i < samples.length; i++) {
        if (samples[i] < lo) lo = samples[i];
        if (samples[i] > hi) hi = samples[i];
      }
      low[x] = lo;
      high[x] = hi;
    }
    return { low, high };
  }

  // A round step that gives about five marks along the time axis.
  function timeStep(seconds) {
    const rough = seconds / 5;
    const power = 10 ** Math.floor(Math.log10(rough));
    const lead = rough / power;
    return (lead < 1.5 ? 1 : lead < 3.5 ? 2 : lead < 7.5 ? 5 : 10) * power;
  }

  function drawWave() {
    const { g, w, h } = fit($("wave"));
    const right = w - RIGHT;
    const top = ROW / 2, bottom = h - ROW;
    const mid = (top + bottom) / 2;
    const yOf = (v) => mid - v * (bottom - top) / 2;
    const plotW = right - LEFT;
    columns = { ...buildColumns(result.samples, plotW), left: LEFT, width: plotW };

    g.fillStyle = INK.dim;
    g.textAlign = "right";
    for (const v of [1, 0, -1]) {
      gridLine(g, LEFT, yOf(v), right, yOf(v));
      g.fillText(minus(String(v)), LEFT - 2 * UNIT, yOf(v));
    }

    const step = timeStep(result.seconds);
    const inMs = result.seconds < 1;
    g.textAlign = "center";
    for (let t = 0; t <= result.seconds; t += step) {
      const x = LEFT + plotW * t / result.seconds;
      gridLine(g, x, top, x, bottom);
      const label = inMs ? Math.round(t * 1000) + " ms" : Number(t.toFixed(2)) + " s";
      if (x < right - 4 * UNIT || t === 0) g.fillText(label, Math.max(x, LEFT + 4 * UNIT), h - ROW / 2);
    }

    g.strokeStyle = INK.accent;
    g.lineWidth = 1;
    g.beginPath();
    for (let x = 0; x < columns.low.length; x++) {
      g.moveTo(LEFT + x + 0.5, yOf(columns.high[x]) - 0.5);
      g.lineTo(LEFT + x + 0.5, yOf(columns.low[x]) + 0.5);
    }
    g.stroke();

    if (waveAt !== null) {
      g.strokeStyle = INK.text;
      g.beginPath();
      g.moveTo(LEFT + waveAt + 0.5, top);
      g.lineTo(LEFT + waveAt + 0.5, bottom);
      g.stroke();
    }
  }

  function showWaveReadout() {
    if (waveAt === null) {
      $("wave-readout").textContent = "Length " + timeText(result.seconds) + ". Point at the wave to read a time.";
      return;
    }
    const level = Math.max(Math.abs(columns.low[waveAt]), Math.abs(columns.high[waveAt]));
    const t = result.seconds * waveAt / columns.low.length;
    $("wave-readout").textContent = "At " + timeText(t) + " the level is " + level.toFixed(3) + ".";
  }

  function showPartialReadout() {
    if (!pointed) {
      $("partials-readout").textContent = "Point at a partial to read its values.";
      return;
    }
    const q = pointed;
    $("partials-readout").textContent = "Partial " + nameText(q) + ": " + pitchText(q.f) + ", "
      + loudText(q, topOf(result.partials)) + ", ring time " + timeText(q.t60) + ".";
  }

  function fillTable(parts) {
    const top = topOf(parts);
    const body = $("partials-table");
    body.replaceChildren();
    for (const q of parts) {
      const row = el("tr");
      for (const text of [nameText(q), pitchText(q.f), loudText(q, top), timeText(q.t60)]) {
        row.append(el("td", "", text));
      }
      body.append(row);
    }
  }

  // ── Rendering and sound ──────────────────────────────────────────────────

  // Letting go of a slider stops the sound at once, before the new hit is worked out.
  function letGo() {
    if (performance.now() - letGoAt < LET_GO_MS) return;
    const again = $("hit-on-release").checked;
    if (again) stopSound();
    refresh(again);
    letGoAt = performance.now();
  }

  // The hit is worked out again only when a setting has changed.
  function refresh(andHit) {
    const settings = JSON.stringify(state);
    if (settings !== rendered) {
      const start = performance.now();
      result = Synth.render(state);
      renderMs = performance.now() - start;
      rendered = settings;
    }
    pointed = null;
    waveAt = null;
    showValues();
    drawPartials(result.partials);
    drawWave();
    fillTable(result.partials);
    showPartialReadout();
    showWaveReadout();
    if (andHit) hit();
  }

  let waiting = false;

  function whileDragging() {
    if (waiting) return;
    waiting = true;
    requestAnimationFrame(() => {
      waiting = false;
      if (renderMs < LIVE_MS) refresh(false);
      else drawPartials(Synth.partialsOf(state));
    });
  }

  let audio = null;
  let playing = null;

  function stopSound() {
    if (!playing) return;
    const now = audio.currentTime;
    playing.gain.gain.setTargetAtTime(0, now, CUT_S);
    playing.source.stop(now + 10 * CUT_S);
    playing = null;
  }

  function hit() {
    const error = $("sound-error");
    try {
      if (!audio) audio = new (window.AudioContext || window.webkitAudioContext)();
      audio.resume();
      stopSound();
      const buffer = audio.createBuffer(1, result.samples.length, Synth.SR);
      buffer.copyToChannel(result.samples, 0);
      const source = audio.createBufferSource();
      const gain = audio.createGain();
      source.buffer = buffer;
      source.connect(gain).connect(audio.destination);
      source.start();
      playing = { source, gain };
      error.hidden = true;
    } catch (problem) {
      console.error(problem);
      error.textContent = "This browser could not play the sound. " + problem.message;
      error.hidden = false;
    }
  }

  // Every slider lands somewhere at random along its travel, and so does the wave shape.
  // Wood to metal stays put, because the two ring times it would set get their own draw.
  function randomize() {
    for (const { c } of sliders.values()) {
      if (c.id === "material") continue;
      const v = c.whole
        ? c.min + Math.floor(Math.random() * (c.max - c.min + 1))
        : Controls.toValue(c, Math.round(Math.random() * Controls.STEPS) / Controls.STEPS);
      setValue(c.id, v);
    }
    state.wave = Controls.WAVES[Math.floor(Math.random() * Controls.WAVES.length)].id;
    loaded = null;
    refresh($("hit-on-release").checked);
  }

  function reset() {
    Object.assign(state, Synth.DEFAULTS, { material: 0 });
    materialByHand = false;
    loaded = null;
    refresh(false);
  }

  // ── Pointing ─────────────────────────────────────────────────────────────

  function pointAtPartial(event) {
    const x = event.clientX - $("partials").getBoundingClientRect().left;
    let best = null;
    for (const m of marks) {
      const far = Math.abs(m.x - x);
      if (far <= POINT_REACH && (!best || far < Math.abs(best.x - x))) best = m;
    }
    const next = best ? best.q : null;
    if (next === pointed) return;
    pointed = next;
    drawPartials(result.partials);
    showPartialReadout();
  }

  function pointAtWave(event) {
    const x = Math.floor(event.clientX - $("wave").getBoundingClientRect().left - columns.left);
    const next = x >= 0 && x < columns.low.length ? x : null;
    if (next === waveAt) return;
    waveAt = next;
    drawWave();
    showWaveReadout();
  }

  // A touch keeps its readout after the finger lifts.
  function leave(event) {
    if (event.pointerType !== "mouse") return;
    pointed = null;
    waveAt = null;
    drawPartials(result.partials);
    drawWave();
    showPartialReadout();
    showWaveReadout();
  }

  // ── Start ────────────────────────────────────────────────────────────────

  buildPresets();
  buildGroups();
  refresh(false);

  $("hit").addEventListener("click", hit);
  $("randomize").addEventListener("click", randomize);
  $("reset").addEventListener("click", reset);
  for (const [id, point] of [["partials", pointAtPartial], ["wave", pointAtWave]]) {
    $(id).addEventListener("pointermove", point);
    $(id).addEventListener("pointerdown", point);
    $(id).addEventListener("pointerleave", leave);
  }
  window.addEventListener("resize", () => { drawPartials(result.partials); drawWave(); });

  // Space hits from anywhere except a control that uses Space itself.
  document.addEventListener("keydown", (event) => {
    if (event.code !== "Space" || event.repeat) return;
    const tag = event.target.tagName;
    const type = event.target.type;
    if (tag === "BUTTON" || tag === "SUMMARY" || type === "checkbox" || type === "radio") return;
    event.preventDefault();
    hit();
  });
})();
