"""Forecast from a local ONNX artifact and optionally score the next observation."""

import argparse
import hashlib
import json
from pathlib import Path

import numpy as np
import onnxruntime as ort


class Forecaster:
    def __init__(self, folder):
        folder = Path(folder)
        self.metadata = json.loads((folder / "metadata.json").read_text())
        model = (folder / "forecast.onnx").read_bytes()
        if hashlib.sha256(model).hexdigest() != self.metadata["sha256"]:
            raise ValueError("Model checksum does not match metadata")
        self.session = ort.InferenceSession(model, providers=["CPUExecutionProvider"])

    def predict(self, history, observed=None):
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
        if observed is not None:
            error = abs(float(observed) - float(forecast[0]))
            threshold = self.metadata["residual_thresholds"][0]
            result["anomaly"] = {
                "observed": observed,
                "absolute_error": error,
                "threshold": threshold,
                "flagged": error > threshold,
            }
        return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model", required=True, type=Path)
    parser.add_argument("--input", required=True, type=Path,
                        help='JSON with "history" and optional "observed" keys')
    args = parser.parse_args()
    data = json.loads(args.input.read_text())
    print(json.dumps(Forecaster(args.model).predict(data["history"], data.get("observed")), indent=2))
