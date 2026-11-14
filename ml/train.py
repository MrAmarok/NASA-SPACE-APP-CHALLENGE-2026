"""Train local forecasting models and calibrate residual anomaly detection."""

import argparse
import hashlib
import importlib.metadata
import json
from pathlib import Path

import numpy as np
import onnx
import onnxruntime as ort
from sklearn.linear_model import Ridge
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from skl2onnx import to_onnx

WINDOW = 60
HORIZON = 10
# Keep these profiles aligned with simulation/src/telemetry.ts.
PROFILES = {
    "oxygen_pressure": (91.4, 1.2, 2, "kPa"),
    "cabin_temperature": (21.8, 0.8, 3, "C"),
    "battery_charge": (85.0, 5.0, 5, "%"),
}


def signal(seed, count, baseline, amplitude):
    rng = np.random.default_rng(seed)
    phase = rng.uniform(0, 2 * np.pi)
    frequency = rng.uniform(0.045, 0.055)
    scale = rng.uniform(0.85, 1.15)
    return np.round(
        baseline + amplitude * scale * np.sin(np.arange(count) * frequency + phase)
        + rng.uniform(-0.05, 0.05, count) * amplitude, 3
    ).astype(np.float32)


def windows(values):
    blocks = np.lib.stride_tricks.sliding_window_view(values, WINDOW + HORIZON)
    return blocks[:, :WINDOW].copy(), blocks[:, WINDOW:].copy()


def dataset(seeds, count, baseline, amplitude):
    pairs = [windows(signal(seed, count, baseline, amplitude)) for seed in seeds]
    return tuple(np.concatenate([pair[i] for pair in pairs]) for i in (0, 1))


def errors(predicted, actual):
    residual = predicted - actual
    return {
        "mae_by_horizon": np.mean(np.abs(residual), axis=0).tolist(),
        "rmse_by_horizon": np.sqrt(np.mean(residual ** 2, axis=0)).tolist(),
    }


def anomaly_report(model, threshold, baseline, amplitude, cadence, count):
    reports = {}
    # Each fault has its own held-out run. No fault labels enter model features.
    for index, kind in enumerate(("spike", "offset", "drift", "stuck", "noise")):
        values = signal(900 + index, count, baseline, amplitude)
        start = count // 2
        end = start + (1 if kind == "spike" else 120)
        if kind == "spike":
            values[start] += amplitude * 4
        elif kind == "offset":
            values[start:end] += amplitude * 2
        elif kind == "drift":
            values[start:end] += np.linspace(0, amplitude * 3, end - start)
        elif kind == "stuck":
            values[start:end] = values[start - 1]
        else:
            values[start:end] += np.random.default_rng(950).normal(0, amplitude, end - start)
        x, y = windows(values)
        residuals = np.abs(model.predict(x)[:, 0] - y[:, 0])
        positions = np.arange(WINDOW, WINDOW + len(x))
        alerts = residuals > threshold
        fault = (positions >= start) & (positions < end)
        detected = positions[alerts & fault]
        reports[kind] = {
            "event_detected": bool(len(detected)),
            "delay_seconds": int((detected[0] - start) * cadence) if len(detected) else None,
            "point_recall": float(np.mean(alerts[fault])),
            "alerts_outside_fault": int(np.sum(alerts & ~fault)),
        }
    return reports


