// Settings the page loads with one click.
//
// A preset that holds ringLow and ringHigh has its ring times set by hand.
// Any other preset takes its ring times from its wood to metal value.

(function (root) {
  "use strict";

  const Synth = typeof require === "function" ? require("./synth.js") : root.Synth;

  const PRESETS = [
    {
      name: "Preset 1",
      set: {
        wave: "triangle", strength: 52.975, contactMs: 0.24041967, position: 31.6,
        pitch: 1343.3793, size: 8, count: 24, spacing: 102.6, tilt: 0.888,
        material: 49.5,
        twin: 0, fm: 0.68644, drop: 1.488, dropMs: 19.997237, stagger: 100, swell: 0, fold: 7.9, bounces: 12, bounceGap: 500,
      },
    },
    {
      name: "Preset 2",
      set: {
        wave: "triangle", strength: 52.975, contactMs: 0.05, position: 31.6,
        pitch: 135.39492, size: 8, count: 24, spacing: 43.2, tilt: 1.068,
        material: 49.5, ringLow: 0.21614018, ringHigh: 100.82917,
        twin: 200, fm: 10, drop: 0, dropMs: 5, stagger: 100, swell: 0, fold: 100, bounces: 0, bounceGap: 20,
      },
    },
    {
      name: "Preset 3",
      set: {
        wave: "sine", strength: 52.975, contactMs: 0.15957689, position: 23.8,
        pitch: 415.15795, size: 8, count: 24, spacing: 72.9, tilt: 0.906,
        material: 49.5, ringLow: 0.4528068, ringHigh: 19.063977,
        twin: 0, fm: 0, drop: 0, dropMs: 5, stagger: 15.5236, swell: 500, fold: 100, bounces: 0, bounceGap: 20,
      },
    },
    {
      name: "Preset 4",
      set: {
        wave: "sine", strength: 80, contactMs: 0.05, position: 28.2,
        pitch: 908.24613, size: 1.3472336, count: 4, spacing: 28.95, tilt: -9.606,
        material: 17.7,
        twin: 0, fm: 0, drop: 0, dropMs: 60, stagger: 0, swell: 0, fold: 0, bounces: 0, bounceGap: 150,
      },
    },
    {
      name: "Preset 5",
      set: {
        wave: "sine", strength: 80, contactMs: 2.233418, position: 40.2,
        pitch: 226.31897, size: 0.72951017, count: 24, spacing: 100, tilt: -2.8,
        material: 0,
        twin: 0, fm: 0, drop: 24, dropMs: 500, stagger: 100, swell: 0, fold: 100, bounces: 12, bounceGap: 150,
      },
    },
    {
      name: "Preset 6",
      set: {
        wave: "sine", strength: 47.94, contactMs: 0.4, position: 44.5,
        pitch: 116.34006, size: 1, count: 12, spacing: 57.75, tilt: -2.514,
        material: 40, ringLow: 0.15548557, ringHigh: 400,
        twin: 0, fm: 0, drop: 0, dropMs: 60, stagger: 8.7616, swell: 18.05, fold: 29.9, bounces: 0, bounceGap: 150,
      },
    },
    {
      name: "Preset 7",
      set: {
        wave: "saw", strength: 52.975, contactMs: 0.24041967, position: 31.6,
        pitch: 30, size: 0.35601255, count: 24, spacing: 89.55, tilt: 6,
        material: 41, ringLow: 0.67818158, ringHigh: 44.638134,
        twin: 200, fm: 0.17956, drop: 0.6, dropMs: 19.997237, stagger: 24.5025, swell: 0.45, fold: 3.9, bounces: 12, bounceGap: 37.224804,
      },
    },
    {
      name: "Preset 8",
      set: {
        wave: "sine", strength: 52.975, contactMs: 0.24041967, position: 31.6,
        pitch: 2730.9564, size: 0.68777091, count: 24, spacing: 102.6, tilt: 0.888,
        material: 68.8,
        twin: 200, fm: 0, drop: 0, dropMs: 19.997237, stagger: 24.5025, swell: 0, fold: 3.9, bounces: 12, bounceGap: 286.50116,
      },
    },
    {
      name: "Coin in a mug",
      set: {
        strength: 85, contactMs: 0.1, position: 10,
        pitch: 1850, count: 4, spacing: 46, tilt: -4,
        ringLow: 0.22, ringHigh: 43.5,
        twin: 104, bounces: 6, bounceGap: 90,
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
      name: "Hotel desk bell",
      set: {
        strength: 85, contactMs: 0.1,
        pitch: 873, count: 7, spacing: 76, tilt: -3,
        ringLow: 10, ringHigh: 20,
      },
    },
    {
      name: "Balloon rub",
      set: {
        wave: "pulse", pulseWidth: 12, strength: 75, contactMs: 2,
        pitch: 700, count: 2, spacing: 0, tilt: -6,
        ringLow: 0.9, ringHigh: 60,
        twin: 35, fm: 0.6, drop: -7, dropMs: 250, swell: 180, bounces: 1, bounceGap: 420, bounceSpeed: 0, bounceFade: 10, bouncePitch: 3,
      },
    },
    {
      name: "Balloon pop",
      set: {
        wave: "noise", strength: 100, contactMs: 0.05,
        pitch: 180, count: 24, spacing: 10, tilt: 0.3,
        ringLow: 0.06, ringHigh: 60,
        twin: 600, drop: 7, dropMs: 8,
      },
    },
    {
      name: "Brick smash",
      set: {
        wave: "noise", strength: 95, contactMs: 0.15, position: 20,
        pitch: 240, count: 24, spacing: 35, tilt: -0.5,
        ringLow: 0.09, ringHigh: 12,
        stagger: 2.5, bounces: 9, bounceGap: 70, bounceSpeed: 12, bounceFade: 22, bouncePitch: 1.5,
      },
    },
    {
      name: "Subway bing bong",
      set: {
        contactMs: 1,
        pitch: 554.37, count: 2, spacing: 0, tilt: -8,
        ringLow: 0.7, ringHigh: 100,
        swell: 5, bounces: 1, bounceGap: 450, bounceSpeed: 0, bounceFade: 0, bouncePitch: -4,
      },
    },
    {
      name: "Guiro",
      set: {
        wave: "noise", strength: 85, contactMs: 0.1,
        pitch: 1800, count: 3, spacing: 40, tilt: 0,
        ringLow: 0.02, ringHigh: 100,
        bounces: 12, bounceGap: 22, bounceSpeed: 4, bounceFade: 3, bouncePitch: 0.3,
      },
    },
    {
      name: "Flexatone",
      set: {
        contactMs: 0.3,
        pitch: 1500, count: 3, spacing: 100, tilt: -8,
        ringLow: 0.3, ringHigh: 50,
        twin: 4, bounces: 12, bounceGap: 75, bounceSpeed: 0, bounceFade: 6, bouncePitch: 0.6,
      },
    },
    {
      name: "Gong",
      set: {
        strength: 90, contactMs: 1.0, position: 28,
        pitch: 62, count: 24, spacing: 55, tilt: -0.4,
        ringLow: 10, ringHigh: 25,
        twin: 9, stagger: 30, swell: 250,
      },
    },
    {
      name: "Basketball bounce",
      set: {
        strength: 90, contactMs: 2,
        pitch: 150, count: 5, spacing: 25, tilt: -5,
        ringLow: 0.3, ringHigh: 3,
        drop: 3, dropMs: 25, bounces: 6, bounceGap: 420, bounceSpeed: 20, bounceFade: 28,
      },
    },
    {
      name: "808 kick",
      set: {
        strength: 95, contactMs: 0.6,
        pitch: 50, count: 1,
        ringLow: 0.9, ringHigh: 100,
        drop: 12, dropMs: 15,
      },
    },
    {
      name: "606 hi-hat",
      set: {
        wave: "noise", contactMs: 0.05,
        pitch: 4000, size: 0.62, count: 2, spacing: 0, tilt: -1,
        ringLow: 0.07, ringHigh: 100,
        twin: 500,
      },
    },
    {
      name: "808 snare",
      set: {
        wave: "noise", strength: 90, contactMs: 0.05,
        pitch: 180, count: 24, spacing: 15, tilt: -0.4,
        ringLow: 0.22, ringHigh: 80,
        twin: 600, drop: 4, dropMs: 15,
      },
    },
    {
      name: "Train horn",
      set: {
        wave: "pulse", pulseWidth: 30, strength: 90, contactMs: 2,
        pitch: 311, count: 2, spacing: 0, tilt: -3,
        ringLow: 2.2, ringHigh: 70,
        twin: 300, drop: -0.7, dropMs: 90, swell: 70,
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
