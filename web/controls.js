// Every slider on the page: its range, its unit and what it changes.
// The page builds itself from this list and tools/check_web_synth.py reads it.
//
// scale "lin" is even steps, "log" is even ratios, "sq" is fine steps near zero.

(function (root) {
  "use strict";

  const WAVES = [
    { id: "sine", label: "Sine" },
    { id: "square", label: "Square" },
    { id: "pulse", label: "Pulse" },
    { id: "octaves", label: "Octave stack" },
    { id: "noise", label: "Noise band" },
    { id: "triangle", label: "Triangle" },
    { id: "saw", label: "Saw" },
  ];

  const GROUPS = [
    {
      title: "Push",
      about: "The instant the striker touches the bar.",
      controls: [
        { id: "strength", label: "Hit strength", unit: "%", min: 5, max: 100, scale: "lin", digits: 0,
          about: "Louder, with a slightly shorter contact. Every hit is levelled to the same peak first." },
        { id: "contactMs", label: "Contact time", unit: "ms", min: 0.05, max: 5, scale: "log", digits: 2,
          about: "How long the striker touches the bar. A shorter contact lets more high partials through." },
        { id: "position", label: "Hit position", unit: "%", min: 0, max: 50, scale: "lin", digits: 1,
          about: "Where the hit lands, from the end of the bar (0) to the middle (50). A partial goes quiet where it does not move." },
      ],
    },
    {
      title: "Bar",
      about: "Which partials the bar has and how loud each one is.",
      controls: [
        { id: "pitch", label: "Lowest pitch", unit: "Hz", min: 30, max: 4000, scale: "log", digits: 0,
          about: "Moves every partial together." },
        { id: "size", label: "Size", unit: "×", min: 0.25, max: 8, scale: "log", digits: 2,
          about: "A bigger bar is lower and rings longer." },
        { id: "count", label: "Number of partials", unit: "", min: 1, max: 24, scale: "lin", digits: 0, whole: true,
          about: "How many partials ring." },
        { id: "spacing", label: "Partial spacing", unit: "%", min: 0, max: 150, scale: "lin", digits: 0,
          about: "0 spaces the partials evenly, like a string. 100 is a bar. Past 100 they spread wider." },
        { id: "tilt", label: "Loudness tilt", unit: "dB per partial", min: -12, max: 6, scale: "lin", digits: 1,
          about: "How much louder each partial is than the one below it. Below 0 they get quieter going up." },
      ],
      waves: WAVES,
      waveControls: [
        { id: "pulseWidth", label: "Pulse width", unit: "%", min: 2, max: 50, scale: "lin", digits: 0, onlyFor: "pulse",
          about: "How much of each cycle the pulse stays high. 50 is a square wave. Only the Pulse wave uses it." },
      ],
    },
    {
      title: "Material",
      about: "How long the partials ring. This is what tells wood from metal.",
      controls: [
        { id: "material", label: "Wood to metal", unit: "%", min: 0, max: 100, scale: "lin", digits: 0,
          about: "Moves the two ring times below together, from wood (0) to metal (100)." },
        { id: "ringLow", label: "Ring time, low partials", unit: "s", min: 0.02, max: 10, scale: "log", digits: 2,
          about: "The ring time at the bottom of the pitch range. Ring time is how long a partial takes to fade 60 dB." },
        { id: "ringHigh", label: "Ring time, high partials", unit: "%", min: 1, max: 400, scale: "log", digits: 1,
          about: "The ring time at 5 kHz as a share of the low ring time. Past 100 the high partials outlast the low ones. No partial rings longer than 20 s." },
      ],
    },
    {
      title: "Novel",
      about: "Changes a real bar cannot make.",
      controls: [
        { id: "twin", label: "Twin partials", unit: "cents", min: 0, max: 1200, scale: "sq", digits: 1,
          about: "Gives each partial a twin this far above it. Close twins drift in and out of step, so the ring wobbles. Far twins sound as a second note." },
        { id: "fm", label: "FM between partials", unit: "", min: 0, max: 10, scale: "sq", digits: 2,
          about: "Each partial bends the pitch of the one above it." },
        { id: "drop", label: "Pitch drop", unit: "semitones", min: -24, max: 24, scale: "lin", digits: 1,
          about: "Partials start this far above their pitch and settle down to it. Below 0 they start under it and rise." },
        { id: "dropMs", label: "Pitch drop time", unit: "ms", min: 5, max: 500, scale: "log", digits: 0,
          about: "How long the settling takes." },
        { id: "stagger", label: "Stagger", unit: "ms", min: 0, max: 100, scale: "sq", digits: 1,
          about: "Each partial starts this long after the one below it." },
        { id: "swell", label: "Swell", unit: "ms", min: 0, max: 500, scale: "sq", digits: 0,
          about: "Each partial fades in over this time." },
        { id: "hold", label: "Hold", unit: "ms", min: 0, max: 3000, scale: "sq", digits: 0,
          about: "Each partial stays at full strength this long before it fades, as if blown or bowed." },
        { id: "fold", label: "Fold", unit: "%", min: 0, max: 100, scale: "lin", digits: 0,
          about: "Folds the wave back on itself. A harder hit folds more." },
        { id: "bounces", label: "Bounces", unit: "", min: 0, max: 40, scale: "lin", digits: 0, whole: true,
          about: "Extra hits after the first." },
        { id: "bounceGap", label: "Bounce gap", unit: "ms", min: 20, max: 500, scale: "log", digits: 0,
          about: "The time from the first hit to the first bounce." },
        { id: "bounceSpeed", label: "Bounce speed-up", unit: "%", min: 0, max: 60, scale: "lin", digits: 0,
          about: "How much shorter each gap is than the one before. At 0 the hits are evenly spaced." },
        { id: "bounceFade", label: "Bounce fade", unit: "%", min: 0, max: 70, scale: "lin", digits: 0,
          about: "How much softer each hit is than the one before. At 0 they are all as loud as the first." },
        { id: "bouncePitch", label: "Bounce pitch", unit: "semitones", min: -12, max: 12, scale: "lin", digits: 1,
          about: "How far each extra hit sits above the one before. Below 0 each one is lower." },
        { id: "bounceScatter", label: "Bounce scatter", unit: "%", min: 0, max: 100, scale: "lin", digits: 0,
          about: "Makes the extra hits ragged. Each lands at a random moment, at a random loudness and at a slightly different pitch." },
      ],
    },
    {
      title: "Thump",
      about: "A low tone apart from the ring.",
      controls: [
        { id: "thump", label: "Thump", unit: "%", min: 0, max: 100, scale: "lin", digits: 0,
          about: "How loud the thud is. At 100 it is five times as strong as the ring." },
        { id: "thumpPitch", label: "Thump pitch", unit: "Hz", min: 30, max: 400, scale: "log", digits: 0,
          about: "The pitch of the thud." },
        { id: "thumpRing", label: "Thump ring time", unit: "ms", min: 5, max: 1000, scale: "log", digits: 0,
          about: "How long the thud takes to fade 60 dB." },
      ],
    },
  ];

  const STEPS = 1000;

  // Slider travel 0..1 to a value, and back.
  function toValue(c, travel) {
    if (c.scale === "log") return c.min * (c.max / c.min) ** travel;
    if (c.scale === "sq") return c.min + (c.max - c.min) * travel * travel;
    return c.min + (c.max - c.min) * travel;
  }

  function toTravel(c, value) {
    const v = Math.min(c.max, Math.max(c.min, value));
    if (c.scale === "log") return Math.log(v / c.min) / Math.log(c.max / c.min);
    if (c.scale === "sq") return Math.sqrt((v - c.min) / (c.max - c.min));
    return (v - c.min) / (c.max - c.min);
  }

  // Every slider on the page, in order.
  const all = () => GROUPS.flatMap((g) => g.controls.concat(g.waveControls || []));

  const Controls = { GROUPS, WAVES, STEPS, all, toValue, toTravel };

  if (typeof module !== "undefined" && module.exports) module.exports = Controls;
  else root.Controls = Controls;
})(typeof self !== "undefined" ? self : this);