def train(output, count):
    output.mkdir(parents=True, exist_ok=True)
    summary = {}
    for metric, (baseline, amplitude, cadence, unit) in PROFILES.items():
        # Disjoint runs prevent overlapping target windows across partitions.
        # Seeds represent successive acquisition runs, not random row splits.
        x_train, y_train = dataset(range(10, 16), count, baseline, amplitude)
        x_cal, y_cal = dataset(range(30, 33), count, baseline, amplitude)
        x_test, y_test = dataset(range(50, 53), count, baseline, amplitude)
        model = make_pipeline(StandardScaler(), Ridge(alpha=1.0))
        model.fit(x_train, y_train)
        calibration = np.abs(model.predict(x_cal) - y_cal)
        bounds = np.quantile(calibration, 0.99, axis=0)
        predictions = model.predict(x_test)
        persistence = np.repeat(x_test[:, -1:], HORIZON, axis=1)
        linear = x_test[:, -1:] + (x_test[:, -1:] - x_test[:, -2:-1]) * np.arange(1, HORIZON + 1)

        exported = to_onnx(model, x_train[:1], target_opset=18)
        onnx.checker.check_model(exported)
        folder = output / metric
        folder.mkdir(exist_ok=True)
        model_path = folder / "forecast.onnx"
        model_path.write_bytes(exported.SerializeToString())
        session = ort.InferenceSession(str(model_path), providers=["CPUExecutionProvider"])
        input_name = session.get_inputs()[0].name
        # Include a large out-of-distribution window in the conversion check.
        probes = np.concatenate((x_test, x_test[:2] + amplitude * 4))
        converted = session.run(None, {input_name: probes})[0]
        expected = model.predict(probes)
        tolerance = max(1e-4, amplitude * 1e-4)
        np.testing.assert_allclose(converted, expected, rtol=1e-5, atol=tolerance)
        nominal_alerts = np.abs(predictions[:, 0] - y_test[:, 0]) > bounds[0]
        report = {
            "forecast": errors(predictions, y_test),
            "persistence": errors(persistence, y_test),
            "linear_extrapolation": errors(linear, y_test),
            "nominal_false_alerts_per_hour": float(np.mean(nominal_alerts) * 3600 / cadence),
            "fault_scenarios": anomaly_report(model, bounds[0], baseline, amplitude, cadence, count),
            "onnx_max_absolute_error": float(np.max(np.abs(converted - expected))),
            "onnx_absolute_tolerance": tolerance,
            "test_windows": len(x_test),
        }
        if not np.mean(np.abs(predictions - y_test)) < np.mean(np.abs(persistence - y_test)):
            raise RuntimeError(f"{metric}: forecast did not beat persistence")
        metadata = {
            "schema_version": 1,
            "versions": {name: importlib.metadata.version(name) for name in (
                "numpy", "scikit-learn", "onnx", "onnxruntime", "skl2onnx"
            )},
            "metric": metric,
            "unit": unit,
            "cadence_seconds": cadence,
            "window": WINDOW,
            "horizon": HORIZON,
            "feature_order": "oldest_to_newest",
            "input_name": input_name,
            "input_shape": [None, WINDOW],
            "input_dtype": "float32",
            "output_name": session.get_outputs()[0].name,
            "output_shape": [None, HORIZON],
            "residual_thresholds": bounds.tolist(),
            "threshold_quantile": 0.99,
            "alert_rule": "absolute one-step residual exceeds first threshold",
            "sha256": hashlib.sha256(model_path.read_bytes()).hexdigest(),
            "dataset": {
                "kind": "synthetic_sinusoid_with_uniform_noise",
                "samples_per_run": count,
                "train_seeds": list(range(10, 16)),
                "calibration_seeds": list(range(30, 33)),
                "test_seeds": list(range(50, 53)),
                "fault_seeds": list(range(900, 905)),
            },
            "opsets": {op.domain or "ai.onnx": op.version for op in exported.opset_import},
            "limitations": [
                "Synthetic data only; no real telemetry validation.",
                "Residual alerts can miss persistent predictable faults.",
                "No approved operational limits or false-alert budget.",
            ],
        }
        (folder / "metadata.json").write_text(json.dumps(metadata, indent=2) + "\n")
        (folder / "evaluation.json").write_text(json.dumps(report, indent=2) + "\n")
        # A reusable runtime fixture for implementations in other languages.
        (folder / "fixture.json").write_text(json.dumps({
            "history": x_test[0].tolist(),
            "forecast": predictions[0].tolist(),
            "absolute_tolerance": tolerance,
        }, indent=2) + "\n")
        summary[metric] = {"model": str(model_path), "conversion_verified": True}
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=Path(__file__).parent / "artifacts")
    parser.add_argument("--samples", type=int, default=2400)
    args = parser.parse_args()
    if args.samples < 600:
        parser.error("--samples must be at least 600 for held-out fault scenarios")
    train(args.output, args.samples)
