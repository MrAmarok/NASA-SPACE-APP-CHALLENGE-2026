"""Forecast from a local ONNX artifact and optionally score the next observation."""

import argparse
from collections import deque
import hashlib
import json
from pathlib import Path

import numpy as np
import onnxruntime as ort

from detection import features, raw_scores


class Forecaster:
    def __init__(self, folder):
        folder = Path(folder)
        self.metadata = json.loads((folder / "metadata.json").read_text())
        model = (folder / "forecast.onnx").read_bytes()
        if hashlib.sha256(model).hexdigest() != self.metadata["sha256"]:
            raise ValueError("Model checksum does not match metadata")
        self.session = ort.InferenceSession(model, providers=["CPUExecutionProvider"])
        self.detector = None
        if self.metadata.get("schema_version") == 2:
            artifact = (folder / "anomaly.onnx").read_bytes()
            if hashlib.sha256(artifact).hexdigest() != self.metadata["anomaly"]["sha256"]:
                raise ValueError("Anomaly model checksum does not match metadata")
            self.detector = ort.InferenceSession(artifact, providers=["CPUExecutionProvider"])

    def predict(self, history, observed=None, previous_exceedances=0):
        values = np.asarray(history, dtype=np.float32)
        if values.shape != (self.metadata["window"],) or not np.all(np.isfinite(values)):
            raise ValueError("History must contain exactly 60 finite consecutive measurements")
        if observed is not None and not np.isfinite(observed):
            raise ValueError("Observed value must be finite")
        forecast = self.session.run(
            [self.metadata["output_name"]],
            {self.metadata["input_name"]: values[None, :]},
        )[0][0]
        if not np.all(np.isfinite(forecast)):
            raise ValueError("Model produced a non-finite forecast")
        result = {
            "metric": self.metadata["metric"],
            "unit": self.metadata["unit"],
            "forecast": forecast.tolist(),
            "horizon_seconds": [self.metadata["cadence_seconds"] * i
                                for i in range(1, len(forecast) + 1)],
            "model_sha256": self.metadata["sha256"],
        }
        if "interval" in self.metadata:
            bounds = np.asarray(self.metadata["interval"]["absolute_bounds"])
            result["interval"] = {
                "nominal_coverage": self.metadata["interval"]["nominal_coverage"],
                "lower": (forecast - bounds).tolist(), "upper": (forecast + bounds).tolist(),
            }
        if observed is not None:
            error = abs(float(observed) - float(forecast[0]))
            if self.detector is None:
                threshold = self.metadata["residual_thresholds"][0]
                result["anomaly"] = {"observed": observed, "absolute_error": error,
                                     "threshold": threshold, "flagged": error > threshold}
            else:
                config = self.metadata["anomaly"]
                f = features(values[None, :], np.array([observed]), forecast[:1],
                             self.metadata["baseline"], self.metadata["amplitude"])
                isolation = -self.detector.run([config["score_output_name"]], {config["input_name"]: f})[0].ravel()
                scores, flat = raw_scores(values[None, :], np.array([observed]), forecast[:1], isolation, config)
                score = float(scores[0])
                streak = previous_exceedances + 1 if score > config["threshold"] else 0
                reasons = []
                if flat[0]:
                    reasons.append("flatline")
                if score > config["threshold"] * config["immediate_multiplier"]:
                    reasons.append("large_deviation")
                if streak >= config["persistence"]:
                    reasons.append("persistent_deviation")
                result["anomaly"] = {"observed": observed, "absolute_error": error,
                                     "score": score, "threshold": config["threshold"],
                                     "consecutive_exceedances": streak, "reasons": reasons,
                                     "flagged": bool(reasons)}
        return result


class StreamMonitor:
    """One instance per mission/device/metric/unit; timestamps are epoch seconds."""

    def __init__(self, forecaster):
        self.forecaster = forecaster
        self.history = deque(maxlen=forecaster.metadata["window"])
        self.last_timestamp = None
        self.streak = 0

    def update(self, value, timestamp):
        if not np.isfinite(value) or not np.isfinite(timestamp):
            raise ValueError("Value and timestamp must be finite")
        cadence = self.forecaster.metadata["cadence_seconds"]
        if self.last_timestamp is not None:
            delta = timestamp - self.last_timestamp
            if delta <= 0:
                return {"status": "ignored_stale_or_duplicate"}
            if abs(delta - cadence) > cadence * .25:
                self.history.clear()
                self.streak = 0
        anomaly = None
        if len(self.history) == self.history.maxlen:
            scored = self.forecaster.predict(list(self.history), value, self.streak)
            anomaly = scored["anomaly"]
            self.streak = anomaly.get("consecutive_exceedances", 0)
        self.history.append(value)
        self.last_timestamp = timestamp
        if len(self.history) < self.history.maxlen:
            return {"status": "warming_up", "samples": len(self.history)}
        result = self.forecaster.predict(list(self.history))
        result.update(status="ready", origin_timestamp=timestamp)
        if anomaly is not None:
            result["anomaly"] = anomaly
            result["anomaly"]["timestamp"] = timestamp
        return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model", required=True, type=Path)
    parser.add_argument("--input", required=True, type=Path,
                        help='JSON with "history" and optional "observed" keys')
    args = parser.parse_args()
    data = json.loads(args.input.read_text())
    print(json.dumps(Forecaster(args.model).predict(data["history"], data.get("observed")), indent=2))
