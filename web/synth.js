// One hit on one bar. A push sets off a bank of fading partials.
//
// The push and the ring follow tools/render_examples.py (contact, hit,
// impulse_response, ring_law, scaled). tools/check_web_synth.py compares the two.

(function (root) {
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

  // At 100 the thump is this many times the ring's peak.
  const THUMP_MAX = 5;

  // At 100, scatter can soften a hit by this share and retune it by this many semitones.
  const SCATTER_SOFTER = 0.8;
  const SCATTER_SEMITONES = 7;
  const SCATTER_SEED = 606;
  const FOLD_MAX_GAIN = 8.0;

  const OUT_LEVEL = 0.8;

  // The loudest stretch of every hit is brought to this level, so one hit is not far louder than the next.
  const LOUD_RMS = 0.16;
  const LOUD_WINDOW_S = 0.05;
  const OUT_FADE_S = 0.01;
  // A partial stops once it is this small a share of the loudest partial of the first hit.
  const SILENT = 1e-9;

  // A pitch drop smaller than this many octaves no longer changes the pitch at all.
  const SETTLED = 1e-17;
  const TABLE_SIZE = 4096;
  const MAX_HARMONICS = 64;
  const TABLES_KEPT = 256;

  // Each octave of the octave stack is this loud beside the one below it.
  const OCTAVE_FADE = 0.75;

  // The hiss of the noise band is this wide, as a share of the partial's pitch.
  const NOISE_WIDTH = 0.12;
  const NOISE_SETTLE = 4;
  const NOISE_SEED = 1204;

  const WOOD = { ringLow: 0.08, fall: 2000.0 };
  const METAL = { ringLow: 3.0, fall: 15000.0 };

  const DEFAULTS = {
    strength: 80, contactMs: 0.4, position: 0, thump: 0, thumpPitch: 80, thumpRing: 20,
    pitch: 440, size: 1, count: 6, spacing: 100, tilt: -2.8, wave: "sine", pulseWidth: 25,
    ringLow: WOOD.ringLow, ringHigh: 100 * Math.exp(-HIGH_RING_AT_HZ / WOOD.fall),
    twin: 0, fm: 0, drop: 0, dropMs: 60, stagger: 0, swell: 0, hold: 0, fold: 0,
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

  // ── The bar ────────────────────────────────────────────────────────────────

  function barRoot(n) {
    return n <= BAR_ROOTS.length ? BAR_ROOTS[n - 1] : (2 * n + 1) * Math.PI / 2;
  }

  function barRatio(n) {
    if (n <= FREE_BAR.length) return FREE_BAR[n - 1];
    return (barRoot(n) / BAR_ROOTS[0]) ** 2;
  }

  // How far partial n moves at point x of a free bar, where x runs 0 (end) to 1.
  // The result is 1 at the end. The first term is cosh - sigma * sinh, rearranged
  // so that large roots do not cancel.
  function barMotion(n, x) {
    const b = barRoot(n);
    const den = Math.sinh(b) - Math.sin(b);
    const sigma = (Math.cosh(b) - Math.cos(b)) / den;
    const grow = (Math.sinh(b * (1 - x)) - Math.cosh(b * x) * Math.sin(b)
                  + Math.sinh(b * x) * Math.cos(b)) / den;
    return 0.5 * (grow + Math.cos(b * x) - sigma * Math.sin(b * x));
  }

  // Wood (0) to metal (1), as material_morph() steps it.
  function materialToRing(x) {
    const ringLow = WOOD.ringLow * (METAL.ringLow / WOOD.ringLow) ** x;
    const fall = WOOD.fall * (METAL.fall / WOOD.fall) ** x;
    return { ringLow, ringHigh: 100 * Math.exp(-HIGH_RING_AT_HZ / fall) };
  }

  function ringTime(p, hz) {
    const perHz = Math.log(p.ringHigh / 100) / HIGH_RING_AT_HZ;
    const t = p.ringLow * Math.exp(hz * perHz) * p.size ** 0.7;
    return Math.min(RING_MAX_S, t);
  }

  // Every partial of the bar: pitch Hz, loudness, ring time s, start time s.
  function partialsOf(p) {
    const out = [];
    const s = p.spacing / 100;
    const twinRatio = 2 ** (p.twin / 1200);
    for (let n = 1; n <= p.count; n++) {
      const hz = p.pitch * (n ** (1 - s) * barRatio(n) ** s);
      const a = 10 ** (p.tilt * (n - 1) / 20) * barMotion(n, p.position / 100);
      const start = (n - 1) * p.stagger / 1000;
      const add = (unscaled, loud, twin) => {
        const f = unscaled / p.size;
        out.push({ n, twin, f, a: loud, t60: ringTime(p, unscaled), start,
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

  // Random numbers with mean 0 and spread 1. The same seed gives the same run.
  function randomSource(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return (((t ^ (t >>> 14)) >>> 0) / 4294967296 - 0.5) * Math.sqrt(12);
    };
  }

  // A narrow band of hiss around the partial's pitch: a sine whose size and
  // timing drift at random. The same partial of the same hit always gets the same hiss.
  function noiseBand(p, q) {
    const next = randomSource(NOISE_SEED + 2 * q.n + (q.twin ? 1 : 0) + 97 * (p.hissShift || 0));
    const ease = 1 - Math.exp(-Math.PI * NOISE_WIDTH * q.f / SR);
    const keep = 1 - ease;
    const gain = Math.sqrt((1 - keep * keep) ** 3 / (1 + keep * keep)) / (ease * ease);
    const drift = [0, 0, 0, 0];
    const step = () => {
      drift[0] += ease * (gain * next() - drift[0]);
      drift[1] += ease * (drift[0] - drift[1]);
      drift[2] += ease * (gain * next() - drift[2]);
      drift[3] += ease * (drift[2] - drift[3]);
    };

    // The drift starts already under way, so the partial starts at full size.
    for (let i = 0; i < NOISE_SETTLE / ease; i++) step();
    return (phase) => {
      step();
      return drift[1] * Math.cos(phase) + drift[3] * Math.sin(phase);
    };
  }

  // The table a partial reads, built from the harmonics that fit under HIGHEST_HZ at its top pitch.
  function tableOf(p, topHz) {
    return waveTable(p, Math.max(1, Math.min(MAX_HARMONICS, Math.floor(HIGHEST_HZ / topHz))));
  }

  function waveOf(p, q, topHz) {
    if (p.wave === "sine") return Math.sin;
    if (p.wave === "noise") return noiseBand(p, q);
    const table = tableOf(p, topHz);
    return (phase) => {
      let x = phase / (2 * Math.PI);
      x = (x - Math.floor(x)) * TABLE_SIZE;
      const i = Math.floor(x);
      return table[i] + (x - i) * (table[i + 1] - table[i]);
    };
  }

  // ── The ring ───────────────────────────────────────────────────────────────

  // Adds one fading sine to the ring from sample `from` on. A point turns through the partial's
  // angle each sample and shrinks once the hold is over, so no sine is worked out per sample.
  function addSine(ring, first, from, span, q, phase, env, swell, swellN, holdN, fade) {
    const angle = 2 * Math.PI * q.f / SR;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    let x = q.a * env * Math.cos(phase);
    let y = q.a * env * Math.sin(phase);
    const early = Math.min(span, Math.max(from, swellN, holdN));
    for (let i = from; i < early; i++) {
      ring[first + i] += i < swellN ? y * (0.5 - 0.5 * Math.cos(Math.PI * i / (swell * SR))) : y;
      const k = i >= holdN ? fade : 1;
      const turned = (x * c - y * s) * k;
      y = (x * s + y * c) * k;
      x = turned;
    }
    const cf = c * fade;
    const sf = s * fade;
    for (let i = early; i < span; i++) {
      ring[first + i] += y;
      const turned = x * cf - y * sf;
      y = x * sf + y * cf;
      x = turned;
    }
  }

  // Adds one fading wave to the ring from sample `from` on, read from a table at an even step.
  function addTable(ring, first, from, span, q, table, phase, env, swell, swellN, holdN, fade) {
    const step = q.f / SR * TABLE_SIZE;
    let at = phase / (2 * Math.PI);
    at = (at - Math.floor(at)) * TABLE_SIZE;
    let level = q.a * env;
    const early = Math.min(span, Math.max(from, swellN, holdN));
    for (let i = from; i < early; i++) {
      const k = at | 0;
      let unit = table[k] + (at - k) * (table[k + 1] - table[k]);
      if (i < swellN) unit *= 0.5 - 0.5 * Math.cos(Math.PI * i / (swell * SR));
      ring[first + i] += level * unit;
      if (i >= holdN) level *= fade;
      at += step;
      if (at >= TABLE_SIZE) at -= TABLE_SIZE;
    }
    for (let i = early; i < span; i++) {
      const k = at | 0;
      ring[first + i] += level * (table[k] + (at - k) * (table[k + 1] - table[k]));
      level *= fade;
      at += step;
      if (at >= TABLE_SIZE) at -= TABLE_SIZE;
    }
  }

  function ringOf(p, parts) {
    const heard = parts.filter((q) => q.heard);
    if (!heard.length) return new Float64Array(nOf(0.03));
    const swell = p.swell / 1000;
    const hold = p.hold / 1000;
    const longest = Math.max(...heard.map((q) => q.start + swell + hold + q.t60 * 1.2));
    const n = nOf(longest + 0.03);
    const ring = new Float64Array(n);

    const dropTop = 2 ** (Math.max(0, p.drop) / 12);
    const dropFade = Math.exp(-1 / (p.dropMs / 1000 * SR));
    const fm = p.fm;

    // FM reads the partial below, so each main partial keeps its own signal.
    let below = null;
    let own = null;
    let ownN = 0;

    const swellN = Math.ceil(swell * SR);
    const holdN = Math.ceil(hold * SR);
    const bent = p.drop !== 0;
    const tabled = p.wave !== "sine" && p.wave !== "noise";

    // FM and hiss are worked out sample by sample. Any other partial is, once its pitch drop
    // has died away, a wave at an even step, and the rest of it is added the quick way.
    const quick = fm === 0 && p.wave !== "noise";
    const settledN = bent ? Math.ceil(Math.log(SETTLED / Math.abs(p.drop / 12)) / Math.log(dropFade)) : 0;

    // A quiet partial, or any partial of a soft bounce, reaches silence sooner.
    const top = Math.max(...heard.map((q) => Math.abs(q.a)));
    const share = (p.hitShare === undefined ? 1 : p.hitShare) / top;

    for (const q of heard) {
      const first = nOf(q.start);
      const fade = Math.exp(-FADE_60_DB / (q.t60 * SR));
      const lasts = Math.max(0, Math.ceil(Math.log(SILENT / (Math.abs(q.a) * share)) / Math.log(fade)));
      const span = Math.min(n - first, holdN + lasts);
      const slow = quick ? Math.min(span, settledN) : span;
      let env = 1;
      let phase = 0;
      if (slow > 0) {
        if (fm > 0 && q.n !== ownN) {
          below = own;
          own = new Float64Array(n);
          ownN = q.n;
        }
        const wave = waveOf(p, q, q.f * dropTop);
        const turn = 2 * Math.PI * q.f / SR;
        let bend = p.drop / 12;
        for (let i = 0; i < slow; i++) {
          let ph = turn * i;
          if (bent) {
            ph = phase;
            phase += turn * 2 ** bend;
            bend *= dropFade;
          }
          if (below) ph += fm * below[first + i];
          let unit = env * wave(ph);
          if (i < swellN) unit *= 0.5 - 0.5 * Math.cos(Math.PI * i / (swell * SR));
          ring[first + i] += q.a * unit;
          if (own && !q.twin) own[first + i] = unit;
          if (i >= holdN) env *= fade;
        }
      }
      if (slow === span) continue;
      if (tabled) addTable(ring, first, slow, span, q, tableOf(p, q.f * dropTop), phase, env, swell, swellN, holdN, fade);
      else addSine(ring, first, slow, span, q, phase, env, swell, swellN, holdN, fade);
    }
    return ring;
  }

  // ── The push ───────────────────────────────────────────────────────────────

  // Samples in one contact pulse. A harder hit is shorter.
  function pulseN(p, v) {
    return Math.max(3, nOf(p.contactMs / 1000 * v ** -0.2));
  }

  // Adds a ring run through one contact pulse of `m` samples that carries a push of `v`.
  // The pulse is a raised cosine, so a running sum and one turning point give each sample
  // in a few steps, however long the pulse is.
  function addPushed(out, at, ring, m, v) {
    const angle = 2 * Math.PI / (m - 1);
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const size = v / (m - 1);
    const n = ring.length;
    let sum = 0;
    let re = 0;
    let im = 0;
    for (let t = 0; t < n + m - 1; t++) {
      const come = t < n ? ring[t] : 0;
      const gone = t >= m ? ring[t - m] : 0;
      sum += come - gone;
      const a = re - gone;
      re = come + a * c - im * s;
      im = a * s + im * c;
      out[at + t] += size * (sum - re);
    }
  }

  // Every hit: its start sample, its pulse length, its strength and how far it is tuned
  // from the first, in semitones. Scatter makes the extra hits ragged.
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

  // ── The hit ────────────────────────────────────────────────────────────────

  // The push run through the ring, before levelling.
  function renderRaw(p, parts) {
    const first = ringOf(p, parts || partialsOf(p));
    const hits = hitsOf(p);

    // A hit tuned away from the first rings a bar of its own.
    const rings = hits.map((h, k) => {
      if (h.tune === 0) return first;
      const tuned = Object.assign({}, p, { pitch: p.pitch * 2 ** (h.tune / 12), hissShift: k, hitShare: h.v / hits[0].v });
      return ringOf(tuned, partialsOf(tuned));
    });
    const thumpN = p.thump > 0 ? nOf(1.2 * p.thumpRing / 1000) : 0;
    const end = Math.max(...hits.map((h, k) => h.at + Math.max(thumpN, h.m + rings[k].length - 1)));
    const out = new Float64Array(end);
    for (const [k, h] of hits.entries()) addPushed(out, h.at, rings[k], h.m, h.v);

    // The thump is a fading sine, sized against the ring's own peak.
    if (thumpN > 0) {
      let peak = 0;
      for (let i = 0; i < out.length; i++) peak = Math.max(peak, Math.abs(out[i]));
      const size = THUMP_MAX * p.thump / 100 * (peak || 1) / hits[0].v;
      const turn = 2 * Math.PI * p.thumpPitch / SR;
      const fade = Math.exp(-FADE_60_DB / (p.thumpRing / 1000 * SR));
      for (const h of hits) {
        let env = size * h.v;
        for (let j = 0; j < thumpN; j++) {
          out[h.at + j] += env * Math.sin(turn * j);
          env *= fade;
        }
      }
    }
    return out;
  }

  // Identity up to 1, then the wave turns back at each rail.
  function fold(u) {
    return Math.abs((((u - 1) % 4) + 4) % 4 - 2) - 1;
  }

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

  // Samples ready to play. Hit strength sets how hard the wave is driven into the fold.
  // The loudest stretch is then brought to one level, with the peak held at OUT_LEVEL or under.
  function render(p) {
    const partials = partialsOf(p);
    const raw = renderRaw(p, partials);
    let peak = 0;
    for (let i = 0; i < raw.length; i++) peak = Math.max(peak, Math.abs(raw[i]));
    const samples = new Float32Array(raw.length);
    if (peak > 0) {
      const level = p.strength / 100 / peak;
      const gain = 1 + (FOLD_MAX_GAIN - 1) * p.fold / 100;
      const fadeN = Math.min(raw.length, nOf(OUT_FADE_S));
      let top = 0;
      for (let i = 0; i < raw.length; i++) {
        const left = raw.length - 1 - i;
        const fade = left < fadeN ? left / fadeN : 1;
        samples[i] = fade * fold(gain * level * raw[i]);
        top = Math.max(top, Math.abs(samples[i]));
      }
      const scale = Math.min(OUT_LEVEL / top, LOUD_RMS / loudest(samples));
      for (let i = 0; i < raw.length; i++) samples[i] *= scale;
    }
    return { samples, partials, seconds: raw.length / SR };
  }

  const Synth = { SR, DEFAULTS, RING_MAX_S, materialToRing, partialsOf, renderRaw, render };

  if (typeof module !== "undefined" && module.exports) module.exports = Synth;
  else root.Synth = Synth;
})(typeof self !== "undefined" ? self : this);
