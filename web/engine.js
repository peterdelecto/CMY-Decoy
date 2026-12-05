// The drum machine's sound, made live on the audio thread: the step clock, one voice for
// each lane and one for the Trigger button. The page sends it values, and a value that
// changes is heard in the sounds already playing. It sends back each step as it sounds,
// and each sound as it starts and ends, with the audio clock's time of the sample it happened on.

(function engineModule(root) {
  "use strict";

  const inNode = typeof require === "function";
  const Synth = inNode ? require("./synth.js") : root.Synth;
  const Sequencer = inNode ? require("./sequencer.js") : root.Sequencer;

  // The name the audio thread knows the machine by.
  const NAME = "cmy-decoy";

  // Play starts this long after the press, so step 1 is not late.
  const START_S = 0.05;

  // A new trigger cuts the sound before it on the same voice. The old sound fades with this
  // time constant and is dropped after CUT_ENDS of them.
  const CUT_S = 0.004;
  const CUT_ENDS = 10;

  // The machine makes sound this many samples at a time at most.
  const STRETCH = 128;

  // A sound is { values, gains }: the values the synth works from, and the levels
  // Synth.render() gave for them. Without levels a sound keeps the last ones it had,
  // marked stale, and its voice holds itself inside the limits until the true ones arrive.
  const withGains = (sound, last) => (sound && !sound.gains && last ? { values: sound.values, gains: last.gains, stale: true } : sound);

  class Machine {
    constructor(lanes) {
      // One voice a lane, then the Trigger button's.
      this.slots = Array.from({ length: lanes + 1 }, () => ({ voice: null, step: -1, fading: [] }));
      this.button = this.slots[lanes];
      this.steps = Array.from({ length: lanes }, () => new Array(Sequencer.STEPS).fill(null));
      this.shown = null;
      this.bpm = 120;
      this.playing = false;
      this.step = 0;

      // Samples since Play, and the sample the next step lands on.
      this.clock = 0;
      this.nextAt = 0;
      this.buf = new Float64Array(STRETCH);

      // What happened in the samples being made, each with how many samples in it happened.
      this.reports = [];
      this.at = 0;
    }

    report(type, more) {
      this.reports.push(Object.assign({ type, at: this.at }, more));
    }

    // A new sound on a voice. The one before it fades out.
    start(slot, sound, step) {
      if (slot.voice) slot.fading.push({ voice: slot.voice, level: 1 });
      slot.voice = new Synth.Voice(sound.values, sound.gains, sound.stale);
      slot.step = step;
      this.report("started", { voice: this.slots.indexOf(slot), step });
    }

    cut(slot) {
      if (!slot.voice) return;
      slot.fading.push({ voice: slot.voice, level: 1 });
      this.end(slot);
    }

    // A voice has no sound any more: its sound ran out, or it was cut with no new one.
    end(slot) {
      slot.voice = null;
      this.report("ended", { voice: this.slots.indexOf(slot) });
    }

    handle(message) {
      if (message.type === "step") {
        const { lane, step } = message;
        const sound = withGains(message.sound, this.steps[lane][step]);
        this.steps[lane][step] = sound;

        // The step's sound is playing: it takes the new values where it is.
        const slot = this.slots[lane];
        if (sound && slot.voice && slot.step === step) slot.voice.set(sound.values, sound.gains, sound.stale);
      } else if (message.type === "shown") {
        this.shown = withGains(message.sound, this.shown);
        if (this.button.voice) this.button.voice.set(this.shown.values, this.shown.gains, this.shown.stale);
      } else if (message.type === "trigger") {
        this.shown = message.sound;
        this.start(this.button, this.shown, -1);
      } else if (message.type === "cut") {
        this.cut(this.button);
      } else if (message.type === "bpm") {
        this.bpm = message.bpm;
      } else if (message.type === "play") {
        this.playing = true;
        this.step = 0;
        this.clock = 0;
        this.nextAt = START_S * Synth.SR;
      } else if (message.type === "stop") {
        // The sounds that have started play to their end.
        this.playing = false;
      }
    }

    // Adds one voice's next `n` samples to `out`, from `off` on.
    mix(slot, out, off, n) {
      const buf = this.buf;
      if (slot.voice) {
        slot.voice.fill(buf, 0, n);
        for (let i = 0; i < n; i++) out[off + i] += buf[i];
        if (slot.voice.done) this.end(slot);
      }
      if (!slot.fading.length) return;
      const fade = Math.exp(-1 / (CUT_S * Synth.SR));
      for (const old of slot.fading) {
        old.voice.fill(buf, 0, n);
        for (let i = 0; i < n; i++) {
          out[off + i] += old.level * buf[i];
          old.level *= fade;
        }
      }
      slot.fading = slot.fading.filter((old) => !old.voice.done && old.level > Math.exp(-CUT_ENDS));
    }

    // Fills `out` with the next samples, and gives back what happened in them.
    process(out) {
      out.fill(0);
      while (this.at < out.length) {
        let n = Math.min(STRETCH, out.length - this.at);
        if (this.playing) {
          const due = Math.round(this.nextAt);
          if (this.clock >= due) {
            this.steps.forEach((lane, l) => {
              if (lane[this.step]) this.start(this.slots[l], lane[this.step], this.step);
            });
            this.report("lit", { step: this.step });
            this.step = (this.step + 1) % Sequencer.STEPS;
            this.nextAt += Sequencer.stepSeconds(this.bpm) * Synth.SR;
            continue;
          }
          n = Math.min(n, due - this.clock);
          this.clock += n;
        }
        for (const slot of this.slots) this.mix(slot, out, this.at, n);
        this.at += n;
      }
      const reports = this.reports;
      this.reports = [];
      this.at = 0;
      return reports;
    }
  }

  // The reports of samples whose first one sounds at `time` on the audio clock, each with its own time.
  const timed = (reports, time) => reports.map((r) => Object.assign(r, { time: time + r.at / Synth.SR }));

  // On the audio thread the machine fills the output and talks to the page.
  if (typeof registerProcessor === "function") {
    registerProcessor(NAME, class extends AudioWorkletProcessor {
      constructor(options) {
        super();
        this.machine = new Machine(options.processorOptions.lanes);

        // Messages given with the node are in place before the first sample.
        for (const message of options.processorOptions.messages || []) this.machine.handle(message);
        this.port.onmessage = (event) => this.machine.handle(event.data);
      }

      process(inputs, outputs) {
        for (const report of timed(this.machine.process(outputs[0][0]), currentTime)) this.port.postMessage(report);
        return true;
      }
    });
  }

  // This file as text, for the audio thread.
  const source = "(" + engineModule + ")(globalThis);";

  const Engine = { NAME, START_S, CUT_S, Machine, timed, source };

  if (typeof module !== "undefined" && module.exports) module.exports = Engine;
  else root.Engine = Engine;
})(typeof self !== "undefined" ? self : this);
