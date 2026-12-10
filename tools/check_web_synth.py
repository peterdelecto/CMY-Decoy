#!/usr/bin/env python3
"""Checks web/synth.js against tools/render_examples.py.

Runs the page's synth in node and compares its numbers with the Python script.
Opens no window and plays no sound.

Usage: python3 tools/check_web_synth.py
"""

import json
import math
import os
import subprocess
import sys

import numpy as np

TOOLS = os.path.dirname(os.path.abspath(__file__))
WEB = os.path.join(os.path.dirname(TOOLS), "web")
sys.path.insert(0, TOOLS)

import render_examples as script  # noqa: E402

RUNNER = r"""
const Synth = require(process.argv[1] + "/synth.js");
const Controls = require(process.argv[1] + "/controls.js");
const Patches = require(process.argv[1] + "/patches.js");
const jobs = JSON.parse(require("fs").readFileSync(0, "utf8"));
const out = jobs.map((job) => {
  if (job.kind === "controls") return { controls: Controls.all(), waves: Controls.WAVES.map((w) => w.id), styles: Controls.ATTACK_STYLES.map((s) => s.id), toggles: Controls.toggles().map((t) => t.id) };
  if (job.kind === "patches") return Patches.PATCHES.map((p) => ({ name: p.name, set: p.set, settings: Patches.settingsOf(p) }));
  if (job.kind === "material") return Synth.materialToRing(job.x);
  const p = Object.assign({}, Synth.DEFAULTS, job.set);
  if (job.kind === "partials") return Synth.partialsOf(p);
  if (job.kind === "raw") return Array.from(Synth.renderRaw(p).subarray(0, job.take || Infinity));

  // The loudness of each part over time, as the Waveform picture splits its wave, beside the sound itself.
  if (job.kind === "levels") {
    const raw = Synth.renderRaw(p);
    const levels = Synth.levelsOf(p, Synth.render(p).gains, raw.length / Synth.SR, job.count);
    return { raw: Array.from(raw), levels: Array.from(levels) };
  }

  // The sound made live, 128 samples at a time, beside the same sound worked out at once.
  // With `to`, the values change to `to` after `at` samples, and the sound is compared with `to`'s.
  // With `stale`, the change comes without its levels, which follow `then` samples later.
  if (job.kind === "voice") {
    const p2 = job.to ? Object.assign({}, p, job.to) : p;
    const first = Synth.render(p), want = Synth.render(p2);
    const voice = new Synth.Voice(p, first.gains);
    const n = Math.max(first.samples.length, want.samples.length) + 256;
    const got = new Float64Array(n);
    const start = process.hrtime.bigint();
    for (let at = 0; at < n; at += 128) {
      const within = (sample) => at <= sample && sample < at + 128;
      if (job.to && within(job.at)) voice.set(p2, job.stale ? undefined : want.gains);
      if (job.stale && within(job.at + job.then)) voice.set(p2, want.gains);
      voice.fill(got, at, Math.min(128, n - at));
    }
    const ms = Number(process.hrtime.bigint() - start) / 1e6;
    const from = job.to ? job.at + (job.stale ? job.then : 0) + job.settle : 0;
    let err = 0, after = 0, peak = 0, jump = 0, plain = 0, top = 0, loud = 0, settled = 0;

    // While the levels are stale: the peak, the loudest 50 ms, and the loudest 50 ms once
    // the first 0.1 s has passed.
    if (job.stale) {
      const w = Math.round(0.05 * Synth.SR), end = Math.min(n, job.at + job.then);
      for (let i = job.at; i < end; i++) top = Math.max(top, Math.abs(got[i]));
      for (let i = job.at; i + w <= end; i += w >> 3) {
        let sum = 0;
        for (let j = i; j < i + w; j++) sum += got[j] * got[j];
        loud = Math.max(loud, Math.sqrt(sum / w));
        if (i >= job.at + 2 * w) settled = Math.max(settled, Math.sqrt(sum / w));
      }
    }
    for (let i = from; i < want.samples.length; i++) err = Math.max(err, Math.abs(got[i] - want.samples[i]));
    for (let i = want.samples.length; i < n; i++) after = Math.max(after, Math.abs(got[i]));
    for (const s of want.samples) peak = Math.max(peak, Math.abs(s));
    for (let i = 1; i < n; i++) jump = Math.max(jump, Math.abs(got[i] - got[i - 1]));
    for (const r of [first, want]) for (let i = 1; i < r.samples.length; i++) plain = Math.max(plain, Math.abs(r.samples[i] - r.samples[i - 1]));
    return { err, after, peak, jump, plain, top, loud, settled, done: voice.done, ms, seconds: n / Synth.SR };
  }

  // How much of real time a live voice takes: over the whole sound, and over its heaviest 46 ms.
  // With `drag`, one value moves every 16 ms, as it does under a moving slider.
  if (job.kind === "load") {
    const r = Synth.render(p);
    const blocks = Math.ceil(r.samples.length / 128), out = new Float64Array(128), WINDOW = 16;
    let whole = 0, heaviest = 0;
    for (const pass of [0, 1]) {
      const voice = new Synth.Voice(p, r.gains), took = new Float64Array(blocks);
      for (let b = 0; b < blocks; b++) {
        const t0 = process.hrtime.bigint();
        if (job.drag && b % 6 === 0) voice.set(Object.assign({}, p, { [job.drag]: p[job.drag] * (1 + 0.01 * ((b / 6) % 5)) }), r.gains);
        voice.fill(out, 0, 128);
        took[b] = Number(process.hrtime.bigint() - t0) / 1e6;
      }
      if (pass === 0) continue;
      const blockMs = 128000 / Synth.SR;
      let sum = 0;
      for (let b = 0; b < blocks; b++) {
        whole += took[b];
        sum += took[b] - (b >= WINDOW ? took[b - WINDOW] : 0);
        if (b >= WINDOW - 1) heaviest = Math.max(heaviest, sum / (WINDOW * blockMs));
      }
      whole /= blocks * blockMs;
    }
    return { whole, heaviest, seconds: r.seconds };
  }

  const start = process.hrtime.bigint();
  const r = Synth.render(p);
  const ms = Number(process.hrtime.bigint() - start) / 1e6;
  let peak = 0, finite = true;
  for (const s of r.samples) { peak = Math.max(peak, Math.abs(s)); finite = finite && Number.isFinite(s); }
  const w = Math.round(0.05 * Synth.SR);
  let most = 0;
  for (let i = 0; i === 0 || i + w <= r.samples.length; i += w >> 1) {
    let sum = 0;
    for (let j = i; j < Math.min(r.samples.length, i + w); j++) sum += r.samples[j] * r.samples[j];
    most = Math.max(most, sum);
  }
  const res = { peak, finite, ms, seconds: r.seconds, loud: Math.sqrt(most / w) };
  if (job.keep) res.samples = Array.from(r.samples);
  return res;
});
process.stdout.write(JSON.stringify(out));
"""

