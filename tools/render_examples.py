#!/usr/bin/env python3
"""Renders the example sounds of SPEC.md section 7 to WAV files.

Every sound is synthesized. A touch feeds an object. The touch is a contact
pulse or a stick-slip friction loop. The object is a bank of ringing partials.

Each sound is rendered four times. The partials are sine waves in the first
set, then square, saw and triangle waves in files that carry the shape's name.

Usage: python3 tools/render_examples.py [output_dir]
"""

import math
import os
import sys
import wave

import numpy as np

SR = 44100
SEED = 1204
SHAPES = ("sine", "square", "saw", "triangle")

rng = np.random.default_rng(SEED)
shape = "sine"


def n_of(seconds):
    return int(round(seconds * SR))


# ── Objects ──────────────────────────────────────────────────────────────────
#
# An object is a list of partials (frequency Hz, loudness, ring time s).
# Ring time is the time a partial takes to fall 60 dB.

FREE_BAR = (1.0, 2.756, 5.404, 8.933, 13.344, 18.638)
CLAMPED_BAR = (1.0, 6.267, 17.548, 34.387, 56.843)


def ring_law(t_low, f_fall):
    """Ring time against frequency. High partials die faster."""
    return lambda f: t_low * math.exp(-f / f_fall)


WOOD = ring_law(0.09, 3500.0)
GLASS = ring_law(0.45, 9000.0)
CERAMIC = ring_law(0.22, 6000.0)
COIN = ring_law(0.20, 12000.0)


def cardboard(f):
    return 0.02 + 0.10 * math.exp(-f / 450.0)


def partials(freqs, amps, law):
    return [(f, a, law(f)) for f, a in zip(freqs, amps)]


def scaled(obj, size):
    """A bigger object is lower and rings longer."""
    return [(f / size, a, t * size ** 0.7) for f, a, t in obj]


def vary(obj, amount=0.4):
    """Where the touch lands changes each partial's loudness."""
    return [(f, a * (1.0 - amount * rng.random()), t) for f, a, t in obj]


def board(length_m):
    """A 2x4 offcut. It bends across its 38 mm and its 89 mm face."""
    flat = 184.0 / length_m ** 2
    edge = flat * 89.0 / 38.0
    freqs = [flat * r for r in FREE_BAR] + [edge * r for r in FREE_BAR[:4]]
    amps = [1.0 / (i + 1) ** 0.7 for i in range(6)]
    amps += [0.7 / (i + 1) ** 0.7 for i in range(4)]
    return partials(freqs, amps, WOOD)


STICK = partials([339.0 * r for r in FREE_BAR],
                 [0.15, 0.35, 0.9, 1.0, 0.6, 0.3], ring_law(0.05, 4000.0))
HOOP = partials([1150.0, 1890.0, 2740.0, 3620.0, 4810.0],
                [0.30, 0.25, 0.20, 0.15, 0.10], lambda _: 0.14)
DRUM_HEAD = [(190.0, 0.20, 0.12), (330.0, 0.12, 0.08)]

PEBBLE = [(3100.0, 1.0, 0.009), (4700.0, 0.9, 0.007),
          (6900.0, 0.7, 0.005), (9800.0, 0.4, 0.004)]

# Glass partials come in close pairs, which makes the ring shimmer.
BOTTLE = partials([1720.0, 1733.0, 2890.0, 2904.0, 4150.0, 5480.0, 6900.0, 8600.0],
                  [1.0, 0.6, 0.7, 0.4, 0.5, 0.35, 0.25, 0.15], GLASS)
BOTTLE_AIR = [(200.0, 0.12, 0.06)]

MUG_FREQS = [1850.0, 1965.0, 4300.0, 4420.0, 7100.0, 9800.0]

COIN_RATIOS = (1.0, 1.73, 2.33, 3.2)
COIN_AMPS = (1.0, 0.5, 0.4, 0.2)
COINS = [partials([f0 * r for r in COIN_RATIOS], COIN_AMPS, COIN)
         for f0 in (5200.0, 6100.0, 7400.0, 8900.0, 10300.0)]
TABLE = [(210.0, 0.5, 0.05), (340.0, 0.3, 0.04), (520.0, 0.2, 0.03)]

