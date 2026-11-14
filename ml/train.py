"""Select, calibrate, evaluate and export local telemetry models."""
import argparse
import hashlib
import importlib.metadata
import json
from pathlib import Path
import shutil
import tempfile

import numpy as np
import onnx
import onnxruntime as ort
import torch
from sklearn.ensemble import IsolationForest
from sklearn.linear_model import Ridge
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from skl2onnx import to_onnx

from data import FAULTS, HORIZON, PROFILES, SPLITS, WINDOW, dataset, fault_run, signal, windows
from detection import FEATURES, alert_sequence, episodes, event_counts, features, raw_scores
from neural import fit_neural, predict_neural


def write_json(path, value):
    path.write_text(json.dumps(value, indent=2, allow_nan=False) + "\n")


def errors(predicted, actual):
    residual = predicted - actual
    return {"mae": float(np.mean(np.abs(residual))),
            "mae_by_horizon": np.mean(np.abs(residual), axis=0).tolist(),
            "rmse_by_horizon": np.sqrt(np.mean(residual ** 2, axis=0)).tolist()}


def conformal_bounds(residuals, coverage):
    rank = min(len(residuals), int(np.ceil((len(residuals) + 1) * coverage)))
    return np.sort(residuals, axis=0)[rank - 1]


def session(path):
    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    return ort.InferenceSession(str(path), sess_options=options, providers=["CPUExecutionProvider"])


def export_sklearn(model, example, path, options=None):
    graph = to_onnx(model, example[:1], target_opset={"": 18, "ai.onnx.ml": 3}, options=options)
    # sklearn-onnx leaves the optional IsolationForest score output unshaped.
    for value in graph.graph.output:
        if not value.type.tensor_type.HasField("shape"):
            value.type.tensor_type.shape.dim.add().dim_param = "batch"
            value.type.tensor_type.shape.dim.add().dim_value = 1
    onnx.checker.check_model(graph)
    path.write_bytes(graph.SerializeToString())


def fault_evaluation(predict, detector, config, baseline, amplitude, cadence):
    result = {}
    for kind in FAULTS:
        runs = []
        for seed in range(900, 908):
            values, fault = fault_run(seed, kind, 1000, baseline, amplitude)
            x, y = windows(values)
            predictions = predict(x)
            f = features(x, y[:, 0], predictions[:, 0], baseline, amplitude)
            scores, flat = raw_scores(x, y[:, 0], predictions[:, 0], -detector.score_samples(f), config)
            flags = alert_sequence(scores, flat, config)
            positions = np.arange(WINDOW, WINDOW + len(x))
            run = event_counts(flags, positions, fault)
            run.update(seed=seed, fault_start=fault[0], fault_end=fault[1])
            runs.append(run)
        alarms = sum(r["alarm_episodes"] for r in runs)
        delays = [r["delay_samples"] * cadence for r in runs if r["detected"]]
        result[kind] = {
            "events": len(runs), "event_recall": sum(r["detected"] for r in runs) / len(runs),
            "alarm_episode_precision": sum(r["matched_alarm_episodes"] for r in runs) / alarms if alarms else None,
            "mean_delay_seconds_when_detected": float(np.mean(delays)) if delays else None,
            "mean_point_recall": float(np.mean([r["point_recall"] for r in runs])), "runs": runs,
        }
    return result