failures = []


def node(jobs):
    done = subprocess.run(["node", "-e", RUNNER, WEB], input=json.dumps(jobs),
                          capture_output=True, text=True)
    if done.returncode != 0:
        raise SystemExit("node failed:\n" + done.stderr)
    return json.loads(done.stdout)


def report(name, ok, detail):
    print(f"{'PASS' if ok else 'FAIL'}  {name:44s} {detail}")
    if not ok:
        failures.append(name)


def as_obj(parts):
    return [(q["f"], q["a"], q["t60"]) for q in parts if q["heard"]]


def worst(a, b):
    """Largest difference between two signals as a share of the peak."""
    a, b = np.asarray(a), np.asarray(b)
    if len(a) != len(b):
        return math.inf
    return float(np.abs(a - b).max() / np.abs(b).max())


def check_material():
    """The wood to metal slider lands on the seven steps of material_morph()."""
    steps = [k / 6.0 for k in range(7)]
    rings = node([{"kind": "material", "x": x} for x in steps])
    parts = node([{"kind": "partials", "set": r} for r in rings])
    freqs = [440.0 * r for r in script.FREE_BAR]
    amps = [1.0, 0.8, 0.6, 0.45, 0.3, 0.2]
    err_f = err_t = err_db = 0.0
    for x, got in zip(steps, parts):
        t_low = 0.08 * (3.0 / 0.08) ** x
        law = script.ring_law(t_low, 2000.0 * (15000.0 / 2000.0) ** x)
        for q, f, a in zip(got, freqs, amps):
            err_f = max(err_f, abs(q["f"] / f - 1.0))
            err_t = max(err_t, abs(q["t60"] / law(f) - 1.0))
            err_db = max(err_db, abs(20.0 * math.log10(q["a"] / a)))
    report("material: pitches", err_f < 1e-12, f"worst {err_f:.1e} of the pitch")
    report("material: ring times", err_t < 1e-9, f"worst {err_t:.1e} of the ring time")
    report("material: loudness of partials", err_db < 1.5, f"worst {err_db:.2f} dB (limit 1.5)")
    return rings


def check_hit(name, change, v, width, limit, shape="sine"):
    """One hit in the page against hit() in the script, on the same partials."""
    change = dict(change, strength=100.0 * v, cutoff=1.0 / width, wave=shape)
    parts, raw = node([{"kind": "partials", "set": change}, {"kind": "raw", "set": change}])
    script.shape = shape
    want = script.hit(as_obj(parts), v, width)
    script.shape = "sine"
    err = worst(raw, want)
    report(name, err < limit, f"worst {err:.1e} of the peak (limit {limit:.0e}), {len(raw)} samples")