BOX = partials([88.0, 131.0, 187.0, 262.0, 351.0, 470.0, 640.0],
               [1.0, 0.9, 0.9, 0.8, 0.6, 0.45, 0.3], cardboard)


# ── Signal helpers ───────────────────────────────────────────────────────────

def shaped(phase, top_hz):
    """One wave of the current shape at `phase`, with nothing above the audio band.

    `top_hz` is the highest pitch the phase reaches. Square, saw and triangle
    are built from their own harmonics, up to 64 of them.
    """
    if shape == "sine":
        return np.sin(phase)
    last = max(1, min(64, int(0.45 * SR / top_hz)))
    y = np.zeros_like(phase)
    if shape == "square":
        for k in range(1, last + 1, 2):
            y += np.sin(k * phase) / k
        return 4.0 / np.pi * y
    if shape == "saw":
        for k in range(1, last + 1):
            y += (-1.0) ** (k + 1) * np.sin(k * phase) / k
        return 2.0 / np.pi * y
    for k in range(1, last + 1, 2):
        y += (-1.0) ** ((k - 1) // 2) * np.sin(k * phase) / (k * k)
    return 8.0 / np.pi ** 2 * y


def impulse_response(obj, dur):
    t = np.arange(n_of(dur)) / SR
    h = np.zeros(len(t))
    for f, a, t60 in obj:
        if 20.0 <= f <= 0.45 * SR:
            h += a * np.exp(-6.908 * t / t60) * shaped(2 * np.pi * f * t, f)
    return h


def convolve(x, h):
    n = len(x) + len(h) - 1
    size = 1 << (n - 1).bit_length()
    return np.fft.irfft(np.fft.rfft(x, size) * np.fft.rfft(h, size), size)[:n]


def band_noise(n, lo, hi):
    f = np.fft.rfftfreq(n, 1.0 / SR)
    f[0] = 1e-9
    shape = 1.0 / np.sqrt(1.0 + (lo / f) ** 8) / np.sqrt(1.0 + (f / hi) ** 8)
    x = np.fft.irfft(np.fft.rfft(rng.standard_normal(n)) * shape, n)
    return x / (np.sqrt(np.mean(x * x)) + 1e-12)


def highpass(x, fc):
    f = np.fft.rfftfreq(len(x), 1.0 / SR)
    f[0] = 1e-9
    return np.fft.irfft(np.fft.rfft(x) / np.sqrt(1.0 + (fc / f) ** 8), len(x))


def mix(parts, tail=0.0):
    """Sums (start time s, signal) pairs into one signal."""
    end = max(n_of(t) + len(x) for t, x in parts) + n_of(tail)
    out = np.zeros(end)
    for t, x in parts:
        i = n_of(t)
        out[i:i + len(x)] += x
    return out


def envelope(n, points):
    """Straight lines through (time s, value) points."""
    times, values = zip(*points)
    return np.interp(np.arange(n) / SR, times, values)


# ── Touches ──────────────────────────────────────────────────────────────────

def contact(v, width):
    """One contact pulse. A harder hit is shorter and carries more push."""
    p = np.hanning(max(3, n_of(width * v ** -0.2)))
    return v * p / p.sum()


def hit(obj, v=1.0, width=0.0004, rough=0.0):
    """One hit. `rough` adds the grit of a coarse surface to the contact."""
    exc = contact(v, width)
    if rough:
        nb = n_of(0.003)
        grit = rng.standard_normal(nb) * np.exp(-np.arange(nb) / (0.0008 * SR))
        grit *= rough * v / np.abs(grit).sum()
        exc = np.pad(exc, (0, max(0, nb - len(exc))))
        exc[:nb] += grit
    dur = max(t for _, _, t in obj) * 1.2 + 0.03
    return convolve(exc, impulse_response(obj, dur))


def many_hits(objs, dur, rate, fall, width, v_fall=None, floor=None):
    """Random small hits. The rate falls off with time constant `fall`."""
    n = n_of(dur)
    trains = [np.zeros(n) for _ in objs]
    floor_train = np.zeros(n)
    t = 0.0
    while True:
        t += rng.exponential(1.0 / max(rate * math.exp(-t / fall), 0.5))
        i = n_of(t)
        if i >= n - 64:
            break
        v = 0.12 + 0.88 * rng.random() ** 2
        if v_fall:
            v *= math.exp(-t / v_fall)
        p = contact(v, width)
        trains[rng.integers(len(objs))][i:i + len(p)] += p
        if floor and v > 0.45:
            q = contact(0.3 * v, 0.0008)
            floor_train[i:i + len(q)] += q
    out = sum(convolve(tr, impulse_response(o, 0.5)) for tr, o in zip(trains, objs))
    if floor:
        out = out + convolve(floor_train, impulse_response(floor, 0.5))
    return out


def scrape(obj, speed, grain_rate=350.0):
    """A stroke across a rough surface. `speed` runs 0 to 1 over the stroke."""
    n = len(speed)
    s = speed / (speed.max() + 1e-12)
    dark = band_noise(n, 150.0, 1200.0)
    bright = band_noise(n, 1200.0, 9000.0)
    force = 0.004 * s * ((1.0 - s) * dark + s * bright)
    t = 0.0
    while True:
        t += rng.exponential(1.0 / grain_rate)
        i = n_of(t)
        if i >= n - 64:
            break
        if rng.random() < s[i]:
            p = contact(0.03 + 0.12 * s[i] * rng.random(), 0.0003)
            force[i:i + len(p)] += p
    return highpass(convolve(force, impulse_response(obj, 0.4)), 80.0)


def zeta(f, t60):
    return 6.908 / (t60 * 2 * math.pi * f)


def rub(modes, speed, press, bend=None, mu_s=0.9, mu_d=0.35, v_fall=0.05, v_stick=0.004):
    """Stick-slip friction on a ringing object.

    `modes` holds (frequency Hz, mobility, damping ratio). `speed` is the
    rubbing speed and `press` the pressing force, one value per sample.
    `bend` scales every frequency per sample. Returns each partial's motion
    (position, velocity, frequency in rad/s, highest pitch) and the friction force.
    """
    dt = 1.0 / SR
    w = [2.0 * SR * math.sin(math.pi * f / SR) for f, _, _ in modes]
    g = [m[1] for m in modes]
    z = [m[2] for m in modes]
    count = len(modes)
    x = [0.0] * count
    v = [0.0] * count
    speed = speed.tolist()
    press = press.tolist()
    bend = bend.tolist() if bend is not None else None
    xs = [[0.0] * len(speed) for _ in range(count)]
    vs = [[0.0] * len(speed) for _ in range(count)]
    pull = [0.0] * len(speed)
    surface = 0.0
    for k in range(len(speed)):
        slip = speed[k] - surface
        mu = mu_d + (mu_s - mu_d) * math.exp(-(slip / v_fall) ** 2)
        force = press[k] * mu * math.tanh(slip / v_stick)
        b = bend[k] if bend is not None else 1.0
        surface = 0.0
        for i in range(count):
            wi = w[i] * b
            v[i] += dt * (g[i] * force - 2.0 * z[i] * wi * v[i] - wi * wi * x[i])
            x[i] += dt * v[i]
            surface += v[i]
            xs[i][k] = x[i]
            vs[i][k] = v[i]
        pull[k] = force
    scale = np.array(bend) if bend is not None else 1.0
    rings = [(np.array(xs[i]), np.array(vs[i]), w[i] * scale, modes[i][0] * float(np.max(scale)))
             for i in range(count)]
    return rings, np.array(pull)


def radiated(rings, force, share, floor_hz):
    """What is heard of a rub. The ringing surface plus a share of the raw friction.

    Each partial's swing is redrawn in the current shape at the same size and phase.
    """
    surface = np.zeros(len(force))
    for x, v, w, top in rings:
        surface += np.hypot(v, w * x) * shaped(np.arctan2(w * x, v) + np.pi / 2, top)
    surface /= np.abs(surface).max() + 1e-12
    f = highpass(force, floor_hz)
    return surface + share * f / (np.abs(f).max() + 1e-12)


# ── Wood / rock ──────────────────────────────────────────────────────────────

def clack(v, a=0.55, b=0.70):
    """A 2x4 on a 2x4. Both boards ring, and loose boards chatter once."""
    obj = vary(board(a)) + vary(board(b))
    first = hit(obj, v, 0.00035, rough=0.5)
    second = hit(vary(obj, 0.3), 0.18 * v, 0.00035, rough=0.5)
    return mix([(0.0, first), (rng.uniform(0.008, 0.014), second)])


def rim_tick(v):
    """A stick on the snare rim. The stick, the hoop, the head and the wires."""
    y = hit(vary(STICK, 0.3) + vary(HOOP, 0.3) + DRUM_HEAD, v, 0.00035, rough=0.15)
    n = n_of(0.25)
    wires = band_noise(n, 2500.0, 7000.0) * np.exp(-np.arange(n) / (0.03 * SR))
    return mix([(0.0, y), (0.002, 0.03 * v * wires)])


def ruler_twang(f1, dur):
    """A ruler held on a desk edge. It slaps the desk once per swing."""
    n = n_of(dur)
    t = np.arange(n) / SR
    e = np.exp(-6.908 * t / (dur * 0.7))
    phase = 2 * np.pi * np.cumsum(f1 * (1.0 + 0.35 * e * e)) / SR
    top = 1.35 * f1
    lead = np.pi / 2
    tone = e * (0.5 * shaped(phase + lead, top) + 0.25 * e * shaped(2 * phase + lead, 2 * top)
                + 0.12 * e * e * shaped(3 * phase + lead, 3 * top))
    slap = np.zeros(n)
    for i in np.flatnonzero(np.diff(np.floor(phase / (2 * np.pi))) > 0):
        if e[i] > 0.12:
            p = contact(e[i] ** 1.5 * (0.8 + 0.4 * rng.random()), 0.0006)
            slap[i:i + len(p)] += p[:n - i]
    body = partials([f1 * r for r in CLAMPED_BAR[1:]], [1.0, 0.8, 0.5, 0.3],
                    ring_law(0.06, 3000.0)) + [(180.0, 0.5, 0.05), (420.0, 0.3, 0.04)]
    buzz = convolve(slap, impulse_response(body, 0.12))[:n]
    return 0.8 * tone + 0.6 * buzz


def stroke(dur):
    return np.sin(np.pi * np.arange(n_of(dur)) / n_of(dur)) ** 1.5


def wood_rock():
    yield "01_2x4_on_2x4", mix([(0.0, clack(0.45)), (0.7, clack(0.7)), (1.4, clack(1.0))], 0.2)
    yield "02_stick_on_rim", mix([(0.0, rim_tick(0.45)), (0.6, rim_tick(0.7)),
                                  (1.2, rim_tick(1.0))], 0.2)
    yield "03_ruler_twang", mix([(0.0, ruler_twang(52.0, 1.6)), (1.8, ruler_twang(78.0, 1.2))])
    yield "04_pebble_clack", mix([(0.0, hit(vary(PEBBLE, 0.3), 0.5, 0.00012)),
                                  (0.5, hit(vary(PEBBLE, 0.3), 0.75, 0.00012)),
                                  (1.0, hit(vary(PEBBLE, 0.3), 1.0, 0.00012))], 0.3)
    yield "05_scrape_along_2x4", mix([(0.0, scrape(board(0.9), stroke(0.7))),
                                      (0.95, scrape(board(0.9), stroke(0.55)))], 0.1)


# ── Metal / ceramic / glass ──────────────────────────────────────────────────

def flick(v, size=1.0):
    obj = scaled(vary(BOTTLE, 0.35) + BOTTLE_AIR, size)
    return hit(obj, v, 0.0003 * size ** 0.5)


def mug_tap(v, amps):
    return hit(partials(MUG_FREQS, amps, CERAMIC), v, 0.00015)


def coins(dur=2.0, rate=45.0):
    return many_hits(COINS, dur, rate, 0.45, 0.00008, v_fall=0.8, floor=TABLE)


def glass_rim(f0=587.0, hold=2.6, dur=4.4):
    """A wet finger on a glass rim. The finger lifts and the glass rings on."""
    n = n_of(dur)
    modes = [(f0, 1.0, zeta(f0, 2.5)), (f0 * 1.006, 0.8, zeta(f0, 2.5)),
             (f0 * 2.32, 0.25, zeta(f0 * 2.32, 1.4)), (f0 * 4.02, 0.1, zeta(f0 * 4.02, 0.8))]
    speed = envelope(n, [(0.0, 0.0), (0.3, 0.15), (hold, 0.15), (hold + 0.1, 0.0), (dur, 0.0)])
    press = envelope(n, [(0.0, 0.0), (0.05, 8.0), (hold, 8.0), (hold + 0.05, 0.0), (dur, 0.0)])
    press = press * (1.0 + 0.05 * band_noise(n, 5.0, 400.0))
    rings, force = rub(modes, speed, press, v_fall=0.15)
    circling = 1.0 + 0.2 * np.sin(2 * np.pi * 3.7 * np.arange(n) / SR) * np.clip(press / 8.0, 0.0, 1.0)
    return radiated(rings, force, 0.08, 200.0) * circling


def metal_ceramic_glass():
    yield "06_bottle_flick", mix([(0.0, flick(0.4)), (0.8, flick(0.7)), (1.6, flick(1.0))], 0.1)
    yield "07_mug_tap", mix([(0.0, mug_tap(0.8, [1.0, 0.15, 0.6, 0.1, 0.4, 0.2])),
                             (0.7, mug_tap(0.8, [0.15, 1.0, 0.1, 0.6, 0.4, 0.2])),
                             (1.4, mug_tap(1.0, [0.7, 0.7, 0.4, 0.4, 0.3, 0.15]))], 0.1)
    yield "08_coins", coins()
    yield "09_wet_finger_on_glass_rim", glass_rim()


# ── Soft / stretched / hollow ────────────────────────────────────────────────

def box_thump(v):
    y = hit(vary(BOX, 0.3), v, 0.0022)
    n = n_of(0.08)
    paper = band_noise(n, 700.0, 3500.0) * np.exp(-np.arange(n) / (0.012 * SR))
    return mix([(0.0, y), (0.0, 0.25 * v * paper)])


def band_pluck(f0=110.0, v=1.0, dur=0.9):
    """A rubber band. A hard pluck stretches it, so the pitch starts high."""
    n = n_of(dur)
    t = np.arange(n) / SR
    phase = 2 * np.pi * np.cumsum(f0 * (1.0 + 0.10 * v * np.exp(-t / 0.035))) / SR
    y = np.zeros(n)
    for k in range(1, 15):
        if k * f0 * 1.1 > 0.45 * SR:
            break
        t60 = 0.38 / (1.0 + 0.10 * k * k)
        y += math.sin(k * math.pi * 0.28) / k ** 1.3 * np.exp(-6.908 * t / t60) * shaped(k * phase, 1.1 * k * f0)
    ns = n_of(0.02)
    snap = band_noise(ns, 900.0, 5000.0) * np.exp(-np.arange(ns) / (0.003 * SR))
    y[:ns] += 0.08 * snap
    return v * y


def string_pluck(f0, v=1.0, dur=2.2, stiff=2.5e-4, where=0.18):
    n = n_of(dur)
    t = np.arange(n) / SR
    y = np.zeros(n)
    for k in range(1, 41):
        f = k * f0 * math.sqrt(1.0 + stiff * k * k)
        if f > 0.45 * SR:
            break
        t60 = 2.6 / (1.0 + 0.012 * k * k)
        y += math.sin(k * math.pi * where) / k * np.exp(-6.908 * t / t60) * shaped(2 * np.pi * f * t, f)
    thump = hit([(105.0, 0.6, 0.10), (205.0, 0.4, 0.08)], v, 0.002)
    return mix([(0.0, v * y), (0.0, thump)])


def balloon_rub(dur=2.0):
    """A hand dragged on a balloon. A soft low mode makes the drag catch and let go."""
    n = n_of(dur)
    modes = [(48.0, 0.6, 0.12), (260.0, 1.0, 0.03), (410.0, 0.8, 0.03),
             (640.0, 1.2, 0.006), (980.0, 0.8, 0.008), (1500.0, 0.3, 0.02)]
    shape = envelope(n, [(0.0, 0.0), (0.08, 1.0), (0.85, 1.0), (0.95, 0.0),
                         (1.1, 0.0), (1.2, 1.0), (1.8, 1.0), (1.9, 0.0), (dur, 0.0)])
    wander = band_noise(n, 2.0, 25.0)
    speed = shape * np.clip(0.03 + 0.012 * wander, 0.008, 0.06)
    press = shape * 10.0 * np.clip(1.0 + 0.25 * band_noise(n, 3.0, 40.0), 0.5, 1.3)
    bend = 1.0 + 0.5 * (press / 10.0 - shape) + 0.06 * wander * shape
    rings, force = rub(modes, speed, press, bend, v_fall=0.03, v_stick=0.003)
    skin = highpass(radiated(rings, force, 0.35, 200.0), 200.0)
    hollow = convolve(skin, impulse_response([(150.0, 1.0, 0.12), (240.0, 0.7, 0.10),
                                              (380.0, 0.5, 0.08)], 0.2))[:n]
    hollow *= np.sqrt(np.mean(skin ** 2) / (np.mean(hollow ** 2) + 1e-20))
    return skin + 0.35 * hollow


def sneaker_squeak():
    n = n_of(1.1)
    modes = [(2700.0, 1.0, 0.008), (5350.0, 0.4, 0.012), (900.0, 0.3, 0.08)]
    press = envelope(n, [(0.0, 0.0), (0.10, 0.0), (0.105, 30.0), (0.255, 30.0), (0.26, 0.0),
                         (0.55, 0.0), (0.555, 30.0), (0.805, 30.0), (0.81, 0.0), (1.1, 0.0)])
    speed = envelope(n, [(0.0, 0.02), (0.10, 0.02), (0.26, 0.035),
                         (0.55, 0.02), (0.81, 0.035), (1.1, 0.02)])
    bend = envelope(n, [(0.0, 1.0), (0.10, 1.0), (0.26, 1.15),
                        (0.55, 1.0), (0.81, 1.15), (1.1, 1.15)])
    return radiated(*rub(modes, speed, press, bend, v_fall=0.02, v_stick=0.002), 0.5, 500.0)


def soft_stretched_hollow():
    yield "10_cardboard_box", mix([(0.0, box_thump(0.5)), (0.6, box_thump(0.75)),
                                   (1.2, box_thump(1.0))], 0.2)
    yield "11_rubber_band", mix([(0.0, band_pluck(110.0, 0.5)), (0.8, band_pluck(110.0, 0.75)),
                                 (1.6, band_pluck(110.0, 1.0))], 0.1)
    yield "12_plucked_string", mix([(0.0, string_pluck(196.0, 0.8)), (0.9, string_pluck(246.9, 0.8)),
                                    (1.8, string_pluck(293.7, 1.0))])
    yield "13_balloon_rub", balloon_rub()
    yield "14_sneaker_squeak", sneaker_squeak()


# ── Straying from the starting point ─────────────────────────────────────────

def size_sweep():
    """One bottle flick, from a thimble to a water tank."""
    parts, t = [], 0.0
    for size in (0.33, 0.5, 0.7, 1.0, 1.4, 2.0, 3.0, 5.0, 8.0):
        parts.append((t, flick(0.8, size)))
        t += 0.45 + 0.12 * size
    return mix(parts)


def material_morph():
    """One bar, one hit. Only the ring time changes, from wood toward metal."""
    freqs = [440.0 * r for r in FREE_BAR]
    amps = [1.0, 0.8, 0.6, 0.45, 0.3, 0.2]
    parts, t = [], 0.0
    for step in range(7):
        x = step / 6.0
        t_low = 0.08 * (3.0 / 0.08) ** x
        law = ring_law(t_low, 2000.0 * (15000.0 / 2000.0) ** x)
        parts.append((t, hit(partials(freqs, amps, law), 0.8, 0.0004)))
        t += 0.45 + 0.5 * t_low
    return mix(parts)


def touch_sweep():
    """One bottle, four touches: one hit, many small hits, a scrape, a rub."""
    n = n_of(2.0)
    modes = [(1720.0, 1.0, zeta(1720.0, 0.37)), (1733.0, 0.6, zeta(1733.0, 0.37)),
             (2890.0, 0.3, zeta(2890.0, 0.33)), (4150.0, 0.1, zeta(4150.0, 0.28))]
    speed = envelope(n, [(0.0, 0.0), (0.1, 0.05), (1.5, 0.05), (1.6, 0.0), (2.0, 0.0)])
    press = envelope(n, [(0.0, 0.0), (0.05, 14.0), (1.5, 14.0), (1.55, 0.0), (2.0, 0.0)])
    sung = radiated(*rub(modes, speed, press, v_fall=0.05), 0.1, 500.0)
    beads = many_hits([vary(BOTTLE), vary(BOTTLE)], 1.2, 40.0, 5.0, 0.0002)
    scraped = scrape(BOTTLE, stroke(0.8))
    return mix([(0.0, flick(0.8)),
                (0.9, 0.8 * beads / np.abs(beads).max()),
                (2.4, 0.8 * scraped / np.abs(scraped).max()),
                (3.6, 0.6 * sung / np.abs(sung).max())])


def groove(bpm=110.0, bars=4):
    """The three themes as one pattern. The bottle grows over bars 3 and 4."""
    step = 60.0 / bpm / 4.0
    box = {0: 1.0, 6: 0.55, 8: 0.9, 11: 0.6}
    wood = {4: 0.9, 12: 1.0}
    rim = {7: 0.5, 9: 0.35, 15: 0.6}
    glass = {2: 0.6, 3: 0.3, 6: 0.6, 10: 0.6, 13: 0.3, 14: 0.6}
    bass = {0: 73.4, 3: 73.4, 6: 87.3, 10: 98.0, 13: 65.4}
    parts = []
    for bar in range(bars):
        for s in range(16):
            t = (bar * 16 + s) * step
            if s in box:
                parts.append((t, 1.0 * box_thump(box[s])))
            if s in wood:
                parts.append((t, 0.55 * clack(wood[s])))
            if s in rim:
                parts.append((t, 0.5 * rim_tick(rim[s])))
            if s in glass:
                size = 1.0 if bar < 2 else 1.0 + 1.5 * ((bar - 2) * 16 + s) / 32.0
                parts.append((t, 0.3 * flick(glass[s], size)))
            if s in bass:
                parts.append((t, 0.9 * band_pluck(bass[s], 0.8, 0.5)))
        if bar % 2 == 1:
            parts.append(((bar * 16 + 14) * step, 0.25 * coins(0.5, 60.0)))
    return mix(parts, 0.3)


def straying():
    yield "15_size_sweep_bottle", size_sweep()
    yield "16_material_morph_wood_to_metal", material_morph()
    yield "17_touch_sweep_on_bottle", touch_sweep()
    yield "18_groove", groove()


# ── Output ───────────────────────────────────────────────────────────────────

def write_wav(path, x):
    x = np.asarray(x, dtype=float)
    if not np.all(np.isfinite(x)):
        raise ValueError(f"{path} holds values that are not finite")
    peak = np.abs(x).max()
    if peak <= 0.0:
        raise ValueError(f"{path} is silent")
    x = 0.7 * x / peak
    fade = n_of(0.01)
    x[-fade:] *= np.linspace(1.0, 0.0, fade)
    with wave.open(path, "wb") as f:
        f.setnchannels(1)
        f.setsampwidth(2)
        f.setframerate(SR)
        f.writeframes((x * 32767.0).astype("<i2").tobytes())
    return x


def describe(x):
    spectrum = np.abs(np.fft.rfft(x * np.hanning(len(x))))
    freqs = np.fft.rfftfreq(len(x), 1.0 / SR)
    rms_db = 20.0 * math.log10(np.sqrt(np.mean(x * x)) + 1e-12)
    centroid = float((spectrum * freqs).sum() / spectrum.sum())
    return len(x) / SR, rms_db, float(freqs[spectrum.argmax()]), centroid


def main():
    global rng, shape
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    out_dir = sys.argv[1] if len(sys.argv) > 1 else os.path.join(root, "renders")
    os.makedirs(out_dir, exist_ok=True)
    print(f"{'file':47s} {'s':>5s} {'rms dB':>7s} {'peak Hz':>8s} {'centroid Hz':>11s}")
    for shape in SHAPES:

        # Every shape starts from the same seed, so only the wave differs.
        rng = np.random.default_rng(SEED)
        suffix = "" if shape == "sine" else "_" + shape
        for group in (wood_rock, metal_ceramic_glass, soft_stretched_hollow, straying):
            for name, sound in group():
                name += suffix
                x = write_wav(os.path.join(out_dir, name + ".wav"), sound)
                dur, rms_db, peak_hz, centroid = describe(x)
                print(f"{name:47s} {dur:5.2f} {rms_db:7.1f} {peak_hz:8.0f} {centroid:11.0f}")
    print(f"OUT {out_dir}")


if __name__ == "__main__":
    main()
