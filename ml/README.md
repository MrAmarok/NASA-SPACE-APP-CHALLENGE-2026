This directory contains a first local ONNX model for each simulated telemetry metric. Each model consumes the last 60 consecutive measurements and predicts the next 10 values. A calibrated absolute one-step prediction error supplies a basic anomaly flag. Models use CPU inference with no remote API.

On NixOS, run from this directory:

```bash
nix-shell --run 'uv run --locked python train.py'
nix-shell --run 'uv run --locked python -m unittest -v'
nix-shell --run 'uv run --locked python predict.py --model artifacts/oxygen_pressure --input artifacts/oxygen_pressure/fixture.json'
```

On a Linux environment with the required native libraries available, the same `uv run --locked` commands work without `nix-shell`. The Nix shell exposes the C++ and zlib libraries used by binary Python packages. Dependency versions are recorded in `uv.lock` and artifact metadata. `shell.nix` uses the host's nixpkgs channel, which is not pinned.

To score a measurement for anomalies, supply a JSON file with a `history` array of 60 values and an optional numeric `observed` field. `observed` must be the next measurement after that history, in the model's unit. The CLI returns forecasts, horizon offsets, artifact identity and an anomaly flag. The measurement being scored must never appear in its own history. The caller must validate timestamps, cadence, device identity and units; this numeric CLI cannot detect gaps or mixed streams.

The committed `artifacts/` directory contains `forecast.onnx`, `metadata.json`, `evaluation.json` and a Python/ONNX parity fixture for oxygen pressure, cabin temperature and battery charge. Metadata includes per-horizon residual thresholds, tensor names, cadence, checksum and training versions. A fixture is a smoke-test input, not a real observation stream.

Training uses StandardScaler and multi-output Ridge with a fixed regularization parameter. It generates six nominal training runs, three calibration runs and three held-out test runs with disjoint seeds. Each run contains 2,400 samples by default. Windows preserve time order and never cross run boundaries. This evaluates transfer between independent synthetic runs; it is not yet a backtest on a chronological real-world telemetry archive. Phases, frequencies and amplitudes vary across runs, while nominal noise follows the existing simulator's uniform-noise pattern. Generation is deterministic for each seed.

The 99th percentile of absolute calibration errors defines a separate threshold for each forecast horizon. The CLI uses only the first threshold to flag the next observation. It emits individual flags without persistence filtering. These flags are not probabilities, approved operational alarms or safety limits. A 99th-percentile threshold can still produce frequent flags on a rapidly sampled stream.

Evaluation records forecasting errors by horizon, persistence and linear-extrapolation baselines, nominal false flags per hour, and results for one held-out event each of spikes, offsets, drift, stuck values and increased noise. The fault report includes delay, point recall and flags outside the injected fault, including recovery effects. One event per fault type is only a smoke test. There is no event-level precision estimate or accepted alert budget yet. No missing-message, duplicate, restart or out-of-order transport test is implemented in this numeric model package.

Training fails if the aggregate held-out forecasting error does not improve on persistence, ONNX validation fails, or exported outputs differ from Python beyond the stated tolerance. Conversion probes include nominal and shifted windows. Unit tests verify window/target separation, all three exported fixtures, next-observation anomaly scoring and malformed histories.

These models only learn synthetic oscillations. Battery charge currently follows the simulator's oscillation rather than a physical discharge curve. Real mission history, broader labelled fault scenarios and threshold tuning are needed before operational use. Persistent faults can become predictable and stop producing residual alerts; flatline and missing-data checks remain separate work.

Backend integration is not included. The next integration step is an independent inference consumer with per-device histories, timestamp checks, deduplication, warm-up states and persisted prediction origins. Python ONNX Runtime loading is exercised here on NixOS; Bun's native ONNX binding has not been tested.