def check_odd_even():
    """Even partials sets the level of the even-numbered partials and leaves the odd ones alone."""
    none, half, full = node([{"kind": "partials", "set": {"tilt": 0.0, "count": 24}},
                             {"kind": "partials", "set": {"tilt": 0.0, "count": 24, "evens": 50.0}},
                             {"kind": "partials", "set": {"tilt": 0.0, "count": 24, "evens": 0.0}}])
    flat = max(abs(q["a"] - 1.0) for q in none)
    halved = max(abs(q["a"] - (0.5 if q["n"] % 2 == 0 else 1.0)) for q in half)
    even = max(abs(q["a"]) for q in full if q["n"] % 2 == 0)
    odd = max(abs(q["a"] - 1.0) for q in full if q["n"] % 2 == 1)
    report("even partials: 100 leaves every partial at full loudness", flat < 1e-12, f"worst {flat:.1e} from 1")
    report("even partials: 50 halves the even partials", halved < 1e-12, f"worst {halved:.1e}")
    report("even partials: 0 leaves the odd partials only", even == 0.0 and odd < 1e-12,
           f"even partials {even:.1e}, odd partials {odd:.1e} from 1")


LOUD_RMS = 0.16


def levelled(r):
    """The loudest 50 ms sits at one level, or the peak is at 0.8 and the sound is too spiky to get there."""
    return abs(r["loud"] - LOUD_RMS) < 1e-4 or (abs(r["peak"] - 0.8) < 1e-6 and r["loud"] < LOUD_RMS)


def check_level():
    """With no fold, the page plays the hit unchanged in shape and levelled by loudness."""
    job = {"strength": 50.0}
    raw, played = node([{"kind": "raw", "set": job}, {"kind": "render", "set": job, "keep": True}])
    raw, got = np.asarray(raw), np.asarray(played["samples"])
    body = slice(0, len(raw) - script.n_of(0.01))
    err = float(np.abs(got[body] - raw[body] * np.abs(got).max() / np.abs(raw).max()).max())
    report("level: same shape, loudest 50 ms levelled", err < 1e-6 and levelled(played),
           f"worst {err:.1e}, loudest 50 ms {played['loud']:.4f}, peak {played['peak']:.3f}")


def check_every_slider():
    """Each slider at each end gives sound that is finite and inside the output range."""
    page = node([{"kind": "controls"}])[0]
    controls = [c for c in page["controls"] if c["id"] != "material"]
    jobs, names = [], []
    for c in controls:
        for end in ("min", "max"):
            wave = {"wave": c["onlyFor"]} if "onlyFor" in c else {}
            jobs.append({"kind": "render", "set": dict(wave, **{c["id"]: c[end]})})
            names.append(f"{c['id']} at {c[end]:g}")
    for shape in page["waves"]:
        jobs.append({"kind": "render", "set": {"wave": shape}})
        names.append(f"wave {shape}")
    extreme = {c["id"]: c["max"] for c in controls}
    for shape in ("saw", "noise"):
        jobs.append({"kind": "render", "set": dict(extreme, wave=shape, pitch=440.0, cutoff=2500.0)})
        names.append(f"most sliders at their top, wave {shape}")
    for style in page["styles"]:
        jobs.append({"kind": "render", "set": {"attackStyle": style}})
        names.append(f"attack style {style}")
        jobs.append({"kind": "render", "set": dict(extreme, attackStyle=style, pitch=440.0, cutoff=2500.0)})
        names.append(f"most sliders at their top, attack style {style}")
    got = node(jobs)
    bad = [n for n, r in zip(names, got) if not r["finite"] or r["peak"] > 0.8 + 1e-6 or r["peak"] < 1e-4]
    slow = max(zip(got, names), key=lambda pair: pair[0]["ms"])
    report(f"every slider at both ends ({len(jobs)} hits)", not bad,
           "all finite, in range, not silent" if not bad else "bad: " + ", ".join(bad))
    print(f"      slowest hit: {slow[1]}, {slow[0]['ms']:.0f} ms to make {slow[0]['seconds']:.1f} s of sound")


# One cycle of each added wave, written from its description.
ADDED_WAVES = {
    "pulse": lambda th: np.where(th < 2 * np.pi * 0.25, 1.0, -1.0),
    "octaves": lambda th: sum(0.75 ** j * np.sin(2 ** j * th) for j in range(7)),
}

