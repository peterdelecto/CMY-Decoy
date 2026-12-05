// The page's data: 20 sounds, three lanes of 16 steps, the BPM, and what the sliders are changing.
// Nothing here touches the page or makes sound, so node can run it.

(function (root) {
  "use strict";

  const inNode = typeof require === "function";
  const Synth = inNode ? require("./synth.js") : root.Synth;
  const Controls = inNode ? require("./controls.js") : root.Controls;
  const Presets = inNode ? require("./presets.js") : root.Presets;

  const USERS = ["User 1", "User 2", "User 3"];
  const NAMES = Presets.PRESETS.map((p) => p.name).concat(USERS);
  const LANES = 3, STEPS = 16;
  const FIRST_LANES = ["808 kick", "Tambourine", "Guiro"];
  const BPM = { min: 40, max: 240, start: 120 };
  const WAVES = Controls.WAVES.map((w) => w.id);

  // Two decay times count as equal when they differ by less than this share.
  const CLOSE = 1e-9;

  // A blank sound. A user setting starts as one, and Reset sliders gives one.
  const blank = () => Object.assign({}, Synth.DEFAULTS, { material: 0 });
  const KEYS = Object.keys(blank());

  // The values a sound ships with.
  function shipped(name) {
    const preset = Presets.PRESETS.find((p) => p.name === name);
    return preset ? Object.assign(blank(), Presets.settingsOf(preset)) : blank();
  }

  const isUser = (name) => USERS.includes(name);

  // One text for one set of values, whatever order they were set in.
  const keyOf = (values) => JSON.stringify(KEYS.map((k) => values[k]));

  // The settings in `values` that differ from `base`.
  function changes(values, base) {
    const out = {};
    for (const k of KEYS) if (values[k] !== base[k]) out[k] = values[k];
    return out;
  }

  const hasOwn = (step) => Object.keys(step.own).length > 0;

  // The two decay times are set by hand once they leave what Overall decay gives.
  function decayByHand(values) {
    const ring = Synth.materialToRing(values.material / 100);
    const near = (a, b) => Math.abs(a - b) <= CLOSE * Math.max(Math.abs(a), Math.abs(b));
    return !(near(values.ringLow, ring.ringLow) && near(values.ringHigh, ring.ringHigh));
  }

  // A first visit: every sound as shipped, three presets on the lanes, every step off.
  function fresh() {
    return {
      sounds: Object.fromEntries(NAMES.map((name) => [name, shipped(name)])),
      lanes: FIRST_LANES.map((sound) => ({
        sound,
        steps: Array.from({ length: STEPS }, () => ({ on: false, own: {} })),
      })),
      bpm: BPM.start,
      shown: USERS[0],

      // { lane, step } while the sliders change one step alone.
      picked: null,
    };
  }

  const pickedStep = (m) => m.picked && m.lanes[m.picked.lane].steps[m.picked.step];

  // One step's values: its lane's sound with the step's own values over it.
  function stepValues(m, lane, step) {
    return Object.assign({}, m.sounds[m.lanes[lane].sound], m.lanes[lane].steps[step].own);
  }

  // The values the sliders show.
  function shownValues(m) {
    return m.picked ? stepValues(m, m.picked.lane, m.picked.step) : Object.assign({}, m.sounds[m.shown]);
  }

  // Slider values go to the picked step if there is one, and to the shown sound if not.
  function write(m, values) {
    const step = pickedStep(m);
    if (step) step.own = changes(values, m.sounds[m.shown]);
    else m.sounds[m.shown] = Object.assign({}, values);
  }

  function show(m, name) {
    m.picked = null;
    m.shown = name;
  }

  function pick(m, lane, step) {
    m.picked = { lane, step };
    m.shown = m.lanes[lane].sound;
  }

  function letGo(m) {
    m.picked = null;
  }

  // The sounds on the other lanes. A lane cannot take one of them.
  const taken = (m, lane) => m.lanes.filter((_, l) => l !== lane).map((other) => other.sound);

  function setLane(m, lane, name) {
    if (!NAMES.includes(name) || taken(m, lane).includes(name)) return false;
    m.lanes[lane].sound = name;
    if (m.picked && m.picked.lane === lane) m.shown = name;
    return true;
  }

  function resetPreset(m) {
    m.sounds[m.shown] = shipped(m.shown);
  }

  function clearStep(m) {
    const step = pickedStep(m);
    if (step) step.own = {};
  }

  // ── Saving ───────────────────────────────────────────────────────────────

  // Only what differs from the shipped sounds is kept, so an untouched preset follows the page's latest values.
  function toSaved(m) {
    const sounds = {};
    for (const name of NAMES) {
      const diff = changes(m.sounds[name], shipped(name));
      if (Object.keys(diff).length) sounds[name] = diff;
    }
    const lanes = m.lanes.map((lane) => ({
      sound: lane.sound,
      on: lane.steps.map((step) => (step.on ? "1" : "0")).join(""),
      own: Object.fromEntries(lane.steps.map((step, i) => [i, step.own]).filter(([, own]) => Object.keys(own).length)),
    }));
    return { shown: m.shown, bpm: m.bpm, sounds, lanes };
  }

  const valid = (key, v) => (key === "wave" ? WAVES.includes(v) : Number.isFinite(v));

  function wellFormed(values) {
    const out = {};
    if (values && typeof values === "object") {
      for (const k of KEYS) if (k in values && valid(k, values[k])) out[k] = values[k];
    }
    return out;
  }

  // Keeps every well-formed part of saved data and starts the rest fresh.
  function fromSaved(saved) {
    const m = fresh();
    if (!saved || typeof saved !== "object") return m;

    const sounds = saved.sounds && typeof saved.sounds === "object" ? saved.sounds : {};
    for (const name of NAMES) Object.assign(m.sounds[name], wellFormed(sounds[name]));

    const lanes = Array.isArray(saved.lanes) && saved.lanes.length === LANES ? saved.lanes : null;
    const names = lanes ? lanes.map((lane) => lane && lane.sound) : [];
    if (lanes && names.every((name) => NAMES.includes(name)) && new Set(names).size === LANES) {
      lanes.forEach((lane, l) => {
        const own = lane.own && typeof lane.own === "object" ? lane.own : {};
        m.lanes[l].sound = lane.sound;
        m.lanes[l].steps.forEach((step, i) => {
          step.on = typeof lane.on === "string" && lane.on[i] === "1";
          step.own = wellFormed(own[i]);
        });
      });
    }

    if (Number.isFinite(saved.bpm)) m.bpm = Math.min(BPM.max, Math.max(BPM.min, Math.round(saved.bpm)));
    if (NAMES.includes(saved.shown)) m.shown = saved.shown;
    return m;
  }

  const Model = {
    NAMES, USERS, LANES, STEPS, BPM, blank, shipped, isUser, keyOf, hasOwn, decayByHand,
    fresh, pickedStep, stepValues, shownValues, write, show, pick, letGo, taken, setLane,
    resetPreset, clearStep, toSaved, fromSaved,
  };

  if (typeof module !== "undefined" && module.exports) module.exports = Model;
  else root.Model = Model;
})(typeof self !== "undefined" ? self : this);
