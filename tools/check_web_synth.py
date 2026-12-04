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
const Presets = require(process.argv[1] + "/presets.js");
const jobs = JSON.parse(require("fs").readFileSync(0, "utf8"));
const out = jobs.map((job) => {
  if (job.kind === "controls") return { controls: Controls.all(), waves: Controls.WAVES.map((w) => w.id) };
  if (job.kind === "presets") return Presets.PRESETS.map((p) => ({ name: p.name, set: p.set, settings: Presets.settingsOf(p) }));
  if (job.kind === "material") return Synth.materialToRing(job.x);
  const p = Object.assign({}, Synth.DEFAULTS, job.set);
  if (job.kind === "partials") return Synth.partialsOf(p);
  if (job.kind === "raw") return Array.from(Synth.renderRaw(p).subarray(0, job.take || Infinity));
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
    change = dict(change, strength=100.0 * v, contactMs=1000.0 * width, wave=shape)
    parts, raw = node([{"kind": "partials", "set": change}, {"kind": "raw", "set": change}])
    script.shape = shape
    want = script.hit(as_obj(parts), v, width)
    script.shape = "sine"
    err = worst(raw, want)
    report(name, err < limit, f"worst {err:.1e} of the peak (limit {limit:.0e}), {len(raw)} samples")


def check_size():
    """Size follows scaled() in the script."""
    base, big = node([{"kind": "partials", "set": {}}, {"kind": "partials", "set": {"size": 3.0}}])
    want = script.scaled(as_obj(base), 3.0)
    err = max(max(abs(q["f"] / f - 1.0), abs(q["t60"] / t - 1.0)) for q, (f, _, t) in zip(big, want))
    report("size: pitch and ring time", err < 1e-12, f"worst {err:.1e}")


def check_position():
    """A hit at the end moves every partial. A hit in the middle misses the even ones."""
    end, mid, far = node([{"kind": "partials", "set": {"tilt": 0.0, "count": 24}},
                          {"kind": "partials", "set": {"tilt": 0.0, "count": 24, "position": 50.0}},
                          {"kind": "partials", "set": {"tilt": 0.0, "count": 24, "position": 31.0}}])
    at_end = max(abs(q["a"] - 1.0) for q in end)
    even = max(abs(q["a"]) for q in mid if q["n"] % 2 == 0)
    odd = min(abs(q["a"]) for q in mid if q["n"] % 2 == 1)
    bound = max(abs(q["a"]) for q in far)
    report("position: end moves every partial", at_end < 1e-9, f"worst {at_end:.1e} from 1")
    report("position: middle misses even partials", even < 1e-6 and odd > 0.3,
           f"even at most {even:.1e}, odd at least {odd:.2f}")
    report("position: 24 partials stay in range", bound <= 1.0 + 1e-9, f"largest {bound:.3f}")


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
        jobs.append({"kind": "render", "set": dict(extreme, wave=shape, pitch=440.0, size=1.0, contactMs=0.4)})
        names.append(f"most sliders at their top, wave {shape}")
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
LONG_PARTIAL = {"count": 1, "contactMs": 0.05, "strength": 100.0, "ringLow": 10.0, "ringHigh": 100.0, "pulseWidth": 25.0}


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


def check_rise():
    """Below 0, Pitch drop starts the partial under its pitch and ends on it."""
    n = script.SR
    job = dict(LONG_PARTIAL, pitch=1000, drop=-12.0, dropMs=20.0)
    x = np.asarray(node([{"kind": "raw", "set": job, "take": n}])[0])
    early, late = pitch_of(x[2:300]), pitch_of(x[22050:44100])
    report("pitch drop below 0: rises to the pitch", early < 700 and abs(late - 1000) < 1,
           f"{early:.0f} Hz in the first 7 ms, {late:.1f} Hz after half a second")


def check_presets():
    """Each preset names real sliders, stays inside their ranges and gives sound."""
    page, presets = node([{"kind": "controls"}, {"kind": "presets"}])
    limits = {c["id"]: c for c in page["controls"]}
    waves = page["waves"]
    bad = []
    for p in presets:
        for key, v in p["set"].items():
            ok = v in waves if key == "wave" else key in limits and limits[key]["min"] <= v <= limits[key]["max"]
            if not ok:
                bad.append(f"{p['name']} {key}={v}")
    got = node([{"kind": "render", "set": p["settings"]} for p in presets])
    for p, r in zip(presets, got):
        if not r["finite"] or r["peak"] > 0.8 + 1e-6 or r["peak"] < 1e-4:
            bad.append(f"{p['name']} sound")
    report(f"presets ({len(presets)})", not bad,
           "all inside the slider ranges, finite, not silent" if not bad else "bad: " + ", ".join(bad))
    db = [20 * math.log10(r["loud"]) for r in got]
    report("presets: loudest 50 ms levelled", all(levelled(r) for r in got),
           f"from {min(db):.1f} dB to {max(db):.1f} dB")
    for p, r, d in zip(presets, got, db):
        print(f"      {p['name']}: {r['ms']:.0f} ms to make {r['seconds']:.1f} s of sound, loudest 50 ms {d:.1f} dB, peak {r['peak']:.2f}")


def main():
    rings = check_material()
    check_hit("hit: wood, sine", rings[0], 0.8, 0.0004, 1e-8)
    check_hit("hit: metal, sine", rings[6], 0.8, 0.0004, 1e-8)
    check_hit("hit: soft, long contact", rings[3], 0.3, 0.001, 1e-8)
    check_hit("hit: off the end, upward tilt", dict(rings[6], position=28.0, tilt=3.0, count=12), 0.8, 0.0004, 1e-8)
    for shape in ("square", "saw", "triangle"):
        check_hit(f"hit: wood, {shape}", rings[0], 0.8, 0.0004, 2e-3, shape)
    check_size()
    check_position()
    check_level()
    check_added_waves()
    check_noise_band()
    check_thump()
    check_hold()
    check_rise()
    check_bounces()
    check_every_slider()
    check_presets()
    print()
    if failures:
        print(f"{len(failures)} check(s) FAILED: " + ", ".join(failures))
        sys.exit(1)
    print("All checks passed.")


if __name__ == "__main__":
    main()