# One partial that rings long and flat, pushed by a single sample.
LONG_PARTIAL = {"count": 1, "cutoff": 20000.0, "strength": 100.0, "ringLow": 10.0, "ringHigh": 100.0, "pulseWidth": 25.0}


def check_added_waves():
    """Each added wave holds the harmonics of its shape, and none above the audio band."""
    pitch, n = 500, script.SR
    last = int(0.45 * script.SR / pitch)
    names = list(ADDED_WAVES)
    got = node([{"kind": "raw", "set": dict(LONG_PARTIAL, pitch=pitch, wave=w), "take": n} for w in names])
    th = 2 * np.pi * (np.arange(16384) + 0.5) / 16384
    for name, x in zip(names, got):
        have = np.abs(np.fft.rfft(np.asarray(x) * np.hanning(n)))[[pitch * k for k in range(1, last + 5)]]
        have = have / have[0]
        want = np.abs(np.fft.rfft(ADDED_WAVES[name](th)))[1:last + 1]
        want = want / want[0]
        err = float(np.abs(have[:last] - want).max())
        above = float(have[last:].max())
        report(f"wave {name}: harmonics", err < 0.01 and above < 1e-3,
               f"worst {err:.1e} of harmonic 1 over {last} harmonics, {above:.1e} above the band")
    square, wide = node([{"kind": "raw", "set": {"wave": "square"}}, {"kind": "raw", "set": {"wave": "pulse", "pulseWidth": 50.0}}])
    err = worst(wide, square)
    report("wave pulse: width 50 is the square", err < 1e-9, f"worst {err:.1e} of the peak")


def check_noise_band():
    """The noise band keeps its sound near the partial's pitch and is not a steady tone."""
    n = script.SR
    x = node([{"kind": "raw", "set": dict(LONG_PARTIAL, pitch=1000, wave="noise"), "take": n}])[0]
    power = np.abs(np.fft.rfft(np.asarray(x) * np.hanning(n))) ** 2
    near = float(power[800:1201].sum() / power.sum())
    line = float(power[997:1004].sum() / power.sum())
    report("wave noise: a band around the pitch", near > 0.95 and line < 0.8,
           f"{100 * near:.1f}% of the sound within 20% of the pitch, {100 * line:.1f}% within 0.3%")


def pitch_of(part):
    """Pitch of a steady tone, from its upward zero crossings."""
    crossings = np.where((part[:-1] < 0) & (part[1:] >= 0))[0]
    return script.SR * (len(crossings) - 1) / (crossings[-1] - crossings[0])


def check_bounces():
    """With no speed-up or fade every bounce repeats the first hit, and bounce pitch retunes each one."""
    job = {"bounces": 2, "bounceGap": 200.0, "bounceSpeed": 0.0, "bounceFade": 0.0}
    x = np.asarray(node([{"kind": "raw", "set": job}])[0])
    step = script.n_of(0.2)
    first = x[:4000]
    err = max(float(np.abs(x[k * step:k * step + 4000] - first).max()) for k in (1, 2)) / float(np.abs(first).max())
    report("bounces: even and equal at 0 speed-up and fade", err < 1e-9, f"worst {err:.1e} of the peak")
    tones = dict(LONG_PARTIAL, pitch=554.37, ringLow=0.3, bounces=1, bounceGap=500.0,
                 bounceSpeed=0.0, bounceFade=0.0, bouncePitch=-4.0)
    y = np.asarray(node([{"kind": "raw", "set": tones, "take": script.SR}])[0])
    bing, bong = pitch_of(y[2205:11025]), pitch_of(y[24255:33075])
    report("bounce pitch: -4 semitones", abs(bing - 554.37) < 0.5 and abs(bong - 440.0) < 0.5,
           f"{bing:.1f} Hz then {bong:.1f} Hz")


def check_thump():
    """The thump adds a fading sine, five times the ring's peak at 100."""
    job = dict(LONG_PARTIAL, pitch=1000)
    more = dict(job, thump=100.0, thumpPitch=80.0, thumpRing=50.0)
    plain, thumped = node([{"kind": "raw", "set": job, "take": 4000}, {"kind": "raw", "set": more, "take": 4000}])
    full = np.asarray(node([{"kind": "raw", "set": job}])[0])
    added = np.asarray(thumped) - np.asarray(plain)
    n = script.n_of(1.2 * 0.05)
    t = np.arange(n) / script.SR
    want = 5.0 * np.abs(full).max() * np.sin(2 * np.pi * 80.0 * t) * np.exp(-6.908 * t / 0.05)
    err = float(np.abs(added[:n] - want).max() / np.abs(want).max())
    rest = float(np.abs(added[n:]).max())
    report("thump: a fading sine, five times the ring", err < 1e-9 and rest == 0.0,
           f"worst {err:.1e} of the thump over {n} samples, {rest:.1e} after it")


