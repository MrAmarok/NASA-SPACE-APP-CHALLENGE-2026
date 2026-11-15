Local telemetry forecasting and anomaly detection for oxygen pressure, cabin temperature and battery charge. Models consume 60 consecutive measurements and predict the next 10 values. Training can use NVIDIA CUDA; exported ONNX artifacts run locally on CPU without a remote API.

The site's personal sleep forecasts use `backend/src/services/sleep-forecast.ts`.
Run `bun run ml:train-sleep` in `backend` to train and evaluate the six five-month
seed histories and regenerate `artifacts/sleep_duration/evaluation.json`.
The live endpoint uses the same fitting code on the user's database history.
These daily minute forecasts have a separate cadence and target from the
environmental ONNX demonstrations below.

On NixOS, run from this directory:

```bash
nix-shell --run 'uv run --locked python train.py --device cuda'
nix-shell --run 'uv run --locked python -m unittest -v'
nix-shell --run 'uv run --locked python predict.py --model artifacts/oxygen_pressure --input artifacts/oxygen_pressure/fixture.json'
nix-shell --run 'uv run --locked python report.py'
```

`--device auto` uses CUDA when available and otherwise CPU. `--device cuda` fails if CUDA is unavailable. `--epochs` defaults to 80 with validation-based early stopping after 12 epochs without improvement. `--samples` defaults to 4,800 observations per run. The explicit PyTorch package index supplies CUDA 12.8 wheels; the host must have a compatible NVIDIA driver. The Nix shell exposes the host driver, C++ runtime and zlib. It uses the local nixpkgs channel, which is not pinned. On another compatible Linux environment, run the same `uv run --locked` commands without `nix-shell`.

The forecasting candidates are four StandardScaler/Ridge pipelines with different regularization strengths and a PyTorch temporal convolutional network. The network combines three dilated convolution layers with a linear autoregressive skip. It centers every history on its last value and scales by metric amplitude internally, allowing the nonlinear model to learn changes rather than absolute operating levels. It predicts all horizons directly. Normalizing on the last known observation is causal; future targets never enter preprocessing.

The neural network trains on GPU when requested, while Ridge and Isolation Forest train on CPU. The selected forecasting model is the candidate with the lowest validation MAE, regardless of family. Neural checkpoints also use validation MAE for early stopping. `forecast.onnx` contains the winner; `neural.onnx` retains the neural challenger even if Ridge wins. GPU execution uses full float32 arithmetic with TF32 disabled for CPU export parity. Seeds reproduce datasets and initialization, but GPU training is not promised to be bitwise deterministic.

Data generation now includes changing operating levels, multiple frequencies, harmonics, amplitude modulation and noise. Each of 12 runs is split chronologically into training, validation, calibration and test segments with fractions 50/15/15/20 percent. Windows are constructed inside each segment, so no training target crosses into another partition. Scaling is fitted on training only. Calibration is reserved for thresholds and intervals. A separate stress test uses unseen seeds, broader frequencies/amplitudes and additional noise. These are synthetic signal variations, not validated physical spacecraft models.

The anomaly model is an Isolation Forest trained on eight causal features: current level, last change, short-window standard deviation/range/slope, average absolute change, long-window standard deviation and one-step forecast error. `anomaly.onnx` exports the detector with its raw sample score. Metadata fixes feature order and model checksums.

The hybrid score is the maximum of normalized absolute forecast error and normalized Isolation Forest abnormality. Each normalization uses a nominal calibration 99th percentile; the combined threshold uses its 99.5th percentile. Three consecutive exceedances confirm a sustained deviation. A score above 2.5 times the combined threshold triggers immediately. Ten nearly identical consecutive values trigger a separate flatline alarm. Thresholds are frozen before held-out tests. These policy choices are defaults, not an approved operational alert budget.

Predictions include symmetric per-horizon error bounds calibrated for nominal 90 percent coverage, using a finite-sample rank. Temporal dependence and changing signal regimes invalidate the usual exchangeability guarantee; the evaluation reports actual held-out coverage rather than claiming guaranteed confidence. These are bounds for individual future measurements, not simultaneous coverage of an entire forecast trajectory.

`predict.py` accepts a JSON file with a `history` array of 60 finite values and optional numeric `observed`. The observation must be the next measurement after the history in the same unit. It returns forecasts, horizon offsets, error bounds, artifact identity and anomaly scores/reasons. A standalone call has no persistence history: it can immediately flag large deviations and flatlines, but moderate persistent deviations require `StreamMonitor`.

Example of stateful use:

```python
from predict import Forecaster, StreamMonitor

# Create a separate monitor for every mission/device/metric/unit combination.
monitor = StreamMonitor(Forecaster("artifacts/oxygen_pressure"))
result = monitor.update(value=91.4, timestamp=1730000000.0)
```

Timestamps are event times expressed as epoch seconds. The monitor warms up for 60 valid measurements, rejects stale or duplicate timestamps, and resets history and persistence after cadence deviations greater than 25 percent. It scores the arriving measurement against the preceding history before appending it. Returned forecasts then start from the newly appended observation. The caller routes device identities and units; the monitor does not mix or validate these identifiers, buffer out-of-order data, persist state or detect a device restart with otherwise regular timestamps.

Each metric artifact directory contains the selected forecast, neural challenger, anomaly detector, metadata, evaluation and a parity fixture. Training stages artifacts in a temporary directory and only copies them into the destination after all models pass validation. Evaluation includes forecasting MAE/RMSE by horizon, persistence and linear baselines, both model families, nominal false alarm episodes per hour, interval coverage and stress results. Fault evaluation uses eight seeds per fault type across spikes, offsets, drift, stuck readings, noise and unexpected oscillations. It reports event recall, delay conditional on detection, point recall and alarm-episode precision. False episodes outside fault boundaries, including recovery effects, count against precision. The seed-level records make misses visible; eight events per type still give limited statistical evidence.

Tests cover partition boundaries, target alignment, deterministic fault labels, all exported forecast fixtures, flatline and large-error scoring, invalid histories, checksum rejection, alarm persistence/event matching, interval rank and stream warm-up/gaps/duplicates. Training additionally checks Python-to-ONNX parity for the selected model, neural challenger and Isolation Forest, including shifted and flatline inputs, and rejects a selected forecast that does not beat persistence on held-out MAE.

The package remains independent of backend ingestion. There is no live NATS consumer, cross-sensor diagnosis, real mission dataset or domain-approved alarm policy yet. Missing readings reset the monitor; they are not imputed as zero. Battery signals remain synthetic oscillations with level changes rather than physical discharge/recharge simulations. Before operational integration, validate real device data and fault labels, agree on false-alarm budgets, and add durable stream identity/state handling.

The original research note in `docs/local-onnx-research.md` records the initial proposal; this README describes the current implementation. Model-converter references: [supported sklearn models](https://onnx.ai/sklearn-onnx/supported.html), [Isolation Forest score export](https://onnx.ai/sklearn-onnx/auto_tutorial/plot_dbegin_options.html), [PyTorch CUDA builds](https://pytorch.org/get-started/previous-versions/), and [PyTorch ONNX export](https://docs.pytorch.org/docs/stable/onnx.html).
