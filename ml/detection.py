"""Shared causal anomaly features, calibration and event accounting."""

import numpy as np

FEATURES = ["level", "last_delta", "short_std", "short_range", "slope",
            "mean_absolute_delta", "long_std", "residual"]


def features(history, observed, predicted, baseline, amplitude):
    current = np.column_stack((history[:, 1:], observed))
    short = current[:, -10:]
    differences = np.diff(short, axis=1)
    return np.column_stack((
        (observed - baseline) / amplitude,
        (observed - history[:, -1]) / amplitude,
        np.std(short, axis=1) / amplitude,
        np.ptp(short, axis=1) / amplitude,
        (short[:, -1] - short[:, 0]) / (9 * amplitude),
        np.mean(np.abs(differences), axis=1) / amplitude,
        np.std(current, axis=1) / amplitude,
        np.abs(observed - predicted) / amplitude,
    )).astype(np.float32)


def raw_scores(history, observed, predicted, isolation_scores, config):
    residual = np.abs(observed - predicted) / config["residual_scale"]
    isolation = isolation_scores / config["isolation_scale"]
    hybrid = np.maximum(residual, isolation)
    current = np.column_stack((history[:, 1:], observed))
    flat = np.ptp(current[:, -10:], axis=1) <= config["flatline_tolerance"]
    return hybrid, flat


def alert_sequence(scores, flat, config):
    flags = np.zeros(len(scores), dtype=bool)
    streak = 0
    for i, score in enumerate(scores):
        streak = streak + 1 if score > config["threshold"] else 0
        flags[i] = bool(flat[i] or score > config["threshold"] * config["immediate_multiplier"]
                        or streak >= config["persistence"])
    return flags


def episodes(flags):
    padded = np.pad(np.asarray(flags, dtype=np.int8), (1, 1))
    return list(zip(np.flatnonzero(np.diff(padded) == 1),
                    np.flatnonzero(np.diff(padded) == -1)))


def event_counts(flags, positions, fault):
    start, end = fault
    detected = positions[flags & (positions >= start) & (positions < end)]
    alarms = episodes(flags)
    matched = sum(positions[a] < end and positions[b - 1] >= start for a, b in alarms)
    return {"detected": bool(len(detected)), "delay_samples": int(detected[0] - start) if len(detected) else None,
            "alarm_episodes": len(alarms), "matched_alarm_episodes": int(matched),
            "point_recall": float(np.mean(flags[(positions >= start) & (positions < end)]))}
