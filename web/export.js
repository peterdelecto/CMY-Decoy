// The sound files the page saves: the bytes of a WAV file, and the pattern as one bar that loops.

(function (root) {
  "use strict";

  const inNode = typeof require === "function";
  const Synth = inNode ? require("./synth.js") : root.Synth;
  const Sequencer = inNode ? require("./sequencer.js") : root.Sequencer;
  const Engine = inNode ? require("./engine.js") : root.Engine;

  // A file holds one channel of 16-bit whole numbers after a header of this many bytes.
  const BYTES = 2;
  const HEADER = 44;
  const TOP = 2 ** (8 * BYTES - 1) - 1;

  // The bytes of a mono WAV file. `samples` run from -1 to 1.
  function wav(samples, rate) {
    const size = samples.length * BYTES;
    const view = new DataView(new ArrayBuffer(HEADER + size));
    const word = (at, text) => {
      for (let i = 0; i < text.length; i++) view.setUint8(at + i, text.charCodeAt(i));
    };

    word(0, "RIFF");
    view.setUint32(4, HEADER - 8 + size, true);
    word(8, "WAVEfmt ");

    // The format: 16 bytes of it, whole numbers, one channel, then the rates and sizes.
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, rate, true);
    view.setUint32(28, rate * BYTES, true);
    view.setUint16(32, BYTES, true);
    view.setUint16(34, 8 * BYTES, true);

    word(36, "data");
    view.setUint32(40, size, true);
    for (let i = 0; i < samples.length; i++) {
      view.setInt16(HEADER + i * BYTES, Math.round(TOP * Math.max(-1, Math.min(1, samples[i]))), true);
    }
    return view.buffer;
  }

  // One bar of the pattern as it sounds on every time round after the first, so the end of
  // the bar runs into its start. `steps` holds, for each step of each lane, a sound
  // { values, gains } or null.
  function loop(steps, bpm) {
    const machine = new Engine.Machine(steps.length);
    steps.forEach((lane, l) => lane.forEach((sound, s) => {
      if (sound) machine.handle({ type: "step", lane: l, step: s, sound });
    }));
    machine.handle({ type: "bpm", bpm });
    machine.handle({ type: "play" });

    // The engine plays two bars and the second is kept. It opens with the sounds still
    // ringing from the first.
    const lead = Math.round(Engine.START_S * Synth.SR);
    const bar = Math.round(Sequencer.STEPS * Sequencer.stepSeconds(bpm) * Synth.SR);
    const out = new Float32Array(lead + 2 * bar);
    machine.process(out);
    return out.subarray(lead + bar).map((x) => Sequencer.limit(x));
  }

  const Export = { wav, loop };

  if (typeof module !== "undefined" && module.exports) module.exports = Export;
  else root.Export = Export;
})(typeof self !== "undefined" ? self : this);
