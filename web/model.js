// The page's data: the sounds, three lanes of 16 steps, the BPM, and what the sliders are changing.
// Nothing here touches the page or makes sound, so node can run it.

(function (root) {
  "use strict";

  const inNode = typeof require === "function";
  const Synth = inNode ? require("./synth.js") : root.Synth;
  const Controls = inNode ? require("./controls.js") : root.Controls;
  const Patches = inNode ? require("./patches.js") : root.Patches;
  const Sequencer = inNode ? require("./sequencer.js") : root.Sequencer;

  const NAMES = Patches.PATCHES.map((p) => p.name);
  const LANES = 3, STEPS = Sequencer.STEPS;
  // The pattern a first visit finds, and the one Reset sequencer gives back.
  const DEFAULT_PATTERN = [
    { sound: "Patch 10", on: [0] },
    { sound: "Patch 2", on: [4, 12] },
    { sound: "808 kick", on: [0, 4, 8, 12] },
  ];
  const BPM = { min: 40, max: 240, start: 120 };

  // The choices each dropdown among the sliders offers.
  const CHOICES = Object.fromEntries(Controls.picks().map((c) => [c.id, c.options.map((o) => o.id)]));

  // Quantize holds a repeat time to one of these lengths. Most of them do not divide the
  // pattern's four-step beat evenly, which is what sets the repeats against the beat:
  // a beat split in 3, 5, 6 or 7, and gaps of 1.5, 3, 5, 6 and 7 steps.
  const BEAT_SPLITS = [16, 12, 8, 7, 6, 5, 3];
  const STEP_COUNTS = [1, 1.5, 2, 3, 4, 5, 6, 7, 8];
  const GRID = BEAT_SPLITS.map((n) => ({ steps: Sequencer.STEPS_PER_BEAT / n, label: "beat ÷ " + n }))
    .concat(STEP_COUNTS.map((n) => ({ steps: n, label: n + (n === 1 ? " step" : " steps") })));
  const REPEAT_TIME = Controls.all().find((c) => c.id === "bounceGap");
  const CUTOFF = Controls.all().find((c) => c.id === "cutoff");

  // Settings that belong to a sound as a whole. A step cannot hold its own.
  const SOUND_ONLY = ["bounceQuantize"];

  // A blank sound. Reset sliders gives one. Its sub oscillator and its repeats are switched on.
  const blank = () => Object.assign({}, Synth.DEFAULTS, { bounceQuantize: 0, thumpOn: 1, bounceOn: 1 });
  const KEYS = Object.keys(blank());

  // The values a sound ships with.
  function shipped(name) {
    const patch = Patches.PATCHES.find((p) => p.name === name);
    return patch ? Object.assign(blank(), Patches.settingsOf(patch)) : blank();
  }

  // One text for one set of values, whatever order they were set in.
  const keyOf = (values) => JSON.stringify(KEYS.map((k) => values[k]));

  // The settings in `values` that differ from `base`.
  function changes(values, base) {
    const out = {};
    for (const k of KEYS) if (values[k] !== base[k]) out[k] = values[k];
    return out;
  }

  const hasOwn = (step) => Object.keys(step.own).length > 0;

  // The grid length nearest to `ms` at this BPM, among those the repeat time slider can reach:
  // its time in ms and its name.
  function quantized(ms, bpm) {
    const step = 1000 * Sequencer.stepSeconds(bpm);
    const far = (g) => Math.abs(Math.log(g.ms / ms));
    return GRID.map((g) => ({ ms: g.steps * step, label: g.label }))
      .filter((g) => g.ms >= REPEAT_TIME.min && g.ms <= REPEAT_TIME.max)
      .reduce((best, g) => (far(g) < far(best) ? g : best));
  }

  // The values a sound is worked out from. A quantized repeat time takes its grid length.
  // A sub oscillator that is off has no level, and repeats that are off have no number.
  // The stored values stay as they were, so switching back gives them again.
  function heard(values, bpm) {
    const out = Object.assign({}, values);
    if (values.bounceQuantize) out.bounceGap = quantized(values.bounceGap, bpm).ms;
    if (!values.thumpOn) out.thump = 0;
    if (!values.bounceOn) out.bounces = 0;
    return out;
  }

  // The sequencer as a first visit finds it: the default pattern, with no step holding its own values.
  const freshLanes = () => DEFAULT_PATTERN.map((lane) => ({
    sound: lane.sound,
    steps: Array.from({ length: STEPS }, (_, s) => ({ on: lane.on.includes(s), own: {} })),
  }));

  function resetSequencer(m) {
    m.lanes = freshLanes();
    m.bpm = BPM.start;
    m.picked = null;
  }

  // A first visit: every sound as shipped and the sequencer fresh.
  function fresh() {
    return {
      sounds: Object.fromEntries(NAMES.map((name) => [name, shipped(name)])),
      lanes: freshLanes(),
      bpm: BPM.start,
      shown: NAMES[0],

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

  // Sets one of the shown sound's settings on the sound itself, picked step or not.
  function setForSound(m, key, value) {
    m.sounds[m.shown][key] = value;
  }

  // The value a slider goes back to: the shown sound's for a picked step, and the one the
  // sound shipped with if no step is picked.
  const restValue = (m, key) => (pickedStep(m) ? m.sounds[m.shown] : shipped(m.shown))[key];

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

  // A lane that takes a new sound loses its steps' own values. Its steps stay on or off.
  // The sliders then show the lane's new sound.
  function setLane(m, lane, name) {
    if (!NAMES.includes(name) || taken(m, lane).includes(name)) return false;
    m.lanes[lane].sound = name;
    for (const step of m.lanes[lane].steps) step.own = {};
    show(m, name);
    return true;
  }

  function resetPatch(m) {
    m.sounds[m.shown] = shipped(m.shown);
  }

  // A step that is off turns on, and the sliders show its lane's sound. A step that is on
  // gets picked. The picked step turns off.
  function pressStep(m, lane, step) {
    const pressed = m.lanes[lane].steps[step];
    if (!pressed.on) {
      pressed.on = true;
      show(m, m.lanes[lane].sound);
    } else if (pressed !== pickedStep(m)) {
      pick(m, lane, step);
    } else {
      pressed.on = false;
      letGo(m);
    }
  }

  // The step plays its lane's sound again. The sliders show that sound, unless the step is
  // the picked one, which stays picked.
  function clearStep(m, lane, step) {
    m.lanes[lane].steps[step].own = {};
    if (m.lanes[lane].steps[step] !== pickedStep(m)) show(m, m.lanes[lane].sound);
  }

  // Whether a patch differs from the values it shipped with.
  const edited = (m, name) => Object.keys(changes(m.sounds[name], shipped(name))).length > 0;

  // ── Saving ───────────────────────────────────────────────────────────────

  // Only what differs from the shipped sounds is kept, so an untouched patch follows the page's latest values.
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

  const valid = (key, v) => (key in CHOICES ? CHOICES[key].includes(v) : Number.isFinite(v));

  // Data saved by an older page names two settings differently. The low-pass was a pulse
  // length in ms, and the cutoff in Hz is 1000 over it. Even partials was how far the even
  // partials were turned down, and their level is 100 less that.
  function renamed(values) {
    const now = Object.assign({}, values);
    if (!("cutoff" in now) && now.contactMs > 0) now.cutoff = Math.min(CUTOFF.max, Math.max(CUTOFF.min, 1000 / now.contactMs));
    if (!("evens" in now) && Number.isFinite(now.oddEven)) now.evens = Math.min(100, Math.max(0, 100 - now.oddEven));
    return now;
  }

  // Data saved while patches were called presets names ten of them "Preset 1" to "Preset 10".
  const nameNow = (name) => (typeof name === "string" ? name.replace(/^Preset (\d+)$/, "Patch $1") : name);

  function wellFormed(values) {
    const out = {};
    if (values && typeof values === "object") {
      const now = renamed(values);
      for (const k of KEYS) if (k in now && valid(k, now[k])) out[k] = now[k];
    }
    return out;
  }

  // Keeps every well-formed part of saved data and starts the rest fresh.
  function fromSaved(saved) {
    const m = fresh();
    if (!saved || typeof saved !== "object") return m;

    const sounds = {};
    if (saved.sounds && typeof saved.sounds === "object") {
      for (const [name, values] of Object.entries(saved.sounds)) sounds[nameNow(name)] = values;
    }
    for (const name of NAMES) Object.assign(m.sounds[name], wellFormed(sounds[name]));

    const lanes = Array.isArray(saved.lanes) && saved.lanes.length === LANES ? saved.lanes : null;
    const names = lanes ? lanes.map((lane) => lane && nameNow(lane.sound)) : [];
    if (lanes && names.every((name) => NAMES.includes(name)) && new Set(names).size === LANES) {
      lanes.forEach((lane, l) => {
        const own = lane.own && typeof lane.own === "object" ? lane.own : {};
        m.lanes[l].sound = names[l];
        m.lanes[l].steps.forEach((step, i) => {
          step.on = typeof lane.on === "string" && lane.on[i] === "1";
          step.own = wellFormed(own[i]);
          for (const key of SOUND_ONLY) delete step.own[key];
        });
      });
    }

    if (Number.isFinite(saved.bpm)) m.bpm = Math.min(BPM.max, Math.max(BPM.min, Math.round(saved.bpm)));
    if (NAMES.includes(nameNow(saved.shown))) m.shown = nameNow(saved.shown);
    return m;
  }

  const Model = {
    NAMES, LANES, STEPS, BPM, blank, shipped, keyOf, hasOwn, quantized, heard,
    fresh, pickedStep, stepValues, shownValues, write, setForSound, restValue, show, pick, letGo, taken, setLane,
    resetPatch, pressStep, clearStep, resetSequencer, edited, toSaved, fromSaved,
  };

  if (typeof module !== "undefined" && module.exports) module.exports = Model;
  else root.Model = Model;
})(typeof self !== "undefined" ? self : this);