def _train(output, count, device_name, epochs):
    if device_name == "cuda" and not torch.cuda.is_available():
        raise RuntimeError("CUDA was requested but is unavailable")
    device = torch.device("cuda" if device_name == "auto" and torch.cuda.is_available() else
                          "cpu" if device_name == "auto" else device_name)
    torch.set_num_threads(2)
    # Keep CUDA training/evaluation comparable to the float32 CPU ONNX graph.
    torch.backends.cuda.matmul.allow_tf32 = False
    torch.backends.cudnn.allow_tf32 = False
    if device.type == "cuda":
        print(f"CUDA ready: {torch.cuda.get_device_name()} kernel test={torch.ones(8, device=device).sum().item()}", flush=True)
    output.mkdir(parents=True, exist_ok=True)
    for metric, (baseline, amplitude, cadence, unit) in PROFILES.items():
        print(f"Training {metric} on {device}", flush=True)
        partitions = {name: dataset(count, baseline, amplitude, name) for name in SPLITS}
        x, y = partitions["train"]
        xv, yv = partitions["validation"]
        xc, yc = partitions["calibration"]
        xt, yt = partitions["test"]
        candidates, ridge_models = [], []
        for alpha in (.01, .1, 1., 10.):
            ridge = make_pipeline(StandardScaler(), Ridge(alpha=alpha)).fit(x, y)
            candidates.append({"name": f"ridge_{alpha}", "validation_mae": errors(ridge.predict(xv), yv)["mae"]})
            ridge_models.append(ridge)
        network, training = fit_neural(x, y, xv, yv, amplitude, device, epochs)
        candidates.append({"name": "temporal_cnn", "validation_mae": errors(predict_neural(network, xv), yv)["mae"]})
        selected = min(range(len(candidates)), key=lambda i: candidates[i]["validation_mae"])
        predict = (lambda a: predict_neural(network, a)) if selected == 4 else ridge_models[selected].predict
        folder = output / metric
        folder.mkdir(exist_ok=True)
        # Keep the GPU challenger even when a simpler model wins validation.
        network.cpu()
        torch.onnx.export(network, torch.from_numpy(x[:1]), str(folder / "neural.onnx"),
                          input_names=["history"], output_names=["forecast"], opset_version=18,
                          dynamic_axes={"history": {0: "batch"}, "forecast": {0: "batch"}}, dynamo=False)
        network.to(device)
        if selected == 4:
            shutil.copyfile(folder / "neural.onnx", folder / "forecast.onnx")
        else:
            export_sklearn(ridge_models[selected], x, folder / "forecast.onnx")
        onnx.checker.check_model(onnx.load(folder / "neural.onnx"))
        pc, pt = predict(xc), predict(xt)
        residuals = np.abs(pc - yc)
        bounds = conformal_bounds(residuals, .90)
        f = features(x, y[:, 0], predict(x)[:, 0], baseline, amplitude)
        detector = IsolationForest(n_estimators=100, max_samples=256, random_state=42, n_jobs=2).fit(f)
        fc = features(xc, yc[:, 0], pc[:, 0], baseline, amplitude)
        isolation = -detector.score_samples(fc)
        config = {"residual_scale": max(float(np.quantile(residuals[:, 0], .99)), 1e-6),
                  "isolation_scale": float(np.quantile(isolation, .99)),
                  "flatline_tolerance": .0001, "persistence": 3, "immediate_multiplier": 2.5}
        scores, _ = raw_scores(xc, yc[:, 0], pc[:, 0], isolation, config)
        config["threshold"] = float(np.quantile(scores, .995))
        export_sklearn(detector, fc, folder / "anomaly.onnx", {id(detector): {"score_samples": True}})
        forecast_session = session(folder / "forecast.onnx")
        neural_session = session(folder / "neural.onnx")
        detector_session = session(folder / "anomaly.onnx")
        tolerance = max(1e-4, amplitude * 1e-4)
        probes = np.concatenate((xt[:512], xt[:32] + amplitude * 3,
                                 np.full((2, WINDOW), baseline, dtype=np.float32)))
        conversion = {}
        for name, sess, reference in (("selected", forecast_session, predict(probes)),
                                      ("neural", neural_session, predict_neural(network, probes))):
            actual = sess.run(None, {sess.get_inputs()[0].name: probes})[0]
            np.testing.assert_allclose(actual, reference, rtol=1e-5, atol=tolerance)
            conversion[name] = float(np.max(np.abs(actual - reference)))
        af = features(probes, probes[:, -1] + amplitude, predict(probes)[:, 0], baseline, amplitude)
        detector_probes = np.concatenate((fc[:512], af))
        converted = detector_session.run(None, {detector_session.get_inputs()[0].name: detector_probes})[2].ravel()
        np.testing.assert_allclose(converted, detector.score_samples(detector_probes), atol=2e-5, rtol=1e-5)
        conversion["isolation_forest"] = float(np.max(np.abs(converted - detector.score_samples(detector_probes))))
        ft = features(xt, yt[:, 0], pt[:, 0], baseline, amplitude)
        scores, flat = raw_scores(xt, yt[:, 0], pt[:, 0], -detector.score_samples(ft), config)
        flags = np.concatenate([alert_sequence(a, b, config) for a, b in zip(np.split(scores, 12), np.split(flat, 12))])
        alarm_count = sum(len(episodes(f)) for f in np.split(flags, 12))
        stress = [windows(signal(s, 1200, baseline, amplitude, stress=True)) for s in range(200, 206)]
        xs, ys = (np.concatenate([p[i] for p in stress]) for i in (0, 1))
        persistence = np.repeat(xt[:, -1:], HORIZON, axis=1)
        linear = xt[:, -1:] + (xt[:, -1:] - xt[:, -2:-1]) * np.arange(1, HORIZON + 1)
        best_ridge = min(range(4), key=lambda i: candidates[i]["validation_mae"])
        report = {
            "selection": {"criterion": "validation MAE only", "candidates": candidates, "winner": candidates[selected]["name"]},
            "training": training, "forecast": errors(pt, yt), "persistence": errors(persistence, yt),
            "linear_extrapolation": errors(linear, yt),
            "held_out_candidates": {"neural": errors(predict_neural(network, xt), yt), "ridge": errors(ridge_models[best_ridge].predict(xt), yt)},
            "stress": {"forecast": errors(predict(xs), ys), "persistence": errors(np.repeat(xs[:, -1:], HORIZON, axis=1), ys)},
            "interval_coverage_by_horizon": np.mean(np.abs(pt - yt) <= bounds, axis=0).tolist(),
            "nominal_false_alert_episodes_per_hour": alarm_count / (len(xt) * cadence / 3600),
            "nominal_flagged_fraction": float(np.mean(flags)),
            "fault_scenarios": fault_evaluation(predict, detector, config, baseline, amplitude, cadence),
            "onnx_max_absolute_errors": conversion, "onnx_absolute_tolerance": tolerance, "test_windows": len(xt),
        }
        if report["forecast"]["mae"] >= report["persistence"]["mae"]:
            raise RuntimeError(f"{metric}: selected model failed held-out persistence gate")
        metadata = {
            "schema_version": 2, "metric": metric, "unit": unit, "baseline": baseline, "amplitude": amplitude,
            "cadence_seconds": cadence, "window": WINDOW, "horizon": HORIZON,
            "feature_order": "oldest_to_newest", "input_dtype": "float32",
            "input_name": forecast_session.get_inputs()[0].name, "input_shape": [None, WINDOW],
            "output_name": forecast_session.get_outputs()[0].name, "output_shape": [None, HORIZON],
            "sha256": hashlib.sha256((folder / "forecast.onnx").read_bytes()).hexdigest(),
            "model_family": candidates[selected]["name"],
            "interval": {"nominal_coverage": .90, "absolute_bounds": bounds.tolist(),
                         "method": "split calibration absolute errors with finite-sample rank; dependent windows"},
            "anomaly": {**config, "feature_order": FEATURES, "input_name": detector_session.get_inputs()[0].name,
                        "score_output_name": detector_session.get_outputs()[2].name,
                        "sha256": hashlib.sha256((folder / "anomaly.onnx").read_bytes()).hexdigest()},
            "dataset": {"kind": "modulated_harmonic_and_changing_level_synthetic_runs", "seeds": list(range(10, 22)),
                        "samples_per_run": count, "chronological_fractions": SPLITS,
                        "stress_seeds": list(range(200, 206)), "fault_seeds": list(range(900, 908)), "faults": list(FAULTS)},
            "versions": {n: importlib.metadata.version(n) for n in ("numpy", "scikit-learn", "onnx", "onnxruntime", "skl2onnx", "torch")},
            "limitations": ["Synthetic data only", "No guaranteed coverage under temporal dependence or drift",
                            "No operational alert budget approved", "Independent metrics; no cross-sensor diagnosis"],
        }
        write_json(folder / "metadata.json", metadata)
        write_json(folder / "evaluation.json", report)
        write_json(folder / "fixture.json", {"history": xt[0].tolist(), "forecast": pt[0].tolist(), "absolute_tolerance": tolerance})
        print(f"Completed {metric}: selected {metadata['model_family']}", flush=True)


def train(output, count, device_name, epochs):
    # A failed export/evaluation must not invalidate previously usable models.
    output = Path(output)
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix=".training-", dir=output.parent) as directory:
        staged = Path(directory)
        _train(staged, count, device_name, epochs)
        shutil.copytree(staged, output, dirs_exist_ok=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=Path(__file__).parent / "artifacts")
    parser.add_argument("--samples", type=int, default=4800)
    parser.add_argument("--epochs", type=int, default=80)
    parser.add_argument("--device", choices=("auto", "cuda", "cpu"), default="auto")
    args = parser.parse_args()
    if args.samples < 1200 or args.epochs < 1:
        parser.error("Use at least 1200 samples and one epoch")
    train(args.output, args.samples, args.device, args.epochs)
