"""Deterministic telemetry regimes, partitions and labelled fault episodes."""

import numpy as np

WINDOW = 60
HORIZON = 10
PROFILES = {
    "oxygen_pressure": (91.4, 1.2, 2, "kPa"),
    "cabin_temperature": (21.8, 0.8, 3, "C"),
    "battery_charge": (85.0, 5.0, 5, "%"),
}
SPLITS = {"train": (0, .50), "validation": (.50, .65),
          "calibration": (.65, .80), "test": (.80, 1)}
FAULTS = ("spike", "offset", "drift", "stuck", "noise", "oscillation")


def signal(seed, count, baseline, amplitude, stress=False):
    rng = np.random.default_rng(seed)
    t = np.arange(count)
    phase = rng.uniform(0, 2 * np.pi)
    frequency = rng.uniform(.025, .075) if stress else rng.uniform(.035, .065)
    scale = rng.uniform(.7, 1.4) if stress else rng.uniform(.85, 1.15)
    wave = scale * np.sin(t * frequency + phase)
    wave += .2 * np.sin(t * frequency * 2.13 + phase)
    wave *= 1 + .15 * np.sin(t / 350)
    if seed % 3 == 0:
        # A slow changing operating level, not a physical battery simulator.
        wave += .8 * np.tanh((t - count / 2) / 400)
    if seed % 3 == 1:
        wave += .4 * np.sin(t / 170 + phase)
    noise = rng.uniform(-.05, .05, count)
    if stress:
        noise += rng.normal(0, .015, count)
    return np.round(baseline + amplitude * (wave + noise), 3).astype(np.float32)


def windows(values):
    blocks = np.lib.stride_tricks.sliding_window_view(values, WINDOW + HORIZON)
    return blocks[:, :WINDOW].copy(), blocks[:, WINDOW:].copy()


def partition(seed, count, baseline, amplitude, split):
    values = signal(seed, count, baseline, amplitude)
    lo, hi = SPLITS[split]
    return windows(values[int(count * lo):int(count * hi)])


def dataset(count, baseline, amplitude, split):
    pairs = [partition(seed, count, baseline, amplitude, split) for seed in range(10, 22)]
    return tuple(np.concatenate([p[i] for p in pairs]) for i in (0, 1))


def fault_run(seed, kind, count, baseline, amplitude):
    values = signal(seed, count, baseline, amplitude)
    start = count // 2
    rng = np.random.default_rng(seed + 10000)
    length = 1 if kind == "spike" else int(rng.integers(90, 181))
    end = start + length
    severity = float(rng.uniform(1.5, 3.5)) * amplitude
    if kind == "spike":
        values[start] += severity * rng.choice([-1, 1])
    elif kind == "offset":
        values[start:end] += severity * rng.choice([-1, 1])
    elif kind == "drift":
        values[start:end] += np.linspace(0, severity, length)
    elif kind == "stuck":
        values[start:end] = values[start - 1]
    elif kind == "noise":
        values[start:end] += rng.normal(0, severity / 2, length)
    elif kind == "oscillation":
        values[start:end] += severity * np.sin(np.arange(length) * .9)
    else:
        raise ValueError(f"Unknown fault: {kind}")
    return values, (start, end)
