// The sounds the page ships with.
//
// A preset that holds ringLow and ringHigh has its two decay times set by hand.
// Any other preset takes its decay times from its overall decay, which is `material`.

(function (root) {
  "use strict";

  const Synth = typeof require === "function" ? require("./synth.js") : root.Synth;

  const PRESETS = [
    {
      name: "Preset 1",
      set: {
        wave: "triangle", contactMs: 0.24041967, position: 31.6,
        pitch: 167.92241, count: 24, spacing: 102.6, tilt: 0.888,
        material: 49.5, ringLow: 2.0625214, ringHigh: 0.062552882,
        twin: 0, fm: 0.68644, drop: 1.488, dropMs: 19.997237, stagger: 100, swell: 0, fold: 7.9,
        bounces: 12, bounceGap: 500,
      },
    },
    {
      name: "Preset 2",
      set: {
        wave: "triangle", contactMs: 0.05, position: 31.6,
        pitch: 16.924365, count: 24, spacing: 43.2, tilt: 1.068,
        material: 49.5, ringLow: 0.92661324, ringHigh: 106.82909,
        twin: 200, fm: 10, drop: 0, dropMs: 5, stagger: 100, swell: 0, fold: 100,
        bounces: 0, bounceGap: 20,
      },
    },
    {
      name: "Preset 3",
      set: {
        wave: "sine", contactMs: 0.15957689, position: 23.8,
        pitch: 51.894744, count: 24, spacing: 72.9, tilt: 0.906,
        material: 49.5, ringLow: 1.9412252, ringHigh: 0.00017446489,
        twin: 0, fm: 0, drop: 0, dropMs: 5, stagger: 15.5236, swell: 500, fold: 100,
        bounces: 0, bounceGap: 20,
      },
    },
    {
      name: "Preset 4",
      set: {
        wave: "sine", contactMs: 0.05, position: 28.2,
        pitch: 674.15638, count: 4, spacing: 28.95, tilt: -9.606,
        material: 17.7, ringLow: 0.18719901, ringHigh: 9.4633259,
        twin: 0, fm: 0, drop: 0, dropMs: 60, stagger: 0, swell: 0, fold: 0,
        bounces: 0, bounceGap: 150,
      },
    },
    {
      name: "Preset 5",
      set: {
        wave: "sine", contactMs: 2.233418, position: 40.2,
        pitch: 310.23415, count: 24, spacing: 100, tilt: -2.8,
        material: 0, ringLow: 0.064152256, ringHigh: 16.141519,
        twin: 0, fm: 0, drop: 24, dropMs: 500, stagger: 100, swell: 0, fold: 100,
        bounces: 12, bounceGap: 150,
      },
    },
    {
      name: "Preset 6",
      set: {
        wave: "sine", contactMs: 0.4, position: 44.5,
        pitch: 116.34006, count: 12, spacing: 57.75, tilt: -2.514,
        material: 40, ringLow: 0.15548557, ringHigh: 400,
        twin: 0, fm: 0, drop: 0, dropMs: 60, stagger: 8.7616, swell: 18.05, fold: 29.9,
        bounces: 0, bounceGap: 150,
      },
    },
    {
      name: "Preset 7",
      set: {
        wave: "saw", contactMs: 0.24041967, position: 31.6,
        pitch: 84.266692, count: 24, spacing: 89.55, tilt: 6,
        material: 41, ringLow: 0.32913321, ringHigh: 75.039676,
        twin: 200, fm: 0.17956, drop: 0.6, dropMs: 19.997237, stagger: 24.5025, swell: 0.45, fold: 3.9,
        bounces: 12, bounceGap: 37.224804,
      },
    },
    {
      name: "Preset 8",
      set: {
        wave: "sine", contactMs: 0.24041967, position: 31.6,
        pitch: 3970.7355, count: 24, spacing: 102.6, tilt: 0.888,
        material: 68.8, ringLow: 0.74513362, ringHigh: 65.059075,
        twin: 200, fm: 0, drop: 0, dropMs: 19.997237, stagger: 24.5025, swell: 0, fold: 3.9,
        bounces: 12, bounceGap: 286.50116,
      },
    },
    {
      name: "Preset 9",
      set: {
        wave: "noise", contactMs: 0.37, position: 32,
        pitch: 1207, count: 6, spacing: 1, tilt: 1.8, pulseWidth: 25,
        material: 60, ringLow: 0.039620203, ringHigh: 15.182218,
        twin: 649, fm: 0.34969, drop: 0, dropMs: 60, stagger: 2, swell: 0, hold: 168.507, fold: 86.9,
        bounces: 12, bounceGap: 110, bounceSpeed: 6, bounceFade: 9.94, bouncePitch: -7.104, bounceScatter: 28.9,
        thump: 54.9, thumpPitch: 40.936801, thumpRing: 58,
      },
    },
    {
      name: "Preset 10",
      set: {
        wave: "pulse", contactMs: 0.4, position: 0,
        pitch: 76.692731, count: 24, spacing: 90, tilt: 1.59, pulseWidth: 42.992,
        material: 100, ringLow: 2.4907253, ringHigh: 193.503,
        twin: 0, fm: 0, drop: -24, dropMs: 5, stagger: 64.1601, swell: 0, hold: 0, fold: 0,
        bounces: 40, bounceGap: 500, bounceSpeed: 19.98, bounceFade: 23.94, bouncePitch: -0.048, bounceScatter: 0,
        thump: 0, thumpPitch: 80, thumpRing: 20,
      },
    },
    {
      name: "Preset 11",
      set: {
        wave: "pulse", contactMs: 0.90150887, position: 45.75,
        pitch: 76.692731, count: 24, spacing: 90, tilt: 1.59, pulseWidth: 42.992,
        material: 24.2,
        twin: 0, fm: 0, drop: -24, dropMs: 5, stagger: 0.5184, swell: 0, hold: 0, fold: 0,
        bounces: 40, bounceGap: 500, bounceSpeed: 29.94, bounceFade: 0, bouncePitch: 4.992, bounceScatter: 0, bounceQuantize: 1,
        thump: 0, thumpPitch: 80, thumpRing: 20,
      },
    },
    {
      name: "Coin in a mug",
      set: {
        contactMs: 0.1, position: 10,
        pitch: 1850, count: 4, spacing: 46, tilt: -4,
        ringLow: 0.22, ringHigh: 43.5,
        twin: 104,
        bounces: 6, bounceGap: 90,
      },
    },
    {
      name: "Cartoon water drop",
      set: {
        pitch: 1100, count: 1,
        material: 12,
        drop: -14, dropMs: 25, swell: 4,
      },
    },
    {
      name: "Subway bing bong",
      set: {
        contactMs: 1,
        pitch: 554.37, count: 2, spacing: 0, tilt: -8,
        ringLow: 0.7, ringHigh: 100,
        swell: 5,
        bounces: 1, bounceGap: 450, bounceSpeed: 0, bounceFade: 0, bouncePitch: -4,
      },
    },
    {
      name: "Guiro",
      set: {
        wave: "noise", contactMs: 0.1,
        pitch: 1800, count: 3, spacing: 40, tilt: 0,
        ringLow: 0.02, ringHigh: 100,
        bounces: 12, bounceGap: 22, bounceSpeed: 4, bounceFade: 3, bouncePitch: 0.3,
      },
    },
    {
      name: "Gong",
      set: {
        contactMs: 1, position: 28,
        pitch: 62, count: 24, spacing: 55, tilt: -0.4,
        ringLow: 10, ringHigh: 25,
        twin: 9, stagger: 30, swell: 250,
      },
    },
    {
      name: "808 kick",
      set: {
        contactMs: 0.1,
        pitch: 80, count: 1,
        material: 60,
        drop: 20, dropMs: 15,
      },
    },
    {
      name: "Tambourine",
      set: {
        wave: "noise", contactMs: 0.05,
        pitch: 6451.6129, count: 2, spacing: 0, tilt: -1,
        material: 76, ringLow: 0.89955544, ringHigh: 71.520545,
        twin: 500,
      },
    },
  ];

  const byHand = (preset) => "ringLow" in preset.set;

  // Every setting of the page with this preset loaded.
  function settingsOf(preset) {
    const ring = byHand(preset) ? {} : Synth.materialToRing(preset.set.material / 100);
    return Object.assign({}, Synth.DEFAULTS, preset.set, ring);
  }

  const Presets = { PRESETS, byHand, settingsOf };

  if (typeof module !== "undefined" && module.exports) module.exports = Presets;
  else root.Presets = Presets;
})(typeof self !== "undefined" ? self : this);