def check_hold():
    """A held partial stays at full strength for the hold time and then fades."""
    job = dict(LONG_PARTIAL, pitch=1000, ringLow=0.3, hold=500.0)
    x = np.abs(np.asarray(node([{"kind": "raw", "set": job, "take": script.SR}])[0]))
    early, late, after = x[4410:6615].max(), x[17640:19845].max(), x[35280:37485].max()
    report("hold: full strength, then the fade", abs(late / early - 1.0) < 1e-3 and after / early < 2e-3,
           f"level at 0.4 s is {late / early:.4f} of the level at 0.1 s, and {after / early:.1e} at 0.8 s")


def check_attack_styles():
    """A blow, a bow and a scrape hold the sound a quarter of a second, and each adds its own unsteadiness."""
    n = script.SR
    tone = dict(LONG_PARTIAL, pitch=1000, ringLow=0.2)
    names = ["strike", "blow", "bow", "scrape"]
    got = node([{"kind": "raw", "set": dict(tone, attackStyle=s), "take": n} for s in names]
               + [{"kind": "raw", "set": dict(tone, hold=250.0), "take": n}])
    sounds = {s: np.pad(np.asarray(x), (0, n - len(x))) for s, x in zip(names + ["held"], got)}

    def level(x, start, end):
        return float(np.sqrt(np.mean(x[int(start * n):int(end * n)] ** 2)))

    def share(x, low, high):
        power = np.abs(np.fft.rfft(x)) ** 2
        return float(power[int(low):int(high) + 1].sum() / power.sum())

    def varies(x):
        held = envelope(x)[int(0.08 * n):int(0.24 * n)]
        return float(held.std() / held.mean())

    struck = level(sounds["strike"], 0.1, 0.2)
    during = {s: level(sounds[s], 0.1, 0.2) for s in names[1:]}
    after = {s: level(sounds[s], 0.45, 0.5) / during[s] for s in names[1:]}
    report("attack styles: held a quarter of a second, then the fade",
           all(during[s] > 20 * struck and after[s] < 1e-2 for s in names[1:]),
           "level from 0.1 s to 0.2 s, beside a strike's: " + ", ".join(f"{s} {during[s] / struck:.0f} times" for s in names[1:])
           + f"; by 0.45 s at most {max(after.values()):.1e} of that")

    # A bar's six partials, which are not harmonics of the first. A blow and a bow pull them
    # onto its harmonics for as long as they last, and let them go back after.
    first = 330.0
    bar = {"pitch": first, "count": 6, "spacing": 100.0, "ringLow": 1.2, "ringHigh": 60.0, "cutoff": 9000.0, "tilt": -2.0}
    own = [q["f"] for q in node([{"kind": "partials", "set": bar}])[0]]
    harmonics = [first * k for k in range(1, 60)]
    got = node([{"kind": "raw", "set": dict(bar, attackStyle=s)} for s in names])
    bars = {s: np.asarray(x) for s, x in zip(names, got)}

    def on_pitches(x, start, end, pitches, width=0.012):
        part = x[int(start * n):int(end * n)]
        power = np.abs(np.fft.rfft(part * np.hanning(len(part)), 1 << 16)) ** 2
        hz = n / (1 << 16)
        keep = np.zeros(len(power), bool)
        for f in pitches:
            keep[int(f * (1 - width) / hz):int(f * (1 + width) / hz) + 1] = True
        return float(power[keep].sum() / power.sum())

    held = {s: on_pitches(bars[s], 0.12, 0.30, harmonics) for s in names}
    freed = {s: on_pitches(bars[s], 0.50, 0.80, own) for s in names}
    report("attack styles: a blow and a bow pull the partials into step",
           held["blow"] > 0.85 and held["bow"] > 0.85 and held["strike"] < 0.6 and held["scrape"] < 0.6 and all(v > 0.95 for v in freed.values()),
           "share of a bar's sound on harmonics of its first partial while held: " + ", ".join(f"{s} {100 * held[s]:.0f}%" for s in names)
           + f"; on the bar's own pitches from 0.5 s: at least {100 * min(freed.values()):.0f}%")

    steady = varies(sounds["held"])
    report("attack styles: a scrape comes in knocks", steady < 1e-3 and varies(sounds["scrape"]) > 0.8,
           f"one partial at 1 kHz, held plain, varies in level by {steady:.1e}, and scraped by {varies(sounds['scrape']):.2f}")


def check_rise():
    """Below 0, Pitch drop starts the partial under its pitch and ends on it."""
    n = script.SR
    job = dict(LONG_PARTIAL, pitch=1000, drop=-12.0, dropMs=20.0)
    x = np.asarray(node([{"kind": "raw", "set": job, "take": n}])[0])
    early, late = pitch_of(x[2:300]), pitch_of(x[22050:44100])
    report("pitch drop below 0: rises to the pitch", early < 700 and abs(late - 1000) < 1,
           f"{early:.0f} Hz in the first 7 ms, {late:.1f} Hz after half a second")


