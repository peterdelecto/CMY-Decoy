// Every slider on the page, in its section: its range, its unit and what it changes.
// The page builds itself from this list and tools/check_web_synth.py reads it.
// A slider's full name is its section's title and then its own, as in Timbre, Wavefold.
// An entry with `options` is a dropdown that sits among its section's sliders.
// A section can give some of its sliders a second title, its `sub`, from one slider on.
// A section can hold two buttons beside its title. Its `onOff` turns the whole section on
// or off, and its `toggle` is one more setting of the sound.
// A section's `width` is "narrow" or "wide" where the window is wide enough for the sections
// to sit in two bands. Any other section is one column for every three sliders.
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

  const ATTACK_STYLES = [
    { id: "strike", label: "Strike" },
    { id: "blow", label: "Blow" },
    { id: "bow", label: "Bow" },
    { id: "scrape", label: "Scrape" },
  ];

  // The sections follow the order the sound is made in: the partials, their envelope and their
  // pitch bend, then the low-pass and the wavefold on their sum, the sub oscillator, and the repeats.
  const GROUPS = [
    {
      title: "Partials",
      about: "The pitch, timing, loudness and wave of each partial.",
      controls: [
        { id: "pitch", label: "Starting pitch", unit: "Hz", min: 15, max: 8000, scale: "log", digits: 0,
          about: "The pitch of the first partial. The other partials are spaced upward from it." },
        { id: "count", label: "Number", unit: "", min: 1, max: 24, scale: "lin", digits: 0, whole: true,
          about: "The number of partials in the bank." },
        { id: "stagger", label: "Time spacing", unit: "ms", min: 0, max: 100, scale: "sq", digits: 1,
          about: "Each partial starts this long after the one below it. At 0 they all start together." },
        { id: "spacing", label: "Pitch spacing", unit: "%", min: 0, max: 150, scale: "lin", digits: 0,
          about: "How far apart in pitch the partials are. At 0 they are harmonic, at 1, 2, 3 and 4 times the starting pitch. At 100 they are stretched to 1, 2.76, 5.40 and 8.93 times. Past 100 they are further apart." },
        { id: "tilt", label: "Tilt", unit: "dB/partial", min: -12, max: 6, scale: "lin", digits: 1, signed: true,
          about: "How many dB louder each partial is than the one below it. Above 0 the high partials are the loudest. Below 0 the low partials are." },
        { id: "evens", label: "Even partials", unit: "%", min: 0, max: 100, scale: "lin", digits: 0,
          about: "The loudness of the even-numbered partials. At 100 every partial is at full loudness. At 0 only the odd-numbered partials are left." },
        { id: "wave", label: "Wave shape", options: WAVES,
          about: "The wave each partial is built from." },
        { id: "pulseWidth", label: "Pulse width", unit: "%", min: 2, max: 50, scale: "lin", digits: 0, onlyFor: "pulse",
          about: "The share of each cycle the pulse spends high. 50 is a square wave. It shows only while the wave shape is Pulse." },
        { id: "twin", label: "Detune", unit: "cents", min: 0, max: 1200, scale: "sq", digits: 1,
          about: "Adds a copy of each partial, detuned up by this much. A small detune makes the loudness beat. A large one is heard as a second pitch." },
      ],
    },
    {
      title: "Amp envelope",
      about: "How the partials are set going, and the loudness of each over time from the moment it starts: its attack, its hold and its decay.",

      // The two decay sliders sit under a title of their own inside the section, in its second column.
      sub: { before: "ringLow", title: "Decay" },
      controls: [
        { id: "attackStyle", label: "Attack style", options: ATTACK_STYLES,
          about: "How the partials are set going. A strike sets them going at once. A blow, a bow and a scrape keep at it for a quarter of a second longer than Hold says. A blow and a bow pull every partial onto a harmonic of the first for as long as they last, and each partial goes back to its own pitch after. A blow comes in from below its pitch with a puff of breath, a bow has a vibrato, and a scrape is a run of small knocks." },
        { id: "swell", label: "Attack", unit: "ms", min: 0, max: 500, scale: "sq", digits: 0,
          about: "Each partial fades in over this time. A blow, a bow and a scrape take a little longer to come on." },
        { id: "hold", label: "Hold", unit: "ms", min: 0, max: 3000, scale: "sq", digits: 0,
          about: "Each partial stays at full loudness this long before its decay starts. A blow, a bow or a scrape lasts a quarter of a second longer than this." },
        { id: "ringLow", label: "Low partials", unit: "s", min: 0.02, max: 10, scale: "log", digits: 2,
          about: "The decay time of the lowest partials. Decay time is how long a partial takes to fade by 60 dB. The high partials' decay is a share of this one, so this slider lengthens or shortens every partial." },
        { id: "ringHigh", label: "High partials", unit: "%", min: 0.0001, max: 400, scale: "log", digits: 1,
          about: "The decay time of a partial at 5 kHz, as a percentage of the low decay time. Past 100, high partials take longer to fade than low ones. No partial takes longer than 20 s." },
      ],
    },
    {
      title: "Pitch bend",
      width: "narrow",
      about: "A move in pitch at the start of the sound.",
      controls: [
        { id: "drop", label: "Amount", unit: "st", min: -24, max: 24, scale: "lin", digits: 1,
          about: "Every partial starts this many semitones from its pitch and moves to it. Above 0 it starts higher and falls. Below 0 it starts lower and rises." },
        { id: "dropMs", label: "Time", unit: "ms", min: 5, max: 500, scale: "log", digits: 0,
          about: "How long the move to the partial's pitch takes." },
      ],
    },
    {
      title: "Timbre",
      about: "Changes to the tone. The low-pass and the wavefold act on the sum of the partials, and FM on each partial.",
      controls: [
        { id: "cutoff", label: "Low-pass cutoff", unit: "Hz", min: 200, max: 20000, scale: "log", digits: 0,
          about: "A low-pass filter on the summed partials. They are 6 dB down at this frequency and almost silent above twice it. The sub oscillator is not filtered." },
        { id: "fold", label: "Wavefold", unit: "%", min: 0, max: 100, scale: "lin", digits: 0,
          about: "Amplifies the wave up to 8 times and reflects any part that passes full level. This adds new partials. It acts on the sub oscillator too." },
        { id: "fm", label: "FM amount", unit: "", min: 0, max: 10, scale: "sq", digits: 2,
          about: "Each partial modulates the frequency of the partial above it. Higher values add more sidebands." },
      ],
    },
    {
      title: "Sub oscillator (thump)",
      width: "wide",
      about: "One low sine added to the sound after the low-pass and before the wavefold.",
      onOff: { id: "thumpOn",
               about: "Turns the sub oscillator on or off. While it is off the sound has no sub oscillator, and these sliders keep their values." },
      controls: [
        { id: "thump", label: "Level", unit: "%", min: 0, max: 100, scale: "lin", digits: 0,
          about: "How loud the sub oscillator is. At 100 its peak is five times the partials' peak." },
        { id: "thumpPitch", label: "Pitch", unit: "Hz", min: 30, max: 400, scale: "log", digits: 0,
          about: "The pitch of the sub oscillator." },
        { id: "thumpRing", label: "Decay", unit: "ms", min: 5, max: 1000, scale: "log", digits: 0,
          about: "How long the sub oscillator takes to fade by 60 dB." },
      ],
    },
    {
      title: "Repeats (Bounciness)",
      about: "Extra triggers after the first.",
      onOff: { id: "bounceOn",
               about: "Turns the repeats on or off. While they are off the sound is triggered once, and these sliders keep their values." },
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
  ];

  // A section's sliders sit in columns of this many.
  const ROWS = 3;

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
  const all = () => GROUPS.flatMap((g) => g.controls.filter((c) => !c.options));

  // Every dropdown among the sliders.
  const picks = () => GROUPS.flatMap((g) => g.controls.filter((c) => c.options));

  // Every button beside a section's title.
  const toggles = () => GROUPS.flatMap((g) => [g.onOff, g.toggle].filter(Boolean));

  const Controls = { GROUPS, WAVES, ATTACK_STYLES, STEPS, ROWS, all, picks, toggles, toValue, toTravel };

  if (typeof module !== "undefined" && module.exports) module.exports = Controls;
  else root.Controls = Controls;
})(typeof self !== "undefined" ? self : this);
