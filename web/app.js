// The page: a sound dropdown, sliders built from controls.js, two pictures, the Trigger button
// and the sequencer. model.js holds the data and engine.js makes the sound and keeps time.
// Sound plays only when the person at the page triggers it, lets a slider go or presses Play.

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

  // Each partial has its own colour in both pictures: red for the first, violet for the
  // last, and the hues between for the rest.
  const RAINBOW = { light: token("--partial-l"), strong: token("--partial-c"), first: px("--partial-hue-first"), last: px("--partial-hue-last") };
  const partialInk = (n, count) =>
    `oklch(${RAINBOW.light} ${RAINBOW.strong} ${RAINBOW.first + (RAINBOW.last - RAINBOW.first) * (count > 1 ? (n - 1) / (count - 1) : 0)})`;

  // A pointer coming up and the change event that follows it hit once, not twice.
  const LET_GO_MS = 60;

  // Worked-out sounds kept ready. Every step of every lane and the shown sound fit.
  const SOUNDS_KEPT = 64;

  // The sequencer shows on a window this wide or wider. app.css holds the same width.
  const DESKTOP = window.matchMedia("(min-width: 1400px)");

  const BEAT = 4;

  const PITCH_LOW = 20, PITCH_HIGH = 20000;
  const PITCH_LINES = [50, 100, 200, 500, 1000, 2000, 5000, 10000];
  const PITCH_LABELS = { 100: "100 Hz", 1000: "1 kHz", 10000: "10 kHz" };
  const LOUD_FLOOR = -60, LOUD_LINES = [0, -20, -40, -60];
  const DECAY_LOW = 0.001, DECAY_HIGH = 20, DECAY_LINES = [0.01, 0.1, 1, 10];
  const POINT_REACH = 3 * UNIT;

  // A partials picture shorter than this drops its titles and names the units on the scale.
  const SHORT_BELOW = 200;

  const model = Model.fromSaved(Store.load());

  // The values the sliders show: the shown sound's, or the picked step's.
  let state = Model.shownValues(model);

  // The sound in the Waveform picture, and the partials in the Partials picture. The partials
  // follow a slider at once. The sound follows when it has been worked out.
  let result = null;
  let resultValues = null;
  let partials = [];

  // The Trigger button was pressed, or a slider let go, before its sound was worked out.
  let hitDue = false;
  let letGoAt = 0;
  let pointed = null;
  let waveAt = null;
  let marks = [];
  let columns = null;

  const sliders = new Map();
  const toggles = new Map();
  const onOffs = new Map();
  const picks = new Map();
  const laneSelects = [];
  const stepButtons = [];

  // ── Words ────────────────────────────────────────────────────────────────

  const minus = (text) => text.replace("-", "−");

  // A value too small for the slider's usual digits is shown to two figures.
  function valueText(c, v) {
    if (c.id === "bounceGap" && state.bounceQuantize) return Model.quantized(v, model.bpm).label;
    if (c.id === "cutoff" && v >= 1000) return (v / 1000).toFixed(v < 9950 ? 1 : 0) + " kHz";
    const tiny = !c.signed && v !== 0 && Math.abs(v) < 0.5 * 10 ** -c.digits;
    const number = tiny ? String(Number(v.toPrecision(2))) : v.toFixed(c.digits);

    // A signed value shows its plus, so the direction reads without the slider.
    const plus = c.signed && Number(number) > 0 ? "+" : "";
    return plus + minus(number) + (c.unit ? " " + c.unit : "");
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

  const nameText = (q) => q.n + (q.twin ? " detuned copy" : "");

  const topOf = (parts) => Math.max(0, ...parts.filter((q) => q.heard).map((q) => Math.abs(q.a)));

  const stepName = (lane, step) => "Lane " + (lane + 1) + ", step " + (step + 1);

  // ── Building the page ────────────────────────────────────────────────────

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text) node.textContent = text;
    return node;
  }

  function dropdown(names, label) {
    const select = el("select", "dropdown");
    select.setAttribute("aria-label", label);
    for (const name of names) select.append(new Option(name, name));
    return select;
  }

  function buildControl(c, section) {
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
    input.setAttribute("aria-label", section + ", " + c.label);

    input.addEventListener("input", () => {
      setValue(c.id, c.whole ? Number(input.value) : Controls.toValue(c, input.value / Controls.STEPS));
      Model.write(model, state);
      showValues();
      whileDragging();
    });
    input.addEventListener("change", letGo);
    input.addEventListener("pointerup", letGo);

    // Alt and a click put the slider back, and its lever does not follow the pointer.
    input.addEventListener("mousedown", (event) => {
      if (!event.altKey) return;
      event.preventDefault();
      setValue(c.id, Model.restValue(model, c.id));
      Model.write(model, state);
      changed(false);
    });

    // A slider's text is its tooltip. Its section's title and its name say the rest.
    box.title = c.about;
    box.append(top, input);
    sliders.set(c.id, { c, input, value, box });
    return box;
  }

  // A dropdown among the sliders. Like a slider, it changes the picked step if there is one,
  // and the shown sound if not.
  function buildPick(c, section) {
    const box = el("div", "control");
    const top = el("div", "control-top");
    const label = el("label", "", c.label);
    label.htmlFor = "pick-" + c.id;
    top.append(label);

    const select = dropdown([], section + ", " + c.label);
    select.id = "pick-" + c.id;
    for (const option of c.options) select.append(new Option(option.label, option.id));
    select.addEventListener("change", () => {
      setValue(c.id, select.value);
      Model.write(model, state);
      changed(hitOnChange());
    });

    box.title = c.about;
    box.append(top, select);
    picks.set(c.id, { c, select, box });
    return box;
  }

  // An on-off button beside a section's title. It belongs to the sound as a whole,
  // so it changes the sound even while a step is picked.
  function buildToggle(t, section) {
    const button = el("button", "button button-small", t.label);
    button.type = "button";
    button.title = t.about;
    button.setAttribute("aria-label", section + ", " + t.label);
    button.addEventListener("click", () => {
      Model.setForSound(model, t.id, state[t.id] ? 0 : 1);
      state = Model.shownValues(model);
      changed(hitOnChange());
    });
    toggles.set(t.id, button);
    return button;
  }

  // The button that turns a whole section on or off. It reads On or Off. Like a slider,
  // it changes the picked step if there is one, and the shown sound if not.
  function buildOnOff(t, section, group) {
    const button = el("button", "button button-small on-off");
    button.type = "button";
    button.title = t.about;
    button.setAttribute("aria-label", section + ", on");
    button.addEventListener("click", () => {
      setValue(t.id, state[t.id] ? 0 : 1);
      Model.write(model, state);
      changed(hitOnChange());
    });
    onOffs.set(t.id, { button, group });
    return button;
  }

  function buildGroups() {
    for (const g of Controls.GROUPS) {
      const section = el("section", "group");
      const head = el("div", "group-head");
      head.title = g.about;
      head.append(el("h2", "", g.title));
      if (g.onOff) head.append(buildOnOff(g.onOff, g.title, section));
      if (g.toggle) head.append(buildToggle(g.toggle, g.title));
      section.append(head);
      let name = g.title;
      for (const c of g.controls) {
        if (g.sub && c.id === g.sub.before) {
          section.append(el("h3", "group-sub", g.sub.title));
          name = g.title + ", " + g.sub.title;
        }
        section.append(c.options ? buildPick(c, name) : buildControl(c, name));
      }
      section.classList.add("cols-" + Math.ceil(section.querySelectorAll(".control").length / Controls.ROWS));
      if (g.width) section.classList.add(g.width);
      $("groups").append(section);
    }
  }

  function buildSounds() {
    for (const name of Model.NAMES) $("sound").append(new Option(name, name));
    $("sound").addEventListener("change", () => {
      Model.show(model, $("sound").value);
      state = Model.shownValues(model);
      changed(hitOnChange());
    });
  }

  function buildLanes() {
    const beat = (s) => (s && s % BEAT === 0 ? " beat" : "");
    $("lanes").append(el("span"));
    for (let s = 0; s < Model.STEPS; s++) $("lanes").append(el("span", "support step-number" + beat(s), String(s + 1)));

    for (let l = 0; l < Model.LANES; l++) {
      const lane = el("div", "lane");
      lane.dataset.lane = l + 1;
      const select = dropdown(Model.NAMES, "Sound for lane " + (l + 1));
      select.addEventListener("change", () => {
        Model.setLane(model, l, select.value);
        state = Model.shownValues(model);
        changed(false);
      });
      laneSelects.push(select);
      lane.append(select);

      stepButtons.push([]);
      for (let s = 0; s < Model.STEPS; s++) {
        const button = el("button", "step" + beat(s));
        button.type = "button";
        button.setAttribute("aria-label", stepName(l, s));
        button.addEventListener("click", () => pressStep(l, s));
        button.addEventListener("contextmenu", (event) => {
          event.preventDefault();
          clearStep(l, s);
        });
        stepButtons[l].push(button);
        lane.append(button);
      }
      $("lanes").append(lane);
    }

    $("bpm").min = Model.BPM.min;
    $("bpm").max = Model.BPM.max;
  }

  // ── Showing the data ─────────────────────────────────────────────────────

  function setValue(id, v) {
    state[id] = v;
  }

  function showValues() {
    const step = Model.pickedStep(model);
    const own = step ? step.own : {};
    for (const { c, input, value, box } of sliders.values()) {
      const off = Boolean(c.onlyFor) && state.wave !== c.onlyFor;
      input.disabled = off;
      box.classList.toggle("off", off);
      box.classList.toggle("own", c.id in own);
      const v = state[c.id];
      const at = String(c.whole ? v : Math.round(Controls.toTravel(c, v) * Controls.STEPS));
      if (input.value !== at) input.value = at;
      value.textContent = valueText(c, v);
      input.setAttribute("aria-valuetext", value.textContent);
    }
    for (const { c, select, box } of picks.values()) {
      select.value = state[c.id];
      box.classList.toggle("own", c.id in own);
    }
    for (const [id, button] of toggles) button.setAttribute("aria-pressed", String(Boolean(state[id])));
    for (const [id, { button, group }] of onOffs) {
      const on = Boolean(state[id]);
      button.setAttribute("aria-pressed", String(on));
      button.textContent = on ? "On" : "Off";
      button.classList.toggle("own", id in own);
      group.classList.toggle("idle", !on);
    }
  }

  // A patch that has been edited has an asterisk after its name, in every dropdown that lists it.
  function showNames() {
    const marked = new Map(Model.NAMES.map((name) => [name, name + (Model.edited(model, name) ? "*" : "")]));
    for (const select of [$("sound"), ...laneSelects]) {
      for (const option of select.options) {
        if (option.textContent !== marked.get(option.value)) option.textContent = marked.get(option.value);
      }
    }
  }

  function showPattern() {
    const picked = Model.pickedStep(model);
    model.lanes.forEach((lane, l) => {
      const taken = Model.taken(model, l);
      laneSelects[l].value = lane.sound;
      for (const option of laneSelects[l].options) option.disabled = taken.includes(option.value);
      lane.steps.forEach((step, s) => {
        stepButtons[l][s].setAttribute("aria-pressed", String(step.on));
        stepButtons[l][s].classList.toggle("picked", step === picked);
        stepButtons[l][s].classList.toggle("own", Model.hasOwn(step));
        stepButtons[l][s].title = Model.hasOwn(step) ? "Right-click clears this step's parameters." : "";
      });
    });

    const playing = isPlaying();
    $("play").setAttribute("aria-pressed", String(playing));
    $("play").textContent = playing ? "Stop" : "Play";
    $("clear-step").disabled = !picked || !Model.hasOwn(picked);
    $("bpm").value = model.bpm;
    $("bpm-value").textContent = String(model.bpm);
    // The Sound dropdown heads the sliders and names what they change. A picked step is named beside it.
    $("sound").value = model.shown;
    $("step-note").textContent = model.picked ? stepName(model.picked.lane, model.picked.step) : "";

    // The sliders and the pictures take the ink of the lane that plays the shown patch.
    const lane = model.lanes.findIndex((lane) => lane.sound === model.shown);
    for (const part of document.querySelectorAll(".stage, .sliders")) {
      if (lane < 0) delete part.dataset.lane;
      else part.dataset.lane = lane + 1;
    }
  }

  function light(at) {
    for (const lane of stepButtons) lane.forEach((button, s) => button.classList.toggle("playing", s === at));
  }

  // ── Drawing ──────────────────────────────────────────────────────────────

  // Sizes a canvas to its place on the page, or to the place of the canvas `like`.
  function fit(canvas, like) {
    const box = (like || canvas).getBoundingClientRect();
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
    partials = parts;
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
    const decay = { top: loud.bottom + GAP + HEAD, bottom: h - ROW };

    const loudY = (db) => loud.bottom - (loud.bottom - loud.top) * (Math.max(db, LOUD_FLOOR) - LOUD_FLOOR) / -LOUD_FLOOR;
    const decaySpan = Math.log10(DECAY_HIGH / DECAY_LOW);
    const decayY = (s) => decay.bottom - (decay.bottom - decay.top)
      * Math.log10(Math.min(DECAY_HIGH, Math.max(DECAY_LOW, s)) / DECAY_LOW) / decaySpan;

    g.fillStyle = INK.dim;
    if (!short) {
      g.textAlign = "left";
      g.fillText("Loudness (dB)", 0, ROW / 2);
      g.fillText("Decay (s)", 0, decay.top - HEAD + ROW / 2);
    }

    const loudWords = short ? { 0: "0 dB", [LOUD_FLOOR]: String(LOUD_FLOOR) } : Object.fromEntries(LOUD_LINES.map((db) => [db, String(db)]));
    const decayWords = short ? { 10: "10 s", 0.01: "0.01 s" } : Object.fromEntries(DECAY_LINES.map((s) => [s, String(s)]));
    g.textAlign = "right";
    for (const db of LOUD_LINES) {
      gridLine(g, LEFT, loudY(db), right, loudY(db));
      if (db in loudWords) g.fillText(minus(loudWords[db]), LEFT - 2 * UNIT, loudY(db));
    }
    for (const s of DECAY_LINES) {
      gridLine(g, LEFT, decayY(s), right, decayY(s));
      if (s in decayWords) g.fillText(decayWords[s], LEFT - 2 * UNIT, decayY(s));
    }
    gridLine(g, LEFT, decay.bottom, right, decay.bottom);

    g.textAlign = "center";
    for (const hz of PITCH_LINES) {
      gridLine(g, xOf(hz), loud.top, xOf(hz), loud.bottom);
      gridLine(g, xOf(hz), decay.top, xOf(hz), decay.bottom);
      if (PITCH_LABELS[hz]) g.fillText(PITCH_LABELS[hz], xOf(hz), h - ROW / 2);
    }

    const top = topOf(parts);
    marks = [];
    for (const q of parts) {
      if (!q.heard || q.f < PITCH_LOW || q.f > PITCH_HIGH) continue;
      const a = Math.abs(q.a);
      const db = a > 0 && top > 0 ? 20 * Math.log10(a / top) : -Infinity;
      marks.push({ q, x: xOf(q.f), loudY: loudY(db), decayY: decayY(q.t60) });
    }
    const count = Math.max(1, ...parts.map((q) => q.n));
    for (const m of marks) {
      const ink = m.q === pointed ? INK.text : partialInk(m.q.n, count);
      for (const [base, y] of [[loud.bottom, m.loudY], [decay.bottom, m.decayY]]) {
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

  // The wave and its scales, painted on a canvas kept for the sound and the window's size.
  function paintWave(picture) {
    const { g, w, h } = fit(picture, $("wave"));
    const right = w - RIGHT;
    const top = ROW / 2, bottom = h - ROW;
    const mid = (top + bottom) / 2;
    const yOf = (v) => mid - v * (bottom - top) / 2;
    const plotW = right - LEFT;
    const built = buildColumns(result.samples, plotW);
    const levels = Synth.levelsOf(resultValues, result.gains, result.seconds, built.low.length);
    columns = { ...built, levels, of: result, left: LEFT, width: plotW, picture };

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

    // The whole wave in grey first. It stays grey wherever no partial and no sub oscillator sounds.
    const n = columns.low.length;
    g.strokeStyle = INK.dim;
    g.lineWidth = 1;
    g.beginPath();
    for (let x = 0; x < n; x++) {
      g.moveTo(LEFT + x + 0.5, yOf(columns.high[x]) - 0.5);
      g.lineTo(LEFT + x + 0.5, yOf(columns.low[x]) + 0.5);
    }
    g.stroke();

    // Each column is then split among the parts sounding at its time, by their loudness.
    // The sub oscillator's share, in white, lies nearest the middle line, then partial 1's,
    // and so on outward to the last partial's.
    const rows = levels.length / n;
    const total = new Float32Array(n), drawn = new Float32Array(n);
    for (let i = 0; i < levels.length; i++) total[i % n] += levels[i];
    for (let r = 0; r < rows; r++) {
      g.fillStyle = r === 0 ? INK.text : partialInk(r, rows - 1);
      g.beginPath();
      for (let x = 0; x < n; x++) {
        const share = total[x] > 0 ? levels[r * n + x] / total[x] : 0;
        if (share === 0) continue;
        const from = drawn[x], to = from + share;
        drawn[x] = to;
        const above = Math.max(columns.low[x], 0), below = Math.min(columns.high[x], 0);
        const up = columns.high[x] - above, down = columns.low[x] - below;
        if (up > 0) g.rect(LEFT + x, yOf(above + up * to), 1, yOf(above + up * from) - yOf(above + up * to));
        if (down < 0) g.rect(LEFT + x, yOf(below + down * from), 1, yOf(below + down * to) - yOf(below + down * from));
      }
      g.fill();
    }
  }

  // The kept picture, with a line at the pointer and a thicker one, the playhead, at each
  // place where the sound in the picture is playing.
  function drawWave() {
    const canvas = $("wave");
    const { g, w, h } = fit(canvas);
    const painted = columns && columns.of === result && columns.picture.width === canvas.width && columns.picture.height === canvas.height;
    if (!painted) paintWave(document.createElement("canvas"));
    g.drawImage(columns.picture, 0, 0, w, h);

    const top = ROW / 2, bottom = h - ROW;
    const line = (x, width) => {
      g.strokeStyle = INK.text;
      g.lineWidth = width;
      g.beginPath();
      g.moveTo(x, top);
      g.lineTo(x, bottom);
      g.stroke();
    };
    if (waveAt !== null) line(LEFT + waveAt + 0.5, 1);
    headDrawn = playhead();
    if (headDrawn !== null) line(LEFT + headDrawn, LINE);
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
      + loudText(q, topOf(partials)) + ", decay " + timeText(q.t60) + ".";
  }

  // ── Working out sounds ───────────────────────────────────────────────────

  // Sounds are worked out on a second thread, one at a time, so neither the page nor the
  // pattern waits for one. Each set of values is worked out once and kept, most recently used last.
  const kept = new Map();

  // The sound the sliders show, while it is not worked out yet: { key, values }.
  let shownWant = null;

  // The sounds the pattern needs that are not worked out yet, as key and values.
  let patternWants = new Map();

  // The job the second thread is on.
  let working = null;

  const WORKER = Synth.source + `
    onmessage = (event) => {
      const job = event.data;
      try {
        const sound = Synth.render(job.values);
        postMessage({ key: job.key, sound }, [sound.samples.buffer]);
      } catch (problem) {
        postMessage({ key: job.key, problem: String(problem) });
      }
    };`;

  const WORKER_URL = URL.createObjectURL(new Blob([WORKER], { type: "text/javascript" }));
  let worker = startWorker();

  function onPage(problem) {
    console.warn("No second thread for working sounds out, so the page works them out itself.", problem);
    worker = null;
  }

  function startWorker() {
    try {
      const made = new Worker(WORKER_URL);
      made.onmessage = (event) => arrived(event.data.key, event.data.sound, event.data.problem);

      // The thread did not start. The job it was given is worked out on the page.
      made.onerror = (event) => {
        onPage(event.message);
        if (working) send(working);
      };
      return made;
    } catch (problem) {
      onPage(problem);
      return null;
    }
  }

  function send(job) {
    if (worker) {
      worker.postMessage(job);
      return;
    }
    setTimeout(() => {
      try {
        arrived(job.key, Synth.render(job.values));
      } catch (problem) {
        arrived(job.key, null, String(problem));
      }
    });
  }

  // Starts the next sound, if the thread is free. The sound the sliders show goes first.
  function workOut() {
    if (working) return;
    const [key, values] = patternWants.entries().next().value || [];
    working = shownWant || (key ? { key, values, forPattern: true } : null);
    if (working) send(working);
  }

  function arrived(key, sound, problem) {
    working = null;
    patternWants.delete(key);
    if (sound) {
      keep(key, sound);
    } else {
      // A sound that cannot be worked out is asked for again only when its values next change.
      console.error("The sound could not be worked out.", problem);
      if (shownWant && shownWant.key === key) shownWant = null;
    }
    settle();
    workOut();
  }

  function keep(key, sound) {
    kept.set(key, sound);
    if (kept.size > SOUNDS_KEPT) kept.delete(kept.keys().next().value);
  }

  // A sound that is kept, or null. Asking for one marks it as used.
  function keptSound(key) {
    const sound = kept.get(key);
    if (!sound) return null;
    kept.delete(key);
    kept.set(key, sound);
    return sound;
  }

  function show(sound, values) {
    result = sound;
    resultValues = values;
    waveAt = null;
    drawPartials(result.partials);
    drawWave();
    showPartialReadout();
    showWaveReadout();
    if (hitDue) hit();
  }

  // The sound has changed. The slider values and the partials follow at once, and the
  // waveform follows when the sound is worked out.
  function refresh(andHit) {
    const values = Model.heard(state, model.bpm);
    const key = Model.keyOf(values);
    const sound = keptSound(key);

    // A hit that is waiting for its sound goes on waiting only while that sound is still the one shown.
    if (!shownWant || shownWant.key !== key) hitDue = false;
    pointed = null;
    showValues();
    showNames();
    if (sound) {
      shownWant = null;
      show(sound, values);
    } else {
      shownWant = { key, values };
      drawPartials(Synth.partialsOf(values));
      showPartialReadout();

      // One of the pattern's sounds that is being worked out gives way to the sound the
      // sliders show. It is started again afterwards.
      if (worker && working && working.forPattern && working.key !== key) {
        worker.terminate();
        worker = startWorker();
        working = null;
      }
      workOut();
    }
    followShown();
    if (andHit) hit();
  }

  // A sound has been worked out. The pictures take it if the sliders still show it, and the
  // engine takes its levels.
  function settle() {
    const want = shownWant;
    const sound = want && keptSound(want.key);
    if (sound) {
      shownWant = null;
      followShown();
      show(sound, want.values);
    }
    syncPattern();
  }

  let waiting = false;

  function whileDragging() {
    if (waiting) return;
    waiting = true;
    requestAnimationFrame(() => {
      waiting = false;
      refresh(false);
      syncPattern();
    });
  }

  // ── Sound ────────────────────────────────────────────────────────────────
  //
  // The engine makes every sound live on the audio thread. The page sends it each step's
  // values, and a value that changes is heard in the sounds already playing.

  let audio = null;

  // The engine's node, once its code has loaded, and the messages that came before it.
  let engine = null;
  let unsent = [];
  let playing = false;

  // What the engine last got for each step: the sound's key and whether its levels were known.
  let sent = model.lanes.map((lane) => lane.steps.map(() => ""));

  // What the Trigger button last triggered: the shown sound, or the picked step.
  let triggered = "";

  const isPlaying = () => playing;

  // A slider let go or a sound chosen triggers the sound by itself, when the tick is on and
  // the pattern is stopped. While the pattern plays, only its steps and the Trigger button do.
  const hitOnChange = () => $("hit-on-release").checked && !isPlaying();

  const shownName = () => model.shown + (model.picked ? ":" + model.picked.lane + ":" + model.picked.step : "");

  function toEngine(message) {
    if (!audio) return;
    if (engine) engine.port.postMessage(message);
    else unsent.push(message);
  }

  function fromEngine(report) {
    if (report.type === "lit" && playing) light(report.step);
    if (report.type === "started") soundStarted(report.voice, report.time);
    if (report.type === "ended") soundEnded(report.voice, report.time);
  }

  // ── The playhead ─────────────────────────────────────────────────────────

  // Each sound that has started and is not yet heard to have ended: its voice, and the audio
  // clock's times of its first sample and of its end. The last voice is the Trigger button's.
  let sounding = [];
  let headDrawn = null;
  let headsMoving = false;

  // Whether a voice is playing the patch the Waveform picture shows. The Trigger button's
  // voice plays what it last triggered. A lane's voice plays the lane's patch on every step,
  // with or without values of the step's own.
  function playsShown(voice) {
    if (voice === Model.LANES) return triggered === shownName();
    return model.lanes[voice].sound === model.shown;
  }

  // The audio clock's time of the sample being heard. A sample is heard a little after the
  // clock reaches it, by the time the sound takes to leave the machine.
  const heardNow = () => audio.currentTime - (audio.outputLatency || 0);

  // How far along the Waveform picture the playhead is, in pixels, or null with none to show.
  // A sound is one shot, so the picture has one playhead. It follows the newest trigger of
  // the shown patch that is being heard, whether a step or the Trigger button set it off.
  function playhead() {
    if (!result || !columns || !sounding.length) return null;
    const now = heardNow();
    let newest = null;
    for (const s of sounding) {
      if (s.at <= now && now < s.end && playsShown(s.voice) && (!newest || s.at > newest.at)) newest = s;
    }
    if (!newest) return null;
    const along = (now - newest.at) / result.seconds;
    return along <= 1 ? Math.round(along * columns.width) : null;
  }

  // While any sound plays, the picture is drawn again each time the playhead has moved.
  function moveHeads() {
    const now = heardNow();
    sounding = sounding.filter((s) => now < s.end);
    headsMoving = sounding.length > 0;
    if (result && playhead() !== headDrawn) drawWave();
    if (headsMoving) requestAnimationFrame(moveHeads);
  }

  // A new sound on a voice cuts the one before it. The earlier sound keeps the playhead
  // until the new one is heard, so the line does not blink out between the two.
  function soundStarted(voice, at) {
    for (const s of sounding) if (s.voice === voice && s.end > at) s.end = at;
    sounding.push({ voice, at, end: Infinity });
    if (!headsMoving) moveHeads();
  }

  function soundEnded(voice, at) {
    for (const s of sounding) if (s.voice === voice && s.end === Infinity) s.end = at;
  }

  function startAudio() {
    if (!audio) {
      audio = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: Synth.SR });
      if (audio.sampleRate !== Synth.SR) throw new Error("It runs sound at " + audio.sampleRate + " Hz, and this page needs " + Synth.SR + " Hz.");
      const code = URL.createObjectURL(new Blob([Synth.source, Sequencer.source, Engine.source], { type: "text/javascript" }));
      audio.audioWorklet.addModule(code).then(() => {
        engine = new AudioWorkletNode(audio, Engine.NAME, {
          numberOfInputs: 0, outputChannelCount: [1], processorOptions: { lanes: Model.LANES },
        });
        engine.port.onmessage = (event) => fromEngine(event.data);
        engine.connect(Sequencer.mixOf(audio));
      }).catch(engineOnPage).then(() => {
        for (const message of unsent) engine.port.postMessage(message);
        unsent = [];
      }).catch(soundProblem);
      toEngine({ type: "bpm", bpm: model.bpm });
      syncPattern();
    }
    audio.resume();
  }

  // The samples the page makes at a time when it has to run the engine itself.
  const PAGE_STRETCH = 1024;

  // A browser that cannot start the engine on the audio thread runs it on the page. The sound
  // is the same, and it can break up while the page is busy.
  function engineOnPage(problem) {
    console.warn("The engine could not start on the audio thread, so the page runs it.", problem);
    const machine = new Engine.Machine(Model.LANES);
    const node = audio.createScriptProcessor(PAGE_STRETCH, 0, 1);
    node.onaudioprocess = (event) => {
      for (const report of Engine.timed(machine.process(event.outputBuffer.getChannelData(0)), event.playbackTime)) fromEngine(report);
    };
    node.connect(Sequencer.mixOf(audio));
    engine = { port: { postMessage: (message) => machine.handle(message) } };
  }

  function soundProblem(problem, about = "This browser could not play the sound.") {
    console.error(problem);
    $("sound-error").textContent = about + " " + problem.message;
    $("sound-error").hidden = false;
  }

  function stopSound() {
    toEngine({ type: "cut" });
  }

  // The values a sound is made from and, once it has been worked out, its levels.
  function soundFor(stored) {
    const values = Model.heard(stored, model.bpm);
    const key = Model.keyOf(values);
    const sound = keptSound(key);
    return { key, values, gains: sound ? sound.gains : null };
  }

  // The sound plays at once if its levels are worked out, and as soon as they are if not.
  function hit() {
    try {
      startAudio();
      const sound = soundFor(state);
      hitDue = !sound.gains;
      if (!hitDue) {
        toEngine({ type: "trigger", sound: { values: sound.values, gains: sound.gains } });
        triggered = shownName();
      }
      $("sound-error").hidden = true;
    } catch (problem) {
      soundProblem(problem);
    }
  }

  // The sound the Trigger button last started follows the sliders while it sounds.
  function followShown() {
    if (triggered !== shownName()) return;
    const sound = soundFor(state);
    toEngine({ type: "shown", sound: { values: sound.values, gains: sound.gains } });
  }

  // Sends the engine every step whose sound has changed. A sound whose levels are not
  // worked out yet goes without them, and again with them when they arrive.
  function syncPattern() {
    patternWants = new Map();
    model.lanes.forEach((lane, l) => lane.steps.forEach((step, s) => {
      const sound = step.on ? soundFor(Model.stepValues(model, l, s)) : null;
      if (sound && !sound.gains) patternWants.set(sound.key, sound.values);
      const now = sound ? sound.key + (sound.gains ? "+" : "-") : "";
      if (!audio || now === sent[l][s]) return;
      sent[l][s] = now;
      toEngine({ type: "step", lane: l, step: s, sound: sound && { values: sound.values, gains: sound.gains } });
    }));
    workOut();
  }

  function play() {
    try {
      startAudio();
      playing = !playing;
      toEngine({ type: playing ? "play" : "stop" });
      if (!playing) light(-1);
      $("sound-error").hidden = true;
    } catch (problem) {
      soundProblem(problem);
    }
    showPattern();
  }

  // ── Export ───────────────────────────────────────────────────────────────

  // The browser reads a file from its address for a while after the click that saves it.
  const FILE_LIVES_MS = 10000;

  const fileName = (words) => words.toLowerCase().replace(/[^a-z0-9]+/g, "-") + ".wav";

  // A sound with its samples and its levels. One that is not kept is worked out here.
  function soundNow(stored) {
    const { key, values } = soundFor(stored);
    let sound = keptSound(key);
    if (!sound) {
      sound = Synth.render(values);
      keep(key, sound);
    }
    return { values, gains: sound.gains, samples: sound.samples };
  }

  function saveWav(samples, name) {
    const link = el("a");
    link.href = URL.createObjectURL(new Blob([Export.wav(samples, Synth.SR)], { type: "audio/wav" }));
    link.download = fileName(name);
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), FILE_LIVES_MS);
  }

  // A file can take a second or more to make. Its button is greyed out for that long, and
  // the page draws it so before the work starts.
  function exportWith(button, make) {
    button.disabled = true;
    requestAnimationFrame(() => setTimeout(() => {
      try {
        make();
        $("sound-error").hidden = true;
      } catch (problem) {
        soundProblem(problem, "The sound file could not be made.");
      }
      button.disabled = false;
    }));
  }

  // The file holds what the Trigger button plays: the shown sound, or the picked step.
  function exportOneShot() {
    const name = model.shown + (model.picked ? " " + stepName(model.picked.lane, model.picked.step) : "");
    exportWith($("export-one-shot"), () => saveWav(soundNow(state).samples, name));
  }

  function exportLoop() {
    exportWith($("export-loop"), () => {
      const steps = model.lanes.map((lane, l) => lane.steps.map((step, s) => {
        if (!step.on) return null;
        const { values, gains } = soundNow(Model.stepValues(model, l, s));
        return { values, gains };
      }));
      saveWav(Export.loop(steps, model.bpm), "CMY-Decoy loop " + model.bpm + "bpm");
    });
  }

  // ── Changes ──────────────────────────────────────────────────────────────

  function save() {
    if (!Store.save(Model.toSaved(model))) $("save-note").hidden = false;
  }

  // After any change to a sound, a step or a lane: it is saved, shown, and readied for the pattern.
  function changed(andHit) {
    save();
    showPattern();
    refresh(andHit);
    syncPattern();
  }

  // Letting go of a slider stops the sound at once, before the new hit is worked out.
  // Every let-go is saved and shown, and only the hit waits out LET_GO_MS.
  function letGo() {
    const again = hitOnChange() && performance.now() - letGoAt >= LET_GO_MS;
    if (again) stopSound();
    changed(again);
    if (again) letGoAt = performance.now();
  }

  // A step that is off turns on. A step that is on gets picked. The picked step turns off.
  // Each time the sliders show the sound of the lane that was pressed.
  function pressStep(l, s) {
    Model.pressStep(model, l, s);
    state = Model.shownValues(model);
    changed(false);
  }

  function letStepGo() {
    if (!model.picked) return;
    Model.letGo(model);
    state = Model.shownValues(model);
    showPattern();
    refresh(false);
  }

  // Every slider lands somewhere at random along its travel, and every dropdown on one of its choices.
  // Randomize changes the shown sound, never one step, so a picked step is let go first.
  function randomize() {
    Model.letGo(model);
    state = Model.shownValues(model);
    for (const { c } of sliders.values()) {
      const v = c.whole
        ? c.min + Math.floor(Math.random() * (c.max - c.min + 1))
        : Controls.toValue(c, Math.round(Math.random() * Controls.STEPS) / Controls.STEPS);
      setValue(c.id, v);
    }
    for (const { c } of picks.values()) setValue(c.id, c.options[Math.floor(Math.random() * c.options.length)].id);
    Model.write(model, state);
    changed(hitOnChange());
  }

  function resetSliders() {
    state = Model.blank();
    Model.write(model, state);
    changed(false);
  }

  function resetPatch() {
    Model.resetPatch(model);
    state = Model.shownValues(model);
    changed(hitOnChange());
  }

  // Removes one step's own values, so it plays its lane's sound again.
  function clearStep(l, s) {
    Model.clearStep(model, l, s);
    state = Model.shownValues(model);
    changed(false);
  }

  // The default pattern comes back, with every step plain, at the first BPM.
  // The sounds keep their slider values.
  function resetSequencer() {
    Model.resetSequencer(model);
    state = Model.shownValues(model);
    changed(false);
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
    drawPartials(partials);
    showPartialReadout();
  }

  function pointAtWave(event) {
    if (!result) return;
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
    drawPartials(partials);
    showPartialReadout();
    if (!result) return;
    waveAt = null;
    drawWave();
    showWaveReadout();
  }

  // A window too narrow for the sequencer stops the pattern and lets the picked step go.
  function fitWindow() {
    if (!DESKTOP.matches) {
      if (isPlaying()) play();
      letStepGo();
    }
    drawPartials(partials);
    if (result) drawWave();
  }

  // ── Start ────────────────────────────────────────────────────────────────

  buildSounds();
  buildGroups();
  buildLanes();
  $("save-note").hidden = Store.works;
  showPattern();
  refresh(false);
  syncPattern();

  $("hit").addEventListener("click", hit);
  $("randomize").addEventListener("click", randomize);
  $("reset").addEventListener("click", resetSliders);
  $("reset-patch").addEventListener("click", resetPatch);
  $("play").addEventListener("click", play);
  $("export-one-shot").addEventListener("click", exportOneShot);
  $("export-loop").addEventListener("click", exportLoop);
  $("reset-sequencer").addEventListener("click", resetSequencer);
  $("clear-step").addEventListener("click", () => {
    if (model.picked) clearStep(model.picked.lane, model.picked.step);
  });
  // The tempo follows the slider as it moves. A quantized repeat time follows the BPM,
  // so a new BPM can change the sounds too.
  $("bpm").addEventListener("input", () => {
    model.bpm = Number($("bpm").value);
    $("bpm-value").textContent = String(model.bpm);
    toEngine({ type: "bpm", bpm: model.bpm });
    whileDragging();
  });
  $("bpm").addEventListener("change", () => changed(false));

  for (const [id, point] of [["partials", pointAtPartial], ["wave", pointAtWave]]) {
    $(id).addEventListener("pointermove", point);
    $(id).addEventListener("pointerdown", point);
    $(id).addEventListener("pointerleave", leave);
  }
  window.addEventListener("resize", fitWindow);

  // Escape lets the picked step go. Space hits from anywhere except a control that uses Space itself.
  document.addEventListener("keydown", (event) => {
    if (event.code === "Escape") letStepGo();
    if (event.code !== "Space" || event.repeat) return;
    const tag = event.target.tagName;
    const type = event.target.type;
    if (tag === "BUTTON" || tag === "SELECT" || type === "checkbox" || type === "radio") return;
    event.preventDefault();
    hit();
  });
})();
