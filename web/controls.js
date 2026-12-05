// Every slider on the page, in its section: its range, its unit and what it changes.
// The page builds itself from this list and tools/check_web_synth.py reads it.
// A slider's full name is its section's title and then its own, as in Decay, Low partials.
// A section can also hold one on-off button beside its title, its `toggle`.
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
      title: "Exciter",
      about: "The short pulse that starts the partials.",
      controls: [
        { id: "contactMs", label: "Length", unit: "ms", min: 0.05, max: 5, scale: "log", digits: 2,
          about: "The length of the exciter pulse. A shorter pulse has more high-frequency energy, so the high partials are louder." },
        { id: "position", label: "Position", unit: "%", min: 0, max: 50, scale: "lin", digits: 1,
          about: "Scales the loudness of each partial by a fixed pattern. At 0 every partial is at full loudness. At 50 the even-numbered partials are silent." },
      ],
    },
    {
      title: "Partials",
      about: "The pitch and loudness of each partial.",
      controls: [
        { id: "pitch", label: "Lowest pitch", unit: "Hz", min: 15, max: 8000, scale: "log", digits: 0,
          about: "The pitch of the lowest partial. The other partials move with it." },
        { id: "count", label: "Number", unit: "", min: 1, max: 24, scale: "lin", digits: 0, whole: true,
          about: "The number of partials in the bank." },
        { id: "spacing", label: "Spacing", unit: "%", min: 0, max: 150, scale: "lin", digits: 0,
          about: "The pitch ratios between the partials. At 0 they are harmonic, at 1, 2, 3 and 4 times the lowest pitch. At 100 they are inharmonic, at 1, 2.76, 5.40 and 8.93 times. Past 100 they are further apart." },
        { id: "tilt", label: "Loudness tilt", unit: "dB", min: -12, max: 6, scale: "lin", digits: 1,
          about: "How many dB louder each partial is than the one below it. Below 0, each is quieter than the one below it." },
      ],
      waves: WAVES,
      waveControls: [
        { id: "pulseWidth", label: "Pulse width", unit: "%", min: 2, max: 50, scale: "lin", digits: 0, onlyFor: "pulse",
          about: "The share of each cycle the pulse spends high. 50 is a square wave. Only the Pulse wave uses it." },
      ],
    },
    {
      title: "Decay",
      about: "How long each partial takes to fade.",
      controls: [
        { id: "material", label: "Overall", unit: "%", min: 0, max: 100, scale: "lin", digits: 0,
          about: "Sets both decay times below. At 0 the low decay is 0.08 s and the high decay is 8 % of it. At 100 they are 3 s and 72 %." },
        { id: "ringLow", label: "Low partials", unit: "s", min: 0.02, max: 10, scale: "log", digits: 2,
          about: "The decay time of the lowest partials. Decay time is how long a partial takes to fade by 60 dB." },
        { id: "ringHigh", label: "High partials", unit: "%", min: 0.0001, max: 400, scale: "log", digits: 1,
          about: "The decay time of a partial at 5 kHz, as a percentage of the low decay time. Past 100, high partials take longer to fade than low ones. No partial takes longer than 20 s." },
      ],
    },
    {
      title: "Timbre",
      about: "Changes to the tone of the partials.",
      controls: [
        { id: "twin", label: "Detune", unit: "cents", min: 0, max: 1200, scale: "sq", digits: 1,
          about: "Adds a copy of each partial, detuned up by this much. A small detune makes the loudness beat. A large one is heard as a second pitch." },
        { id: "fm", label: "FM amount", unit: "", min: 0, max: 10, scale: "sq", digits: 2,
          about: "Each partial modulates the frequency of the partial above it. Higher values add more sidebands." },
        { id: "fold", label: "Wavefold", unit: "%", min: 0, max: 100, scale: "lin", digits: 0,
          about: "Amplifies the wave up to 8 times and reflects any part that passes full level. This adds new partials." },
      ],
    },
    {
      title: "Pitch bend",
      about: "A move in pitch at the start of the sound.",
      controls: [
        { id: "drop", label: "Amount", unit: "st", min: -24, max: 24, scale: "lin", digits: 1,
          about: "Every partial starts this many semitones from its pitch and moves to it. Above 0 it starts higher and falls. Below 0 it starts lower and rises." },
        { id: "dropMs", label: "Time", unit: "ms", min: 5, max: 500, scale: "log", digits: 0,
          about: "How long the move to the partial's pitch takes." },
      ],
    },
    {
      title: "Repeats (Bounciness)",
      about: "Extra triggers after the first.",
      toggle: { id: "bounceQuantize", label: "Quantize",
                about: "Holds the repeat time to a length tied to the BPM: a beat split in 3, 5, 6, 7, 8, 12 or 16, or a gap of 1 to 8 steps. Most of these set the repeats against the pattern's beat." },
      controls: [
        { id: "bounces", label: "Number", unit: "", min: 0, max: 40, scale: "lin", digits: 0, whole: true,
          about: "How many more times the sound is triggered after the first." },
        { id: "bounceGap", label: "Time", unit: "ms", min: 20, max: 500, scale: "log", digits: 0,
          about: "The time from the first trigger to the first repeat." },
        { id: "bounceSpeed", label: "Speed-up", unit: "%", min: 0, max: 60, scale: "lin", digits: 0,
          about: "How much shorter each gap is than the one before. At 0 the repeats are evenly spaced." },
        { id: "bounceFade", label: "Fade", unit: "%", min: 0, max: 70, scale: "lin", digits: 0,
          about: "How much quieter each repeat is than the one before. At 0 they are all as loud as the first." },
        { id: "bouncePitch", label: "Pitch", unit: "st", min: -12, max: 12, scale: "lin", digits: 1,
          about: "How many semitones higher each repeat is than the one before. Below 0, each is lower." },
        { id: "bounceScatter", label: "Random", unit: "%", min: 0, max: 100, scale: "lin", digits: 0,
          about: "Changes the time, loudness and pitch of each repeat by a random amount." },
      ],
    },
    {
      title: "Amp envelope",
      about: "The loudness of each partial over time: its delay, its attack and its hold. Its decay is in the Decay section.",
      controls: [
        { id: "stagger", label: "Partial delay", unit: "ms", min: 0, max: 100, scale: "sq", digits: 1,
          about: "Each partial starts this long after the one below it." },
        { id: "swell", label: "Attack", unit: "ms", min: 0, max: 500, scale: "sq", digits: 0,
          about: "Each partial fades in over this time." },
        { id: "hold", label: "Hold", unit: "ms", min: 0, max: 3000, scale: "sq", digits: 0,
          about: "Each partial stays at full loudness this long before its decay starts." },
      ],
    },
    {
      title: "Sub oscillator (thump)",
      about: "One low sine added to the sound, apart from the partials.",
      controls: [
        { id: "thump", label: "Level", unit: "%", min: 0, max: 100, scale: "lin", digits: 0,
          about: "How loud the sub oscillator is. At 100 its peak is five times the partials' peak." },
        { id: "thumpPitch", label: "Pitch", unit: "Hz", min: 30, max: 400, scale: "log", digits: 0,
          about: "The pitch of the sub oscillator." },
        { id: "thumpRing", label: "Decay", unit: "ms", min: 5, max: 1000, scale: "log", digits: 0,
          about: "How long the sub oscillator takes to fade by 60 dB." },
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

  // Every on-off button beside a section's title.
  const toggles = () => GROUPS.filter((g) => g.toggle).map((g) => g.toggle);

  const Controls = { GROUPS, WAVES, STEPS, all, toggles, toValue, toTravel };

  if (typeof module !== "undefined" && module.exports) module.exports = Controls;
  else root.Controls = Controls;
})(typeof self !== "undefined" ? self : this);
