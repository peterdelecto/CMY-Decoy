// The step clock's numbers, and the soft limiter where every sound joins.
// engine.js keeps the time, on the audio thread.

(function sequencerModule(root) {
  "use strict";

  const STEPS = 16;
  const STEPS_PER_BEAT = 4;

  // The limiter leaves a level up to KNEE untouched and bends anything louder toward 1.
  // Every single sound peaks at or below KNEE. MOST is the level of four at once.
  const KNEE = 0.8;
  const MOST = 4;
  const CURVE_POINTS = 4097;

  const stepSeconds = (bpm) => 60 / bpm / STEPS_PER_BEAT;

  function limit(x) {
    const level = Math.abs(x);
    if (level <= KNEE) return x;
    return Math.sign(x) * (KNEE + (1 - KNEE) * Math.tanh((level - KNEE) / (1 - KNEE)));
  }

  function limitCurve() {
    const curve = new Float32Array(CURVE_POINTS);
    for (let i = 0; i < CURVE_POINTS; i++) curve[i] = limit(MOST * (2 * i / (CURVE_POINTS - 1) - 1));
    return curve;
  }

  // Where the lanes and the Trigger button join. Three sounds landing together cannot clip.
  function mixOf(audio) {
    const mix = audio.createGain();
    const shaper = audio.createWaveShaper();
    mix.gain.value = 1 / MOST;
    shaper.curve = limitCurve();
    mix.connect(shaper).connect(audio.destination);
    return mix;
  }

  // This file as text, for the audio thread.
  const source = "(" + sequencerModule + ")(globalThis);";

  const Sequencer = { STEPS, STEPS_PER_BEAT, KNEE, MOST, stepSeconds, limit, limitCurve, mixOf, source };

  if (typeof module !== "undefined" && module.exports) module.exports = Sequencer;
  else root.Sequencer = Sequencer;
})(typeof self !== "undefined" ? self : this);
