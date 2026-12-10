// A bank of fading partials, a low-pass, a sub oscillator and a wavefold. The attack style
// says how the partials are set going: struck once, or blown, bowed or scraped for a while.
//
// The partials and the low-pass follow tools/render_examples.py (contact, hit,
// impulse_response, ring_law, scaled). tools/check_web_synth.py compares the two.
//
// One set of formulas is run two ways. render() works a whole sound out at once, for the
// pictures and the levels. A Voice makes the same sound a stretch at a time, so its values
// can change while it plays.

(function synthModule(root) {
  "use strict";

  const SR = 44100;

  // Loudness falls 60 dB over one ring time.
  const FADE_60_DB = 6.908;

  const FREE_BAR = [1.0, 2.756, 5.404, 8.933, 13.344, 18.638];
  const BAR_ROOTS = [4.730040744862704, 7.853204624095838, 10.995607838001671,
                     14.137165491257464, 17.27875965739948];

  const LOWEST_HZ = 20.0;
  const HIGHEST_HZ = 0.45 * SR;
  const RING_MAX_S = 20.0;
  const HIGH_RING_AT_HZ = 5000.0;

  const TWIN_LOUDNESS = 0.6;

  // At 100 the sub oscillator is this many times the partials' peak.
  const THUMP_MAX = 5;

  // At 100, Random can soften a repeat by this share and retune it by this many semitones.
  const SCATTER_SOFTER = 0.8;
  const SCATTER_SEMITONES = 7;
  const SCATTER_SEED = 606;
  const FOLD_MAX_GAIN = 8.0;

  const OUT_LEVEL = 0.8;

  // The loudest stretch of every sound is brought to this level, so one sound is not far louder than the next.
  const LOUD_RMS = 0.16;
  const LOUD_WINDOW_S = 0.05;
  const OUT_FADE_S = 0.01;

  // A partial stops once it is this small a share of the loudest partial of the first trigger.
  const SILENT = 1e-9;

  // A pitch bend smaller than this many octaves no longer changes the pitch at all.
  const SETTLED = 1e-17;
  const TABLE_SIZE = 4096;
  const TAU = 2 * Math.PI;
  const MAX_HARMONICS = 64;
  const TABLES_KEPT = 256;

  // Each octave of the octave stack is this loud beside the one below it.
  const OCTAVE_FADE = 0.75;

  // The hiss of the noise band is this wide, as a share of the partial's pitch.
  const NOISE_WIDTH = 0.12;
  const NOISE_SETTLE = 4;
  const NOISE_SEED = 1204;

  // A voice whose values change crosses over to its new form in this long.
  const CROSS_S = 0.01;

  const WOOD = { ringLow: 0.08, fall: 2000.0 };
  const METAL = { ringLow: 3.0, fall: 15000.0 };

  const DEFAULTS = {
    strength: 80, cutoff: 2500, evens: 100, thump: 0, thumpPitch: 80, thumpRing: 20,
    pitch: 440, count: 6, spacing: 100, tilt: -2.8, wave: "sine", pulseWidth: 25,
    ringLow: WOOD.ringLow, ringHigh: 100 * Math.exp(-HIGH_RING_AT_HZ / WOOD.fall),
    twin: 0, fm: 0, drop: 0, dropMs: 60, stagger: 0, swell: 0, hold: 0, fold: 0,
    attackStyle: "strike",
    bounces: 0, bounceGap: 150, bounceSpeed: 25, bounceFade: 30, bouncePitch: 0, bounceScatter: 0,
  };

  // Python rounds a half to the even neighbour.
  function pyRound(x) {
    const f = Math.floor(x);
    const d = x - f;
    if (d < 0.5) return f;
    if (d > 0.5) return f + 1;
    return f % 2 === 0 ? f : f + 1;
  }

  function nOf(seconds) {
    return pyRound(seconds * SR);
  }

  // ── The partials ───────────────────────────────────────────────────────────

  function barRoot(n) {
    return n <= BAR_ROOTS.length ? BAR_ROOTS[n - 1] : (2 * n + 1) * Math.PI / 2;
  }

  // The inharmonic pitch ratio of partial n, the one Spacing reaches at 100.
  function barRatio(n) {
    if (n <= FREE_BAR.length) return FREE_BAR[n - 1];
    return (barRoot(n) / BAR_ROOTS[0]) ** 2;
  }

  // Overall decay, from 0 to 1, as the two decay times it sets.
  function materialToRing(x) {
    const ringLow = WOOD.ringLow * (METAL.ringLow / WOOD.ringLow) ** x;
    const fall = WOOD.fall * (METAL.fall / WOOD.fall) ** x;
    return { ringLow, ringHigh: 100 * Math.exp(-HIGH_RING_AT_HZ / fall) };
  }

  function ringTime(p, hz) {
    const perHz = Math.log(p.ringHigh / 100) / HIGH_RING_AT_HZ;
    const t = p.ringLow * Math.exp(hz * perHz);
    return Math.min(RING_MAX_S, t);
  }

  // Every partial: pitch Hz, loudness, ring time s, start time s. `evens` is the level of the
  // even-numbered partials, from 100 down to silence at 0.
  function partialsOf(p) {
    const out = [];
    const s = p.spacing / 100;
    const twinRatio = 2 ** (p.twin / 1200);
    for (let n = 1; n <= p.count; n++) {
      const hz = p.pitch * (n ** (1 - s) * barRatio(n) ** s);
      const a = 10 ** (p.tilt * (n - 1) / 20) * (n % 2 === 0 ? p.evens / 100 : 1);
      const start = (n - 1) * p.stagger / 1000;
      const add = (f, loud, twin) => {
        out.push({ n, twin, f, a: loud, t60: ringTime(p, f), start,
                   heard: f >= LOWEST_HZ && f <= HIGHEST_HZ });
      };
      add(hz, a, false);
      if (p.twin > 0) add(hz * twinRatio, a * TWIN_LOUDNESS, true);
    }
    return out;
  }

  // ── Waves ──────────────────────────────────────────────────────────────────
  //
  // A repeating wave is a list of harmonics: a sine and a cosine strength for
  // harmonic 1, 2, 3 and up. A partial plays only the harmonics that fit below
  // HIGHEST_HZ, so no wave puts sound above the audio band.

  const SINE = new Float64Array(TABLE_SIZE);
  for (let i = 0; i < TABLE_SIZE; i++) SINE[i] = Math.sin(2 * Math.PI * i / TABLE_SIZE);

  const odd = (k) => k % 2 === 1;

  function listed(strength) {
    const sin = new Float64Array(MAX_HARMONICS + 1);
    const cos = new Float64Array(MAX_HARMONICS + 1);
    for (let k = 1; k <= MAX_HARMONICS; k++) [sin[k], cos[k]] = strength(k);
    return { sin, cos };
  }

  const HARMONICS = {
    square: () => listed((k) => [odd(k) ? 4 / (Math.PI * k) : 0, 0]),
    saw: () => listed((k) => [(odd(k) ? 2 : -2) / (Math.PI * k), 0]),
    triangle: () => listed((k) => [odd(k) ? (((k - 1) / 2) % 2 ? -8 : 8) / (Math.PI ** 2 * k * k) : 0, 0]),

    // High for `pulseWidth` percent of the cycle. At 50 it is the square wave.
    pulse: (p) => listed((k) => {
      const turn = k * Math.PI * p.pulseWidth / 100;
      const size = 4 / (Math.PI * k) * Math.sin(turn);
      return [size * Math.sin(turn), size * Math.cos(turn)];
    }),

    // A sine with quieter sines stacked one octave apart above it.
    octaves: () => listed((k) => [Number.isInteger(Math.log2(k)) ? OCTAVE_FADE ** Math.log2(k) : 0, 0]),
  };

  const harmonics = new Map();
  const tables = new Map();

  // One cycle of the wave built from its first `last` harmonics.
  function waveTable(p, last) {
    const shape = p.wave === "pulse" ? "pulse" + p.pulseWidth : p.wave;
    const key = shape + ":" + last;
    if (tables.has(key)) return tables.get(key);
    if (tables.size >= TABLES_KEPT) tables.clear();
    if (!harmonics.has(shape)) {
      if (harmonics.size >= TABLES_KEPT) harmonics.clear();
      harmonics.set(shape, HARMONICS[p.wave](p));
    }
    const { sin, cos } = harmonics.get(shape);
    const y = new Float64Array(TABLE_SIZE + 1);
    for (let k = 1; k <= last; k++) {
      if (sin[k] === 0 && cos[k] === 0) continue;
      for (let i = 0; i <= TABLE_SIZE; i++) {
        const at = (k * i) % TABLE_SIZE;
        y[i] += sin[k] * SINE[at] + cos[k] * SINE[(at + TABLE_SIZE / 4) % TABLE_SIZE];
      }
    }
    tables.set(key, y);
    return y;
  }

  const RANDOM_STEP = 0x6D2B79F5;

  // A random number with mean 0 and spread 1 for the whole number `a`, the same each time.
  function randomAt(a) {
    let t = a >>> 0;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (((t ^ (t >>> 14)) >>> 0) / 4294967296 - 0.5) * Math.sqrt(12);
  }

  // Random numbers with mean 0 and spread 1. The same seed gives the same run.
  function randomSource(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + RANDOM_STEP) >>> 0;
      return randomAt(a);
    };
  }

  // A random number from -1 to 1 for place `k` of a run, without working out the run before it.
  const unitAt = (seed, k) => randomAt(seed + Math.imul(k, RANDOM_STEP)) / Math.sqrt(3);

  // A random number from -1 to 1 that drifts smoothly as `x` grows, and turns about once for each 1 of it.
  function driftAt(seed, x) {
    const k = Math.floor(x);
    const f = x - k;
    const a = unitAt(seed, k);
    return a + f * f * (3 - 2 * f) * (unitAt(seed, k + 1) - a);
  }

  // A narrow band of hiss around the partial's pitch: a sine whose size and
  // timing drift at random. The same partial of the same trigger always gets the same hiss.
  function hissFor(noise, f) {
    noise.ease = 1 - Math.exp(-Math.PI * NOISE_WIDTH * f / SR);
    const keep = 1 - noise.ease;
    noise.gain = Math.sqrt((1 - keep * keep) ** 3 / (1 + keep * keep)) / (noise.ease * noise.ease);
    return noise;
  }

  function hissStep(noise) {
    const { drift, ease, gain, next } = noise;
    drift[0] += ease * (gain * next() - drift[0]);
    drift[1] += ease * (drift[0] - drift[1]);
    drift[2] += ease * (gain * next() - drift[2]);
    drift[3] += ease * (drift[2] - drift[3]);
  }

  function noiseBand(p, q) {
    const next = randomSource(NOISE_SEED + 2 * q.n + (q.twin ? 1 : 0) + 97 * (p.hissShift || 0));
    const noise = hissFor({ next, drift: [0, 0, 0, 0], ease: 0, gain: 0 }, q.f);

    // The drift starts already under way, so the partial starts at full size.
    for (let i = 0; i < NOISE_SETTLE / noise.ease; i++) hissStep(noise);
    return noise;
  }

  // The same hiss, carried on at a new pitch.
  const retuned = (noise, f) => hissFor({ next: noise.next, drift: noise.drift.slice(), ease: 0, gain: 0 }, f);

  // The table a partial reads, built from the harmonics that fit under HIGHEST_HZ at its top pitch.
  function tableOf(p, topHz) {
    return waveTable(p, Math.max(1, Math.min(MAX_HARMONICS, Math.floor(HIGHEST_HZ / topHz))));
  }

  // ── Attack styles ──────────────────────────────────────────────────────────
  //
  // A strike puts its energy in at once, and the partials fade from there. A blow, a bow and
  // a scrape keep putting it in. The partials come on over `rise` seconds more than the Attack
  // slider says and are held `last` seconds longer than the Hold slider says. For that long
  // the touch shapes the sound:
  //   lock    a blow or a bow drives every partial in step with the first, so each sits on
  //           the nearest harmonic of it. When the touch lifts, each glides back to its own
  //           pitch over this many seconds. 0 leaves the partials where they are.
  //   sway    the pitch of the whole sound moves, in cents: it starts `scoop` away and comes
  //           in to pitch, wanders by `drift` about `driftHz` times a second, and swings by
  //           `vibrato` at `vibratoHz`.
  //   breath  the share of each partial that is a band of hiss around its pitch: `first` at
  //           the start, falling to `held` as the touch settles
  //   air     hiss at every pitch at the start only, this loud beside the loudest partial
  //   waver   a slow drift in loudness, `depth` deep, turning `hz` times a second
  //   chop    the touch lets the sound through in bursts. `depth` is the share of the sound
  //           that is chopped, and `hz` the bursts a second, or 0 for one burst to each cycle
  //           of the first partial. A burst has the outline `shape` over its length, is up to
  //           `ragged` smaller than the last, and comes up to `stray` bursts early or late.
  //           With `arc`, the bursts start and end slow by that share, as a stroke does.

  // A bow catches and slips once a cycle, and the sound surges at each slip. The surge is the
  // same on both sides of the slip, so that it adds no steady push to a partial in step with it.
  // A scrape is a run of short knocks.
  const SLIP = (along) => 5 * (2 * along - 1) ** 4;
  const KNOCK = (along) => 4 * (1 - along) ** 3;

  const STYLES = {
    blow: { rise: 0.07, last: 0.25, lock: 0.05,
            sway: { scoop: -35, drift: 6, driftHz: 4, vibrato: 0, vibratoHz: 1 },
            breath: { first: 0.45, held: 0.04 }, air: 0.06, waver: { depth: 0.1, hz: 5 }, chop: null },
    bow: { rise: 0.09, last: 0.25, lock: 0.06,
           sway: { scoop: 0, drift: 3, driftHz: 12, vibrato: 9, vibratoHz: 5.5 },
           breath: { first: 0.3, held: 0 }, air: 0, waver: { depth: 0.05, hz: 4 },
           chop: { depth: 0.5, hz: 0, ragged: 0.15, stray: 0.02, arc: 0, shape: SLIP } },
    scrape: { rise: 0.005, last: 0.25, lock: 0, sway: null, breath: null, air: 0, waver: null,
              chop: { depth: 1, hz: 110, ragged: 0.8, stray: 0.5, arc: 0.65, shape: KNOCK } },
  };

  // The touch lifts off over this long, and a burst's timing strays this many times a second.
  const TOUCH_OUT_S = 0.02;
  const STRAY_HZ = 30;
  const TOUCH_SEED = 7331;

  // The start of a touch, its puff of breath and air, lasts this many times its rise.
  const PUFF_RISES = 1.5;

  // How far the sway has turned the first partial by sample `i` of the ring, in radians.
  // A partial on harmonic h is turned h times as far.
  function swayAt(touch, i) {
    const { scoop, drift, driftHz, vibrato, vibratoHz } = touch.style.sway;
    const t = i / SR;

    // Radians a second for each cent the pitch is off.
    const perCent = TAU * touch.pitch * Math.LN2 / 1200;
    const left = Math.max(0, 1 - i / touch.puffN);
    return perCent * (scoop * touch.puffN / SR / 3 * (1 - left ** 3)
      + vibrato / (TAU * vibratoHz) * (1 - Math.cos(TAU * vibratoHz * t))
      + drift / (3 * driftHz) * driftAt(touch.seed + 4, t * driftHz));
  }

  // The sway over samples `from` to `from + count` of a ring. It stops moving when the touch lifts.
  function swayStretch(gen, from, count) {
    const { touch } = gen.plan;
    if (!gen.sway || gen.sway.length < count) gen.sway = new Float64Array(count);
    for (let k = 0; k < count; k++) gen.sway[k] = swayAt(touch, Math.min(from + k, touch.endN));
    return gen.sway;
  }

  // How many of its first `i` samples a partial has spent pulled onto its harmonic. The
  // glide back counts for less and less.
  function pulledFor(plan, i) {
    if (i <= plan.holdN) return i;
    if (plan.lockN === 0) return plan.holdN;
    const m = Math.min(i - plan.holdN, plan.lockN);
    return plan.holdN + m - m * (m - 1) / (2 * plan.lockN);
  }

  // The share of a partial that is breath at sample `i` of itself.
  function breathAt(plan, i) {
    const { first, held } = plan.touch.style.breath;
    const left = Math.max(0, 1 - i / plan.touch.puffN);
    const on = i < plan.holdN ? 1 : Math.max(0, 1 - (i - plan.holdN) / plan.touch.outN);
    return held * on + (first - held) * left * left;
  }

  // The touch on samples `from` to `from + count` of a ring: its waver and its chop on the
  // partials, and its air added. It comes on with the partials and lifts off when the last
  // of them is let go. `sway` is the sway over the same samples, or null.
  function touchRing(plan, ring, off, from, count, sway) {
    const { touch, swell, swellN } = plan;
    const { endN, outN, puffN, air, seed, pitch } = touch;
    const { waver, chop } = touch.style;
    const n = Math.min(count, endN + outN - from);
    for (let k = 0; k < n; k++) {
      const i = from + k;
      let on = i < swellN ? 0.5 - 0.5 * Math.cos(Math.PI * i / (swell * SR)) : 1;
      if (i >= endN) on *= 1 - (i - endN) / outN;
      let gain = 1;
      if (waver) gain += waver.depth * driftAt(seed, i * waver.hz / SR);
      if (chop) {
        const t = i / SR;
        const stroke = endN / SR;

        // A burst to each cycle of the first partial follows the sway, so it stays in step.
        let x = chop.hz
          ? chop.hz * ((1 - chop.arc) * t + chop.arc * stroke / Math.PI * (1 - Math.cos(Math.PI * t / stroke)))
          : t * pitch + (sway ? sway[k] / TAU : 0);
        x += chop.stray * driftAt(seed + 1, t * STRAY_HZ);
        const burst = Math.floor(x);
        const size = 1 - chop.ragged * (0.5 + 0.5 * unitAt(seed + 2, burst));
        gain *= 1 - chop.depth + chop.depth * size * chop.shape(x - burst);
      }
      const puff = i < puffN ? (1 - i / puffN) ** 2 : 0;
      ring[off + k] = (1 + on * (gain - 1)) * ring[off + k] + on * puff * air * unitAt(seed + 3, i);
    }
  }

  // ── The ring ───────────────────────────────────────────────────────────────
  //
  // A ring is every partial of one trigger, summed, before the low-pass. It is worked out
  // a stretch at a time, so the same code gives a whole sound at once or the next few
  // milliseconds of one that is playing.

  // A pitch bend multiplies every partial's pitch by 2 ** (octaves left to go), and what is
  // left shrinks each sample. That factor is the same for every partial with the same bend,
  // so it is kept in a table, worked out a stretch at a time as it is asked for.
  const RISE_CHUNK = 4096;
  const RISES_KEPT = 8;
  const rises = new Map();

  function riseFor(p, dropFade) {
    const name = p.drop + ":" + p.dropMs;
    if (!rises.has(name)) {
      if (rises.size >= RISES_KEPT) rises.clear();
      rises.set(name, { octaves: p.drop / 12, dropFade, chunks: [] });
    }
    return rises.get(name);
  }

  function riseChunk(rise, c) {
    const chunk = new Float64Array(RISE_CHUNK);
    let bend = rise.octaves * (c === 0 ? 1 : rise.dropFade ** (c * RISE_CHUNK));
    for (let i = 0; i < RISE_CHUNK; i++) {
      chunk[i] = 2 ** bend;
      bend *= rise.dropFade;
    }
    rise.chunks[c] = chunk;
    return chunk;
  }

  // What every partial of one ring shares.
  function ringPlan(p, parts) {
    const heard = parts.filter((q) => q.heard);
    const style = STYLES[p.attackStyle] || null;
    const swell = p.swell / 1000 + (style ? style.rise : 0);
    const hold = p.hold / 1000 + (style ? style.last : 0);
    const longest = heard.length ? Math.max(...heard.map((q) => q.start + swell + hold + q.t60 * 1.2)) : 0;
    const bent = p.drop !== 0;
    const dropFade = Math.exp(-1 / (p.dropMs / 1000 * SR));

    // A quiet partial, or any partial of a soft repeat, reaches silence sooner.
    const top = heard.length ? Math.max(...heard.map((q) => Math.abs(q.a))) : 1;
    const holdN = Math.ceil(hold * SR);
    const settledN = bent ? Math.ceil(Math.log(SETTLED / Math.abs(p.drop / 12)) / Math.log(dropFade)) : 0;

    // A touch that keeps going, for as long as the last partial to start is held.
    const touch = style && heard.length ? {
      style,
      pitch: p.pitch,
      air: style.air * top,
      seed: TOUCH_SEED + 97 * (p.hissShift || 0),
      endN: nOf(Math.max(...heard.map((q) => q.start))) + holdN,
      outN: nOf(TOUCH_OUT_S),
      puffN: Math.ceil(PUFF_RISES * swell * SR),
    } : null;

    // A partial has the touch's breath in it until this sample of itself, and is off its own
    // pitch until `lockN` samples after its hold.
    const breathN = touch && style.breath ? Math.max(holdN + touch.outN, touch.puffN) : 0;
    const lockN = touch ? nOf(style.lock) : 0;

    return {
      p, heard, swell, bent, holdN, settledN, touch, breathN, lockN,
      sways: Boolean(touch && style.sway),
      rise: bent ? riseFor(p, dropFade) : null,
      n: nOf(longest + 0.03),
      swellN: Math.ceil(swell * SR),
      dropTop: 2 ** (Math.max(0, p.drop) / 12),
      tabled: p.wave !== "sine" && p.wave !== "noise",

      // FM and hiss are worked out sample by sample. Any other partial is, once its pitch bend
      // has died away and the touch's breath has left it, a wave at an even step, and the rest
      // of it is added the quick way.
      quick: p.fm === 0 && p.wave !== "noise",
      slowN: Math.max(settledN, breathN, touch ? holdN + lockN : 0),
      share: (p.hitShare === undefined ? 1 : p.hitShare) / top,
    };
  }

  // One partial of a ring: the sample it starts on, how much it fades each sample once its
  // hold is over, and how many samples it lasts.
  function spanOf(plan, q) {
    const first = nOf(q.start);
    const fade = Math.exp(-FADE_60_DB / (q.t60 * SR));
    const lasts = Math.max(0, Math.ceil(Math.log(SILENT / (Math.abs(q.a) * plan.share)) / Math.log(fade)));
    return { first, fade, span: Math.min(plan.n - first, plan.holdN + lasts) };
  }

  // One partial of a ring, ready to give sample `j` of itself next. A partial that starts
  // part of the way through takes `phase`, the angle the same partial had reached before
  // its values changed, so its wave carries on unbroken.
  function partialAt(plan, q, j, phase, noise) {
    const { first, fade, span } = spanOf(plan, q);
    const s = {
      q, first, fade, span,
      slow: plan.quick ? Math.min(span, plan.slowN) : span,
      early: 0,
      turn: 2 * Math.PI * q.f / SR,
      i: Math.max(0, j),

      // The slow way: the loudness `loud`, and the angle, which is `base` plus even turns
      // since `from` or, under a pitch bend, the running `phase`.
      loud: 1, base: 0, from: 0, phase: 0,
      noise: null, table: null,

      // The quick way: a turning point for a sine, or a place in a table and a level.
      // `settled` is the angle the quick way started from.
      quickly: false, settled: null, x: 0, y: 0, at: 0, level: 0, c: 0, s: 0,

      // Under a touch: `pull` is how much further the partial turns each sample while it is
      // held on its harmonic, and `harm` how many times the first partial's sway it takes.
      // `swayEnd` is the sway it is left with when its hold ends, and `swayIn` what the quick
      // way's angle holds of it.
      pull: 0, harm: 0, swayEnd: 0, swayIn: 0,
    };
    s.early = Math.min(span, Math.max(s.slow, plan.swellN, plan.holdN));
    const harmonic = Math.max(1, Math.round(q.f / plan.p.pitch)) * plan.p.pitch;
    const locks = plan.lockN > 0 && harmonic <= HIGHEST_HZ;
    if (locks) s.pull = TAU * (harmonic - q.f) / SR;
    if (plan.sways) {
      s.harm = (locks ? harmonic : q.f) / plan.p.pitch;
      s.swayEnd = s.harm * swayAt(plan.touch, first + plan.holdN);
    }
    if (plan.tabled) s.table = tableOf(plan.p, Math.max(q.f, locks ? harmonic : 0) * plan.dropTop);
    if (plan.p.wave === "noise" || j < plan.breathN) s.noise = noise ? retuned(noise, q.f) : noiseBand(plan.p, q);
    if (j <= 0) return s;

    // Part of the way through: the loudness is what it would have reached by now.
    s.loud = fade ** Math.max(0, j - plan.holdN);
    const angle = phase === null ? (plan.bent ? 0 : s.turn * j + (s.pull ? s.pull * pulledFor(plan, j) : 0)) : phase;
    s.phase = angle;
    s.base = angle;
    s.from = j;
    return s;
  }

  // The angle a partial has at sample `i` of itself where no pitch bend acts: even turns
  // since `from`, and the turns its pull has added.
  const evenAngle = (plan, s, i) => s.base + s.turn * (i - s.from) + (s.pull ? s.pull * (pulledFor(plan, i) - pulledFor(plan, s.from)) : 0);

  // The angle a partial has reached, before any sway.
  function phaseOf(plan, s) {
    if (!s.quickly) return plan.bent ? s.phase : evenAngle(plan, s, s.i);
    if (plan.tabled) return 2 * Math.PI * s.at / TABLE_SIZE - s.swayIn;
    return Math.atan2(s.y, s.x) - s.swayIn;
  }

  // The angle a partial had at sample `j` of itself, for a ring whose values never changed.
  // A trigger that reads a shared ring is behind the place the ring has been worked out to.
  // Under a pitch bend the angle is known only once the bend has died away, and is null before.
  function phaseAt(plan, s, j) {
    if (j === s.i) return phaseOf(plan, s);
    if (!plan.bent) return s.turn * j + (s.pull ? s.pull * pulledFor(plan, j) : 0);
    return s.settled !== null && j >= s.slow ? s.settled + s.turn * (j - s.slow) : null;
  }

  const partialName = (q) => q.n + (q.twin ? "t" : "");

  // A ring that gives sample `pos` next. `prev` is the same ring as it was before its values
  // changed, and `prevPos` the sample of it this trigger had reached. Each partial that both
  // have carries its angle over.
  function ringGen(p, parts, pos, prev, prevPos) {
    const plan = ringPlan(p, parts);
    const at = pos || 0;
    const before = new Map();
    if (prev) {
      for (const s of prev.states) {
        const j = prevPos - s.first;
        if (j > 0 && j < s.span) before.set(partialName(s.q), { s, j });
      }
    }
    const states = plan.heard.map((q) => {
      const old = before.get(partialName(q));
      return partialAt(plan, q, at - nOf(q.start), old ? phaseAt(prev.plan, old.s, old.j) : null, old ? old.s.noise : null);
    });
    return { plan, states, n: plan.n, pos: at, scratch: [null, null] };
  }

  // The partial below, as FM hears it: one stretch of its wave, silent where it does not sound.
  function cleared(gen, which, count) {
    if (!gen.scratch[which] || gen.scratch[which].length < count) gen.scratch[which] = new Float64Array(count);
    else gen.scratch[which].fill(0, 0, count);
    return gen.scratch[which];
  }

  // The slow way for one partial under a touch, from sample `i` of it to `slowEnd`: the same
  // wave as in fillRing, pulled onto its harmonic, swayed, and with the touch's breath in it.
  // `lag` is how far the partial starts into the stretch, and `above` takes its wave for FM.
  // Gives back the sample it stopped at.
  function touchedSlowly(gen, s, ring, base, i, slowEnd, lag, below, above, sway) {
    const { plan } = gen;
    const { swell, swellN, holdN, bent, rise, settledN, breathN, lockN } = plan;
    const fm = plan.p.fm;
    const sine = plan.p.wave === "sine";
    const a = s.q.a;
    const turnBy = s.turn;
    const fade = s.fade;
    const angle0 = s.base;
    const from0 = s.from;
    const table = s.table;
    const noise = s.noise;
    const pull = s.pull;
    const pulled0 = pull ? pulledFor(plan, from0) : 0;
    const harm = s.harm;
    let loud = s.loud;
    let phase = s.phase;
    for (; i < slowEnd; i++) {
      let ph;
      if (bent) {
        ph = phase;
        const step = pull && i < holdN + lockN ? turnBy + pull * (i < holdN ? 1 : 1 - (i - holdN) / lockN) : turnBy;
        phase += i < settledN ? step * (rise.chunks[i >> 12] || riseChunk(rise, i >> 12))[i & 4095] : step;
      } else {
        ph = angle0 + turnBy * (i - from0);
        if (pull) ph += pull * (pulledFor(plan, i) - pulled0);
      }
      if (sway) ph += i < holdN ? harm * sway[i + lag] : s.swayEnd;
      if (below) ph += fm * below[i + lag];
      let unit;
      if (sine) {
        unit = Math.sin(ph);
      } else if (table) {
        let x = ph / TAU;
        x = (x - Math.floor(x)) * TABLE_SIZE;
        const k = x | 0;
        unit = table[k] + (x - k) * (table[k + 1] - table[k]);
      } else {
        hissStep(noise);
        unit = noise.drift[1] * Math.cos(ph) + noise.drift[3] * Math.sin(ph);
      }

      // The touch's breath: part of the wave gives way to hiss around the same pitch.
      if (i < breathN && (sine || table)) {
        hissStep(noise);
        const hiss = noise.drift[1] * Math.cos(ph) + noise.drift[3] * Math.sin(ph);
        unit += breathAt(plan, i) * (hiss - unit);
      }
      unit *= loud;
      if (i < swellN) unit *= 0.5 - 0.5 * Math.cos(Math.PI * i / (swell * SR));
      ring[base + i] += a * unit;
      if (above) above[i + lag] = unit;
      if (i >= holdN) loud *= fade;
    }
    s.loud = loud;
    s.phase = phase;
    return i;
  }

  // Adds the next `count` samples of the ring to `ring`, from `off` on.
  function fillRing(gen, ring, off, count) {
    const { plan } = gen;
    const from = gen.pos;
    const to = from + count;
    const fm = plan.p.fm;
    const sine = plan.p.wave === "sine";
    const { swell, swellN, holdN, bent, rise, settledN } = plan;
    const sway = plan.sways ? swayStretch(gen, from, count) : null;

    // FM reads the partial below, so each main partial keeps its own signal.
    let below = null;
    let own = null;
    let ownN = 0;
    let turn = 0;

    for (const s of gen.states) {
      const q = s.q;
      if (fm > 0 && s.span > 0 && q.n !== ownN) {
        below = own;
        own = cleared(gen, turn, count);
        turn = 1 - turn;
        ownN = q.n;
      }
      const end = Math.min(s.span, to - s.first);
      let i = Math.max(s.i, from - s.first);
      if (end <= i) continue;
      const base = off + s.first - from;

      // The slow way, sample by sample. A touch adds work to every sample, so its partials
      // have a loop of their own and a strike is kept clear of it.
      const slowEnd = Math.min(end, s.slow);
      if (i < slowEnd && plan.touch) {
        i = touchedSlowly(gen, s, ring, base, i, slowEnd, s.first - from, below, own && !q.twin ? own : null, sway);
      } else if (i < slowEnd) {
        const a = q.a;
        const turnBy = s.turn;
        const fade = s.fade;
        const angle0 = s.base;
        const from0 = s.from;
        const table = s.table;
        const noise = s.noise;
        const heardAbove = own && !q.twin;
        const lag = s.first - from;
        let loud = s.loud;
        let phase = s.phase;
        for (; i < slowEnd; i++) {
          let ph;
          if (bent) {
            ph = phase;
            phase += i < settledN ? turnBy * (rise.chunks[i >> 12] || riseChunk(rise, i >> 12))[i & 4095] : turnBy;
          } else {
            ph = angle0 + turnBy * (i - from0);
          }
          if (below) ph += fm * below[i + lag];
          let unit;
          if (sine) {
            unit = Math.sin(ph);
          } else if (table) {
            let x = ph / TAU;
            x = (x - Math.floor(x)) * TABLE_SIZE;
            const k = x | 0;
            unit = table[k] + (x - k) * (table[k + 1] - table[k]);
          } else {
            hissStep(noise);
            unit = noise.drift[1] * Math.cos(ph) + noise.drift[3] * Math.sin(ph);
          }
          unit *= loud;
          if (i < swellN) unit *= 0.5 - 0.5 * Math.cos(Math.PI * i / (swell * SR));
          ring[base + i] += a * unit;
          if (heardAbove) own[i + lag] = unit;
          if (i >= holdN) loud *= fade;
        }
        s.loud = loud;
        s.phase = phase;
      }
      if (i >= end) {
        s.i = i;
        continue;
      }

      // The quick way. A sine is a point that turns through the partial's angle each sample
      // and shrinks once the hold is over, so no sine is worked out per sample.
      if (!s.quickly) {
        const even = bent ? s.phase : evenAngle(plan, s, i);
        s.quickly = true;
        if (i === s.slow) s.settled = even;

        // By now the touch has let the partial go, and it keeps the sway it was left with.
        s.swayIn = s.swayEnd;
        const angle = even + s.swayIn;
        if (plan.tabled) {
          const cycles = angle / (2 * Math.PI);
          s.at = (cycles - Math.floor(cycles)) * TABLE_SIZE;
          s.level = q.a * s.loud;
        } else {
          s.c = Math.cos(s.turn);
          s.s = Math.sin(s.turn);
          s.x = q.a * s.loud * Math.cos(angle);
          s.y = q.a * s.loud * Math.sin(angle);
        }
      }
      const earlyEnd = Math.min(end, s.early);
      if (plan.tabled) {
        const table = s.table;
        const step = q.f / SR * TABLE_SIZE;
        let at = s.at;
        let level = s.level;
        for (; i < earlyEnd; i++) {
          const k = at | 0;
          let unit = table[k] + (at - k) * (table[k + 1] - table[k]);
          if (i < swellN) unit *= 0.5 - 0.5 * Math.cos(Math.PI * i / (swell * SR));
          ring[base + i] += level * unit;
          if (i >= holdN) level *= s.fade;
          at += step;
          if (at >= TABLE_SIZE) at -= TABLE_SIZE;
        }
        for (; i < end; i++) {
          const k = at | 0;
          ring[base + i] += level * (table[k] + (at - k) * (table[k + 1] - table[k]));
          level *= s.fade;
          at += step;
          if (at >= TABLE_SIZE) at -= TABLE_SIZE;
        }
        s.at = at;
        s.level = level;
      } else {
        const c = s.c;
        const sn = s.s;
        let x = s.x;
        let y = s.y;
        for (; i < earlyEnd; i++) {
          ring[base + i] += i < swellN ? y * (0.5 - 0.5 * Math.cos(Math.PI * i / (swell * SR))) : y;
          const k = i >= holdN ? s.fade : 1;
          const turned = (x * c - y * sn) * k;
          y = (x * sn + y * c) * k;
          x = turned;
        }
        const cf = c * s.fade;
        const sf = sn * s.fade;
        for (; i < end; i++) {
          ring[base + i] += y;
          const turned = x * cf - y * sf;
          y = x * sf + y * cf;
          x = turned;
        }
        s.x = x;
        s.y = y;
      }
      s.i = i;
    }
    if (plan.touch) touchRing(plan, ring, off, from, count, sway);
    gen.pos = to;
  }

  // ── The low-pass ───────────────────────────────────────────────────────────
  //
  // Each ring runs through one smooth pulse, a raised cosine. A pulse 1 / cutoff seconds long
  // is 6 dB down at the cutoff and passes almost nothing above twice the cutoff.

  // Samples in one pulse. A louder trigger has a shorter pulse, so it is brighter.
  function pulseN(p, v) {
    return Math.max(3, nOf(v ** -0.2 / p.cutoff));
  }

  // The pulse of `m` samples for a trigger of loudness `v`. A running sum and one turning
  // point give each sample in a few steps, however long the pulse is. `prev` is the same
  // trigger's pulse before its values changed, and gives the samples already inside it.
  function pushOf(m, v, prev) {
    const angle = 2 * Math.PI / (m - 1);
    const push = { m, size: v / (m - 1), c: Math.cos(angle), s: Math.sin(angle), sum: 0, re: 0, im: 0, hist: new Float64Array(m), at: 0 };
    if (!prev) return push;
    const had = Math.min(m, prev.m);
    let from = prev.at;
    let c = 1;
    let s = 0;
    for (let d = 0; d < had; d++) {
      from = from === 0 ? prev.m - 1 : from - 1;
      const x = prev.hist[from];
      push.hist[m - 1 - d] = x;
      push.sum += x;
      push.re += x * c;
      push.im += x * s;
      const turned = c * push.c - s * push.s;
      s = c * push.s + s * push.c;
      c = turned;
    }
    return push;
  }

  // Runs the next `count` ring samples through the pulse and adds the result to `out`.
  // A null `ring` is the silence after the ring's end.
  function runPush(push, ring, ringOff, count, out, outOff) {
    const { m, c, s, size, hist } = push;
    let { sum, re, im, at } = push;
    for (let t = 0; t < count; t++) {
      const come = ring ? ring[ringOff + t] : 0;
      const gone = hist[at];
      hist[at] = come;
      at = at + 1 === m ? 0 : at + 1;
      sum += come - gone;
      const a = re - gone;
      re = come + a * c - im * s;
      im = a * s + im * c;
      out[outOff + t] += size * (sum - re);
    }
    push.sum = sum;
    push.re = re;
    push.im = im;
    push.at = at;
  }

  // ── The triggers ───────────────────────────────────────────────────────────

  // Every trigger of the sound, the first and each repeat: its start sample, its pulse length,
  // its loudness and how far it is tuned from the first, in semitones. Random makes the repeats ragged.
  function hitsOf(p) {
    const hits = [];
    const scatter = p.bounceScatter / 100;
    const next = randomSource(SCATTER_SEED);
    const chance = () => next() / Math.sqrt(12) + 0.5;
    let v = p.strength / 100;
    let t = 0;
    let gap = p.bounceGap / 1000;
    for (let k = 0; k <= p.bounces; k++) {
      const ragged = k > 0 && scatter > 0;
      const soft = ragged ? 1 - scatter * SCATTER_SOFTER * chance() : 1;
      const off = ragged ? scatter * SCATTER_SEMITONES * (2 * chance() - 1) : 0;
      hits.push({ at: nOf(t), m: pulseN(p, v * soft), v: v * soft, tune: k * p.bouncePitch + off });
      v *= 1 - p.bounceFade / 100;
      t += gap * (scatter > 0 ? 1 + scatter * (2 * chance() - 1) : 1);
      gap *= 1 - p.bounceSpeed / 100;
    }
    return hits;
  }

  // The values one trigger is worked out from. A repeat tuned away from the first has partials of its own.
  function tunedFor(p, hits, k) {
    const h = hits[k];
    if (h.tune === 0) return p;
    return Object.assign({}, p, { pitch: p.pitch * 2 ** (h.tune / 12), hissShift: k, hitShare: h.v / hits[0].v });
  }

  const thumpN = (p) => (p.thump > 0 ? nOf(1.2 * p.thumpRing / 1000) : 0);
  const thumpFade = (p) => Math.exp(-FADE_60_DB / (p.thumpRing / 1000 * SR));

  // The sub oscillator is a fading sine, sized against the partials' own peak.
  const thumpSize = (p, hits, ringPeak) => THUMP_MAX * p.thump / 100 * (ringPeak || 1) / hits[0].v;

  // ── A whole sound at once ──────────────────────────────────────────────────

  function wholeRing(p, parts) {
    const gen = ringGen(p, parts);
    const ring = new Float64Array(gen.n);
    fillRing(gen, ring, 0, gen.n);
    return ring;
  }

  // The sound before levelling, and the peak of its partials alone.
  function rawOf(p, parts) {
    const hits = hitsOf(p);
    const first = wholeRing(p, parts || partialsOf(p));

    // Triggers that are not tuned apart share one ring.
    const rings = hits.map((h, k) => {
      if (h.tune === 0) return first;
      const tuned = tunedFor(p, hits, k);
      return wholeRing(tuned, partialsOf(tuned));
    });
    const subN = thumpN(p);
    const end = Math.max(...hits.map((h, k) => h.at + Math.max(subN, h.m + rings[k].length - 1)));
    const out = new Float64Array(end);
    for (const [k, h] of hits.entries()) {
      const push = pushOf(h.m, h.v);
      runPush(push, rings[k], 0, rings[k].length, out, h.at);
      runPush(push, null, 0, h.m - 1, out, h.at + rings[k].length);
    }
    let ringPeak = 0;
    for (let i = 0; i < out.length; i++) ringPeak = Math.max(ringPeak, Math.abs(out[i]));

    if (subN > 0) {
      const size = thumpSize(p, hits, ringPeak);
      const turn = 2 * Math.PI * p.thumpPitch / SR;
      const fade = thumpFade(p);
      for (const h of hits) {
        let level = size * h.v;
        for (let j = 0; j < subN; j++) {
          out[h.at + j] += level * Math.sin(turn * j);
          level *= fade;
        }
      }
    }
    return { out, ringPeak };
  }

  const renderRaw = (p, parts) => rawOf(p, parts).out;

  // Identity up to 1, then the wave turns back at each rail.
  function fold(u) {
    return Math.abs((((u - 1) % 4) + 4) % 4 - 2) - 1;
  }

  const foldGain = (p) => 1 + (FOLD_MAX_GAIN - 1) * p.fold / 100;

  // Root mean square of the loudest window. A sound shorter than the window counts as that much sound and silence.
  function loudest(samples) {
    const w = nOf(LOUD_WINDOW_S);
    const hop = w >> 1;
    let most = 0;
    for (let i = 0; i === 0 || i + w <= samples.length; i += hop) {
      let sum = 0;
      const end = Math.min(samples.length, i + w);
      for (let j = i; j < end; j++) sum += samples[j] * samples[j];
      most = Math.max(most, sum);
    }
    return Math.sqrt(most / w);
  }

  // Samples ready to play, and the three levels they were brought to. The wave is driven into
  // the fold against its own peak. The loudest stretch is then brought to one level, with the
  // peak held at OUT_LEVEL or under. A sound made live needs these levels, because they come
  // from the whole sound: `ringPeak` sizes the sub oscillator, `peak` the fold, `scale` the output.
  function render(p) {
    const partials = partialsOf(p);
    const { out: raw, ringPeak } = rawOf(p, partials);
    let peak = 0;
    for (let i = 0; i < raw.length; i++) peak = Math.max(peak, Math.abs(raw[i]));
    const samples = new Float32Array(raw.length);
    let scale = 0;
    if (peak > 0) {
      const level = p.strength / 100 / peak;
      const gain = foldGain(p);
      const fadeN = Math.min(raw.length, nOf(OUT_FADE_S));
      let top = 0;
      for (let i = 0; i < raw.length; i++) {
        const left = raw.length - 1 - i;
        const fade = left < fadeN ? left / fadeN : 1;
        samples[i] = fade * fold(gain * level * raw[i]);
        top = Math.max(top, Math.abs(samples[i]));
      }
      scale = Math.min(OUT_LEVEL / top, LOUD_RMS / loudest(samples));
      for (let i = 0; i < raw.length; i++) samples[i] *= scale;
    }
    return { samples, partials, seconds: raw.length / SR, gains: { ringPeak, peak, scale } };
  }

  // ── Each partial's share of the sound ──────────────────────────────────────

  // How much of a wave at `hz` a pulse of `m` samples lets through, from 1 down to 0.
  function passAt(m, hz) {
    const turn = 2 * Math.PI * hz / SR;
    const step = 2 * Math.PI / (m - 1);
    const sum = (x) => (Math.abs(Math.sin(x / 2)) < 1e-12 ? m : Math.sin(m * x / 2) / Math.sin(x / 2));
    return Math.abs(sum(turn) + 0.5 * sum(turn - step) + 0.5 * sum(turn + step)) / (m - 1);
  }

  // How loud each part of a sound is at `count` evenly spaced times across its `seconds`.
  // Row 0 is the sub oscillator. Row n is partial n with its detuned copy, after the low-pass.
  // Every trigger adds to its rows. The Waveform picture splits its wave by these.
  function levelsOf(p, gains, seconds, count) {
    const hits = hitsOf(p);
    const levels = new Float32Array((p.count + 1) * count);
    const per = seconds * SR / count;

    // The first time at or after sample `from`.
    const columnAt = (from) => Math.max(0, Math.ceil(from / per - 0.5));
    const base = ringPlan(p, partialsOf(p));
    const subN = thumpN(p);
    const subSize = subN > 0 ? thumpSize(p, hits, gains.ringPeak) : 0;
    const subRate = Math.log(thumpFade(p));

    for (const [k, h] of hits.entries()) {
      const tuned = tunedFor(p, hits, k);
      const plan = tuned === p ? base : ringPlan(tuned, partialsOf(tuned));
      for (const q of plan.heard) {
        const { first, fade, span } = spanOf(plan, q);
        const size = Math.abs(q.a) * h.v * passAt(h.m, q.f);
        const rate = Math.log(fade);
        const from = h.at + first;
        for (let x = columnAt(from); x < count; x++) {
          const i = (x + 0.5) * per - from;
          if (i >= span) break;
          let level = size * Math.exp(rate * Math.max(0, i - plan.holdN));
          if (i < plan.swellN) level *= 0.5 - 0.5 * Math.cos(Math.PI * i / (plan.swell * SR));
          levels[q.n * count + x] += level;
        }
      }
      for (let x = columnAt(h.at); subN > 0 && x < count; x++) {
        const j = (x + 0.5) * per - h.at;
        if (j >= subN) break;
        levels[x] += subSize * h.v * Math.exp(subRate * j);
      }
    }
    return levels;
  }

  // ── A sound made live ──────────────────────────────────────────────────────
  //
  // A voice is one triggered sound, made a stretch at a time. Its values can change while it
  // sounds. After a change the voice is what the new values give at the place it has reached,
  // with every partial's wave carrying on unbroken, and it crosses over to that in CROSS_S.

  // The sound from sample `t` on. `prev` is the same sound before its values changed.
  // `stale` says the levels are the ones from before the change, kept until the new ones are worked out.
  function stateOf(p, gains, t, prev, stale) {
    const hits = hitsOf(p);
    const subN = thumpN(p);
    const silent = !gains || !(gains.peak > 0);
    const state = { p, gains, t, hits, subN, silent, end: 0, raw: null, ring: null, tape: null,
                    subTurn: 2 * Math.PI * p.thumpPitch / SR, subFade: thumpFade(p),
                    stale: Boolean(stale) && !silent, peakSeen: 0 };

    // With stale levels the fold is driven against the largest sample met so far, so no more
    // of the wave folds than would in the finished sound.
    if (state.stale) state.peakSeen = prev && prev.stale ? prev.peakSeen : gains.peak;
    const size = subN > 0 && !silent ? thumpSize(p, hits, gains.ringPeak) : 0;

    // Triggers that are not tuned apart play the same ring, each from its own start. Until a
    // value changes they share one copy of it, the tape, which the first of them works out.
    const untuned = hits.filter((h) => h.tune === 0);
    if (t === 0 && untuned.length > 1) state.tape = { gen: null, made: 0, chunks: [], lastAt: untuned[untuned.length - 1].at };

    hits.forEach((h, k) => {
      h.tuned = tunedFor(p, hits, k);
      h.parts = partialsOf(h.tuned);
      h.ringN = ringPlan(h.tuned, h.parts).n;
      h.lastN = h.m + h.ringN - 1;
      h.taped = Boolean(state.tape) && h.tune === 0;
      h.gen = null;
      h.push = null;
      h.sub = size * h.v;
      state.end = Math.max(state.end, h.at + Math.max(subN, h.lastN));
      if (silent) return;

      // A trigger that is part of the way through starts where it has reached.
      const j = t - h.at;
      if (j > 0 && j < subN) h.sub *= state.subFade ** j;
      if (j <= 0 || j >= h.lastN) return;
      const old = prev && !prev.silent && prev.hits[k] && prev.hits[k].push ? prev.hits[k] : null;
      const oldGen = old && (old.taped ? prev.tape.gen : old.gen);
      h.gen = ringGen(h.tuned, h.parts, Math.min(j, h.ringN), oldGen, old ? Math.min(prev.t - old.at, old.ringN) : 0);
      h.push = pushOf(h.m, h.v, old ? old.push : null);
    });
    return state;
  }

  const TAPE_CHUNK = 8192;

  // Adds samples `from` to `from + count` of the shared ring to `ring`. The tape is worked out
  // as far as it is asked for, and drops what its last reader has passed.
  function readTape(state, h, from, count, ring) {
    const tape = state.tape;
    if (!tape.gen) tape.gen = ringGen(h.tuned, h.parts);
    while (tape.made < from + count) {
      const c = Math.floor(tape.made / TAPE_CHUNK);
      if (!tape.chunks[c]) tape.chunks[c] = new Float64Array(TAPE_CHUNK);
      const n = Math.min(from + count, (c + 1) * TAPE_CHUNK) - tape.made;
      fillRing(tape.gen, tape.chunks[c], tape.made - c * TAPE_CHUNK, n);
      tape.made += n;
    }
    for (let i = 0; i < count; i++) {
      const at = from + i;
      ring[i] = tape.chunks[Math.floor(at / TAPE_CHUNK)][at % TAPE_CHUNK];
    }
    if (h.at !== tape.lastAt) return;
    for (let c = Math.floor(from / TAPE_CHUNK) - 1; c >= 0 && tape.chunks[c]; c--) tape.chunks[c] = null;
  }

  function scratch(state, name, n) {
    if (!state[name] || state[name].length < n) state[name] = new Float64Array(n);
    else state[name].fill(0, 0, n);
    return state[name];
  }

  // Writes the next `n` finished samples to `out`, from `off` on.
  function fillState(state, out, off, n) {
    const { p, gains, hits, subN, t } = state;
    state.t = t + n;
    if (state.silent || t >= state.end) {
      out.fill(0, off, off + n);
      return;
    }
    const raw = scratch(state, "raw", n);
    for (const h of hits) {
      const from = Math.max(t, h.at);
      const to = Math.min(t + n, h.at + h.lastN);
      if (to <= from) continue;
      if (!h.push) {
        h.push = pushOf(h.m, h.v);
        if (!h.taped) h.gen = ringGen(h.tuned, h.parts);
      }
      const ringCount = Math.max(0, Math.min(to, h.at + h.ringN) - from);
      if (ringCount > 0) {
        const ring = scratch(state, "ring", ringCount);
        if (h.taped) readTape(state, h, from - h.at, ringCount, ring);
        else fillRing(h.gen, ring, 0, ringCount);
        runPush(h.push, ring, 0, ringCount, raw, from - t);
      }
      const tail = to - from - ringCount;
      if (tail > 0) runPush(h.push, null, 0, tail, raw, from - t + ringCount);
    }
    if (subN > 0) {
      for (const h of hits) {
        const from = Math.max(t, h.at);
        const to = Math.min(t + n, h.at + subN);
        for (let i = from; i < to; i++) {
          raw[i - t] += h.sub * Math.sin(state.subTurn * (i - h.at));
          h.sub *= state.subFade;
        }
      }
    }
    const drive = p.strength / 100;
    const level = drive / gains.peak;
    const gain = foldGain(p);
    const fadeN = Math.min(state.end, nOf(OUT_FADE_S));
    let peak = state.peakSeen;
    for (let i = 0; i < n; i++) {
      const left = state.end - 1 - (t + i);
      const fade = left < 0 ? 0 : left < fadeN ? left / fadeN : 1;
      if (state.stale) {
        peak = Math.max(peak, Math.abs(raw[i]));
        out[off + i] = gains.scale * fade * fold(gain * drive / peak * raw[i]);
      } else {
        out[off + i] = gains.scale * fade * fold(gain * level * raw[i]);
      }
    }
    state.peakSeen = peak;
  }

  // While a voice's levels are stale it is held inside the two limits every finished sound
  // obeys: its peak, and the loudness of its loudest stretch. The hold lets go this slowly.
  const HOLD_RELEASE_S = 0.25;

  class Voice {
    // `gains` are the levels render() gave for these values. Without them the voice is silent
    // and keeps its place, so it comes in at the right point when they arrive. `stale` says
    // the levels were worked out for other values.
    constructor(p, gains, stale) {
      this.state = stateOf(p, gains || null, 0, null, stale);
      this.next = null;
      this.crossed = 0;
      this.waiting = null;
      this.a = null;
      this.b = null;

      // The hold on a voice with stale levels: its gain, and the squares of the last
      // LOUD_WINDOW_S of sound, which give the loudness it is held to.
      this.hold = 1;
      this.recent = new Float64Array(nOf(LOUD_WINDOW_S));
      this.recentAt = 0;
      this.recentSum = 0;
    }

    // New values, heard from the next stretch on. Given without levels, the voice keeps the
    // levels it has and treats them as stale. A change that arrives during a crossover waits
    // for it to end, and only the newest one is kept.
    set(p, gains, stale) {
      this.waiting = { p, gains: gains || (this.next || this.state).gains, stale: gains ? Boolean(stale) : true };
    }

    get done() {
      return !this.waiting && !this.next && this.state.t >= this.state.end;
    }

    // Holds `n` samples of `out` inside the limits while the levels are stale. `w0` and `w1`
    // are how far a crossover to sound with true levels has got at the first and last sample:
    // the hold lets go across it. Both are 0 outside such a crossover.
    held(out, off, n, stale, w0, w1) {
      const recent = this.recent;
      const size = recent.length;
      const release = Math.exp(1 / (HOLD_RELEASE_S * SR));
      let { hold, recentAt, recentSum } = this;
      for (let i = 0; i < n; i++) {
        const x = out[off + i];
        const square = x * x;
        recentSum += square - recent[recentAt];
        recent[recentAt] = square;
        recentAt = recentAt + 1 === size ? 0 : recentAt + 1;
        if (stale) {
          const loud = Math.sqrt(Math.max(0, recentSum) / size);
          hold = Math.min(1, hold * release);
          if (loud * hold > LOUD_RMS) hold = LOUD_RMS / loud;
          if (Math.abs(x) * hold > OUT_LEVEL) hold = OUT_LEVEL / Math.abs(x);
          out[off + i] = x * hold;
        } else if (hold < 1) {
          const w = w0 + (w1 - w0) * (n > 1 ? i / (n - 1) : 1);
          out[off + i] = x * (hold + w * (1 - hold));
        }
      }
      this.hold = hold;
      this.recentAt = recentAt;
      this.recentSum = recentSum;
    }

    // Writes the next `n` samples to `out`, from `off` on.
    fill(out, off, n) {
      const crossN = nOf(CROSS_S);
      while (n > 0) {
        if (!this.next && this.waiting) {
          const { p, gains, stale } = this.waiting;
          this.next = stateOf(p, gains, this.state.t, this.state, stale);
          this.crossed = 0;
          this.waiting = null;
        }
        if (!this.next) {
          fillState(this.state, out, off, n);
          this.held(out, off, n, this.state.stale, 0, 0);
          return;
        }
        const m = Math.min(n, crossN - this.crossed);
        if (!this.a || this.a.length < m) {
          this.a = new Float64Array(m);
          this.b = new Float64Array(m);
        }
        fillState(this.state, this.a, 0, m);
        fillState(this.next, this.b, 0, m);
        for (let i = 0; i < m; i++) {
          const w = (this.crossed + i + 1) / crossN;
          out[off + i] = this.a[i] + w * (this.b[i] - this.a[i]);
        }
        this.held(out, off, m, this.next.stale, (this.crossed + 1) / crossN, (this.crossed + m) / crossN);
        this.crossed += m;
        if (this.crossed === crossN) {
          this.state = this.next;
          this.next = null;
          if (!this.state.stale) this.hold = 1;
        }
        off += m;
        n -= m;
      }
    }
  }

  // This file as text that sets Synth up wherever it runs. The page starts its other threads with it.
  const source = "(" + synthModule + ")(globalThis);";

  const Synth = { SR, DEFAULTS, RING_MAX_S, CROSS_S, materialToRing, partialsOf, renderRaw, render, levelsOf, Voice, source };

  if (typeof module !== "undefined" && module.exports) module.exports = Synth;
  else root.Synth = Synth;
})(typeof self !== "undefined" ? self : this);