def envelope(x):
    """The loudness of a wave at each sample."""
    spectrum = np.fft.fft(x)
    n = len(x)
    keep = np.zeros(n)
    keep[0] = 1
    keep[1:(n + 1) // 2] = 2
    if n % 2 == 0:
        keep[n // 2] = 1
    return np.abs(np.fft.ifft(spectrum * keep))


def check_levels():
    """The loudness the Waveform picture gives each part is that part's loudness in the sound."""
    count = 200
    tone = dict(LONG_PARTIAL, pitch=1000, count=1, cutoff=2500, swell=30.0, hold=100.0, ringLow=0.5)
    sub = dict(tone, thump=50.0, thumpPitch=400.0, thumpRing=600.0)
    two = dict(tone, count=2, spacing=0, stagger=100.0, tilt=0.0)
    plain, with_sub, pair = node([{"kind": "levels", "set": job, "count": count} for job in (tone, sub, two)])

    def rows(got):
        return np.asarray(got["levels"]).reshape(-1, count)

    def at_columns(x):
        return x[((np.arange(count) + 0.5) * len(x) / count).astype(int)]

    # The ends of a wave bend its measured loudness, so the first and last columns are left out.
    inner = slice(3, count - 3)
    raw = np.asarray(plain["raw"])
    want = at_columns(envelope(raw))
    got = rows(plain)[1]
    err = float(np.abs(got - want)[inner].max() / want.max())

    alone = np.asarray(with_sub["raw"]) - np.pad(raw, (0, len(with_sub["raw"]) - len(raw)))
    want_sub = at_columns(envelope(alone))
    sub_err = float(np.abs(rows(with_sub)[0] - want_sub)[inner].max() / want_sub.max())

    second = rows(pair)[2]
    late = int(np.argmax(second > 0)) * len(pair["raw"]) / count / script.SR
    report("waveform colours: each part's loudness over time", err < 0.02 and sub_err < 0.02 and rows(plain)[0].max() == 0 and abs(late - 0.1) < 0.01,
           f"one partial at 1 kHz under a 2.5 kHz low-pass: worst {err:.1e} of its peak ({want.max():.3f}); "
           f"the sub oscillator: worst {sub_err:.1e} of its peak; a second partial 100 ms later starts at {late * 1000:.0f} ms")


def check_patches():
    """Each patch names real sliders, stays inside their ranges and gives sound."""
    page, patches = node([{"kind": "controls"}, {"kind": "patches"}])
    limits = {c["id"]: c for c in page["controls"]}
    waves = page["waves"]
    bad = []
    for p in patches:
        for key, v in p["set"].items():
            if key in page["toggles"]:
                ok = v in (0, 1)
            elif key == "attackStyle":
                ok = v in page["styles"]
            else:
                ok = v in waves if key == "wave" else key in limits and limits[key]["min"] <= v <= limits[key]["max"]
            if not ok:
                bad.append(f"{p['name']} {key}={v}")
    got = node([{"kind": "render", "set": p["settings"]} for p in patches])
    for p, r in zip(patches, got):
        if not r["finite"] or r["peak"] > 0.8 + 1e-6 or r["peak"] < 1e-4:
            bad.append(f"{p['name']} sound")
    report(f"patches ({len(patches)})", not bad,
           "all inside the slider ranges, finite, not silent" if not bad else "bad: " + ", ".join(bad))
    db = [20 * math.log10(r["loud"]) for r in got]
    report("patches: loudest 50 ms levelled", all(levelled(r) for r in got),
           f"from {min(db):.1f} dB to {max(db):.1f} dB")
    for p, r, d in zip(patches, got, db):
        print(f"      {p['name']}: {r['ms']:.0f} ms to make {r['seconds']:.1f} s of sound, loudest 50 ms {d:.1f} dB, peak {r['peak']:.2f}")


def patch_named(patches, name):
    return next(p["settings"] for p in patches if p["name"] == name)


def check_voice():
    """A sound made live is the sound worked out at once, for every patch and every slider end."""
    page, patches = node([{"kind": "controls"}, {"kind": "patches"}])
    jobs = [{"kind": "voice", "set": p["settings"]} for p in patches]
    names = [p["name"] for p in patches]
    for c in page["controls"]:
        if c["id"] == "material":
            continue
        for end in ("min", "max"):
            wave = {"wave": c["onlyFor"]} if "onlyFor" in c else {}
            jobs.append({"kind": "voice", "set": dict(wave, **{c["id"]: c[end]})})
            names.append(f"{c['id']} at {c[end]:g}")
    for shape in page["waves"]:
        jobs.append({"kind": "voice", "set": {"wave": shape, "fm": 2.0, "drop": 7.0, "twin": 30.0, "bounces": 3, "bouncePitch": 2.0, "thump": 40.0}})
        names.append(f"wave {shape} with FM, pitch bend, detune, tuned repeats and the sub oscillator")
    for style in page["styles"]:
        for shape in ("sine", "saw", "noise"):
            jobs.append({"kind": "voice", "set": {"attackStyle": style, "wave": shape, "hold": 120.0, "stagger": 20.0, "bounces": 2}})
            names.append(f"attack style {style}, wave {shape}, with staggered partials and repeats")
        jobs.append({"kind": "voice", "set": {"attackStyle": style, "fm": 2.0, "drop": 7.0, "twin": 30.0, "bounces": 3, "bouncePitch": 2.0, "thump": 40.0}})
        names.append(f"attack style {style} with FM, pitch bend, detune, tuned repeats and the sub oscillator")
    got = node(jobs)
    bad = [f"{n} ({r['err']:.1e})" for n, r in zip(names, got) if r["err"] > 1e-6 or r["after"] > 0 or not r["done"]]
    worst = max(r["err"] for r in got)
    report(f"live: the same sound as worked out at once ({len(jobs)} sounds)", not bad,
           f"worst difference {worst:.1e} of full scale, and silent after the end" if not bad else "differs: " + ", ".join(bad))

    extreme = {c["id"]: c["max"] for c in page["controls"] if c["id"] != "material"}
    jobs = [{"kind": "load", "set": p["settings"]} for p in patches]
    names = [p["name"] for p in patches]
    for shape in ("saw", "noise"):
        jobs.append({"kind": "load", "set": dict(extreme, wave=shape, pitch=440.0, cutoff=2500.0)})
        names.append(f"most sliders at their top, wave {shape}")
    for style in page["styles"]:
        jobs.append({"kind": "load", "set": dict(extreme, attackStyle=style, pitch=440.0, cutoff=2500.0)})
        names.append(f"most sliders at their top, attack style {style}")
    for p in patches:
        jobs.append({"kind": "load", "set": p["settings"], "drag": "pitch"})
        names.append(f"{p['name']} with Starting pitch moving")
    for style in page["styles"]:
        jobs.append({"kind": "load", "set": dict(patch_named(patches, "Patch 1"), attackStyle=style), "drag": "pitch"})
        names.append(f"Patch 1 with attack style {style} and Starting pitch moving")
    got = node(jobs)
    heavy = max(zip(got, names), key=lambda pair: pair[0]["heaviest"])
    report("live: made faster than it plays", heavy[0]["heaviest"] < 0.5,
           f"the heaviest is {heavy[1]}: {100 * heavy[0]['heaviest']:.0f} % of real time over its heaviest 46 ms, {100 * heavy[0]['whole']:.0f} % over the whole sound")
    for r, n in sorted(zip(got, names), key=lambda pair: -pair[0]["heaviest"])[:6]:
        print(f"      {n}: {100 * r['heaviest']:.0f} % at its heaviest, {100 * r['whole']:.1f} % over the whole sound")


def check_change():
    """Values changed while a sound plays: the sound becomes the changed sound at the same place, with no click."""
    base = {"count": 6, "bounces": 2, "bounceGap": 120.0, "thump": 30.0, "thumpRing": 300.0, "ringLow": 1.0, "ringHigh": 60.0}
    at, settle = 4410, 441 + 2000
    same_pitch = {
        "decay": {"ringLow": 3.0, "ringHigh": 20.0},
        "loudness tilt and even partials": {"tilt": 2.0, "evens": 20.0},
        "number of partials": {"count": 12},
        "low-pass cutoff": {"cutoff": 600.0},
        "wavefold": {"fold": 60.0},
        "sub oscillator": {"thump": 80.0, "thumpPitch": 55.0},
        "attack and hold": {"swell": 30.0, "hold": 200.0},
        "repeats": {"bounces": 5, "bounceGap": 80.0, "bounceFade": 10.0},
    }
    got = node([{"kind": "voice", "set": base, "to": to, "at": at, "settle": settle} for to in same_pitch.values()])
    bad = [f"{n} ({r['err'] / r['peak']:.1e})" for n, r in zip(same_pitch, got) if r["err"] > 1e-3 * r["peak"]]
    worst = max(r["err"] / r["peak"] for r in got)
    report(f"live: a change gives the changed sound at the same place ({len(got)} changes)", not bad,
           f"55 ms after the change, worst difference {worst:.1e} of the peak" if not bad else "differs: " + ", ".join(bad))

    any_change = dict(same_pitch, **{
        "starting pitch": {"pitch": 620.0},
        "pitch spacing": {"spacing": 20.0},
        "wave shape": {"wave": "saw"},
        "detune": {"twin": 40.0},
        "FM amount": {"fm": 3.0},
        "pitch bend": {"drop": 12.0},
        "repeat pitch": {"bouncePitch": 3.0},
        "time spacing": {"stagger": 20.0},
        "attack style to blow": {"attackStyle": "blow"},
        "attack style to bow": {"attackStyle": "bow"},
        "attack style to scrape": {"attackStyle": "scrape"},
    })
    got = node([{"kind": "voice", "set": base, "to": to, "at": at, "settle": settle} for to in any_change.values()])
    bad = [f"{n} ({r['jump'] / r['plain']:.2f})" for n, r in zip(any_change, got) if r["jump"] > 1.5 * r["plain"]]
    most = max(r["jump"] / r["plain"] for r in got)
    report(f"live: a change makes no click ({len(got)} changes)", not bad,
           f"largest jump between samples is {most:.2f} times the largest in either sound alone" if not bad else "clicks: " + ", ".join(bad))


def check_stale():
    """A value changed before its new levels are worked out: the sound stays inside the limits of a finished sound."""
    page, patches = node([{"kind": "controls"}, {"kind": "patches"}])
    patch = {p["name"]: p["settings"] for p in patches}
    base = {"count": 6, "ringLow": 1.0, "ringHigh": 60.0}
    cases = {
        "Patch 10, Wavefold 0 to 100": (patch["Patch 10"], {"fold": 100.0}),
        "808 kick, Wavefold 0 to 100": (patch["808 kick"], {"fold": 100.0}),
        "Patch 1, Wavefold 8 to 100": (patch["Patch 1"], {"fold": 100.0}),
        "Patch 2, Wavefold 100 to 0": (patch["Patch 2"], {"fold": 0.0}),
        "6 partials to 24, tilted up": (base, {"count": 24, "tilt": 3.0}),
        "sub oscillator 0 to 100": (base, {"thump": 100.0, "thumpRing": 400.0}),
    }
    got = node([{"kind": "voice", "set": was, "to": to, "at": 2205, "settle": 441 + 2000, "stale": True, "then": 26460}
                for was, to in cases.values()])
    # The hold reads the last 50 ms, so the 50 ms after a sudden rise can pass over the level.
    # The limit here is 1.5 times the level, which is 3.5 dB.
    bad = [f"{n} (peak {r['top']:.2f}, loudest 50 ms {r['loud']:.3f})" for n, r in zip(cases, got)
           if r["top"] > 0.8 + 1e-9 or r["loud"] > 1.5 * LOUD_RMS]
    report(f"live: a change is held to a finished sound's limits before its levels arrive ({len(got)} changes)", not bad,
           f"while the levels were stale: peak at most {max(r['top'] for r in got):.2f} (limit 0.80), loudest 50 ms at most {max(r['loud'] for r in got):.3f}, and {max(r['settled'] for r in got):.3f} once 0.1 s had passed (level 0.160, limit 0.240)"
           if not bad else "too loud: " + ", ".join(bad))
    late = [f"{n} ({r['err'] / r['peak']:.1e})" for n, r in zip(cases, got) if r["err"] > 1e-3 * r["peak"]]
    report("live: the true levels take over when they arrive", not late,
           f"55 ms after they arrive, worst difference {max(r['err'] / r['peak'] for r in got):.1e} of the peak" if not late else "differs: " + ", ".join(late))


def main():
    rings = check_material()
    check_hit("hit: wood, sine", rings[0], 0.8, 0.0004, 1e-8)
    check_hit("hit: metal, sine", rings[6], 0.8, 0.0004, 1e-8)
    check_hit("hit: soft, long contact", rings[3], 0.3, 0.001, 1e-8)
    check_hit("hit: upward tilt", dict(rings[6], tilt=3.0, count=12), 0.8, 0.0004, 1e-8)
    for shape in ("square", "saw", "triangle"):
        check_hit(f"hit: wood, {shape}", rings[0], 0.8, 0.0004, 2e-3, shape)
    check_odd_even()
    check_level()
    check_added_waves()
    check_noise_band()
    check_thump()
    check_hold()
    check_attack_styles()
    check_rise()
    check_bounces()
    check_every_slider()
    check_patches()
    check_levels()
    check_voice()
    check_change()
    check_stale()
    print()
    if failures:
        print(f"{len(failures)} check(s) FAILED: " + ", ".join(failures))
        sys.exit(1)
    print("All checks passed.")


if __name__ == "__main__":
    main()
