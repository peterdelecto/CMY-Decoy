// Plays the lanes in time, and joins every sound at one soft limiter.
// Steps are timed against the audio clock, so the tempo does not drift.

(function (root) {
  "use strict";

  const STEPS = 16;
  const STEPS_PER_BEAT = 4;

  // Steps are lined up this far ahead of the clock, and the line is topped up this often.
  const AHEAD_S = 0.1;
  const TICK_MS = 25;

  // A hidden tab runs its timers about once a second, so it lines up further ahead.
  const AHEAD_HIDDEN_S = 1.5;

  // Play starts this long after the press, so step 1 is not late.
  const START_S = 0.05;

  // The old hit fades over this long when a new one starts on the same voice.
  const CUT_S = 0.004;

  // The limiter leaves a level up to KNEE untouched and bends anything louder toward 1.
  // Every single hit peaks at or below KNEE. MOST is the level of four at once.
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

  // Where the lanes and the Hit button join. Three hits landing together cannot clip.
  function mixOf(audio) {
    const mix = audio.createGain();
    const shaper = audio.createWaveShaper();
    mix.gain.value = 1 / MOST;
    shaper.curve = limitCurve();
    mix.connect(shaper).connect(audio.destination);
    return mix;
  }

  // One voice plays one sound at a time. A new hit cuts the one before it.
  function voiceOf(audio, out) {
    let hits = [];

    function cut(at) {
      const last = hits[hits.length - 1];
      if (!last) return;
      last.gain.gain.setTargetAtTime(0, at, CUT_S);
      last.source.stop(at + 10 * CUT_S);
    }

    function play(buffer, at) {
      cut(at);
      const source = audio.createBufferSource();
      const gain = audio.createGain();
      const hit = { source, gain, at, ends: at + buffer.duration };
      source.buffer = buffer;
      source.connect(gain).connect(out);
      source.onended = () => {
        hits = hits.filter((other) => other !== hit);
        gain.disconnect();
      };
      source.start(at);
      hits.push(hit);
    }

    // Drops every hit that has not started. The one that has started plays to its end.
    function drop() {
      const now = audio.currentTime;
      for (const hit of hits) {
        if (hit.at <= now) continue;
        hit.source.onended = null;
        hit.source.stop();
        hit.gain.disconnect();
      }
      hits = hits.filter((hit) => hit.at <= now);
      const last = hits[hits.length - 1];
      if (!last) return;
      last.gain.gain.cancelScheduledValues(now);
      last.source.stop(last.ends + 1);
    }

    return { play, cut, drop };
  }

  // `pattern` gives the lane count, the BPM and the sound of each step:
  // { lanes, bpm(), bufferFor(lane, step) }, where bufferFor gives null for a step that is off.
  function create(audio, out, pattern) {
    const voices = Array.from({ length: pattern.lanes }, () => voiceOf(audio, out));
    let timer = null;
    let step = 0;
    let due = 0;
    let lit = [];

    function line(until) {
      // After a stall the steps that were missed stay silent, and the beat keeps its place.
      while (due < audio.currentTime) {
        due += stepSeconds(pattern.bpm());
        step = (step + 1) % STEPS;
      }
      while (due < until) {
        for (let l = 0; l < voices.length; l++) {
          const buffer = pattern.bufferFor(l, step);
          if (buffer) voices[l].play(buffer, due);
        }
        lit.push({ step, at: due });
        due += stepSeconds(pattern.bpm());
        step = (step + 1) % STEPS;
      }
    }

    function tick() {
      const hidden = typeof document !== "undefined" && document.hidden;
      line(audio.currentTime + (hidden ? AHEAD_HIDDEN_S : AHEAD_S));
    }

    function start() {
      step = 0;
      due = audio.currentTime + START_S;
      lit = [];
      tick();
      timer = setInterval(tick, TICK_MS);
    }

    function stop() {
      clearInterval(timer);
      timer = null;
      lit = [];
      for (const voice of voices) voice.drop();
    }

    // Lines up steps this much further ahead, before work that will hold the page up.
    function lineAhead(seconds) {
      if (timer !== null) line(audio.currentTime + AHEAD_S + seconds);
    }

    // The newest step whose time has come, or -1 when none has since the last call.
    function litStep() {
      let newest = -1;
      while (lit.length && lit[0].at <= audio.currentTime) newest = lit.shift().step;
      return newest;
    }

    return { start, stop, lineAhead, litStep, playing: () => timer !== null };
  }

  const Sequencer = { STEPS, STEPS_PER_BEAT, KNEE, MOST, stepSeconds, limit, limitCurve, mixOf, voiceOf, create };

  if (typeof module !== "undefined" && module.exports) module.exports = Sequencer;
  else root.Sequencer = Sequencer;
})(typeof self !== "undefined" ? self : this);
