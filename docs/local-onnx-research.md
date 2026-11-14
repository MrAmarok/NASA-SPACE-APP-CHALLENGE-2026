Research note, 14 November 2026. Scope: local telemetry forecasting and anomaly detection. This document proposes an implementation; no model has been trained, exported, or benchmarked yet.

Start with one forecasting model per metric, and derive anomaly alerts from prediction errors. Train locally in Python, export to ONNX, and run inference locally on CPU. ONNX is the deployment format; training still requires a dataset and a learning algorithm.

The repository currently provides:

- `oxygen_pressure` in kPa every 2 seconds, `cabin_temperature` in C every 3 seconds, and `battery_charge` in percent every 5 seconds.
- A sinusoidal generator with small random noise, defined in `simulation/src/telemetry.ts`. There are no labelled fault scenarios. Its battery signal oscillates around a baseline rather than modelling discharge.
- Per-reading mission, source, metric, unit, sequence and event time, persisted through the backend's NATS consumer. See `backend/src/models/telemetry.ts` and `backend/src/services/telemetry-ingestion.ts`.
- At-least-once transport and sequence resets after device restarts, documented in `simulation/README.md`.

Keep separate histories for `(missionId, source, metric, unit)`. Never combine different devices or units into the same rolling window. Use `occurredAt` for signal time and retain ingestion time for measuring delays. Reject non-finite values and incompatible units before inference. Do not use the current Redis latest-value key as model history: it groups by mission and metric without source.

The initial forecasting candidate is a `StandardScaler` plus multi-output `Ridge` pipeline. Give it the last 60 consecutive measurements, oldest first, and train it to predict the next 10 measurements directly. This produces different physical horizons at the current cadences: 20 seconds for oxygen, 30 seconds for temperature, and 50 seconds for battery. These window and horizon sizes are starting hypotheses to tune with chronological validation, not measured optima.

Ridge supports multiple regression targets in one estimator. The ONNX converter lists Ridge and StandardScaler support. Exporting the scaler with the estimator keeps fitted preprocessing in the model artifact. Actual conversion and output equivalence must still be verified for the selected versions. See the [Ridge documentation](https://scikit-learn.org/stable/modules/generated/sklearn.linear_model.Ridge.html) and [sklearn-onnx supported models](https://onnx.ai/sklearn-onnx/supported.html).

Use only observations available at the prediction time. For an anchor at index `t`, input is `x[t-59:t+1]` and target is `x[t+1:t+11]`. The model input contract is `float32[batch, 60]`; intended output is `float32[batch, 10]` in the original metric unit. Confirm actual tensor names and dimensions after export and record them in metadata.

For anomaly detection, save the one-step prediction made before the next observation arrives. On arrival, compute `abs(observed - predicted)`. Calibrate a per-stream threshold on a separate, nominal calibration segment, initially using its 99th percentile of absolute errors. This percentile is a tuning choice, not a guaranteed future false-alarm rate or an anomaly probability. Require persistent exceedances for sustained alerts, and retain individual exceedances for inspection. Evaluate how this persistence rule affects short spikes and detection delay.

Keep raw error, threshold, prediction origin, target time, observed value and model version with each result. For longer horizons, calibrate separate error bounds per horizon. Such bounds describe empirical calibration errors and require fresh evaluation when signal behaviour changes.

Residual detection can miss faults that become predictable, including a stuck signal after the model adapts to it. Add separate checks for flatlining, missing messages and invalid values. Treat missing telemetry as a data-quality event, never as a zero-valued measurement. Operational limit checks need domain-approved limits; the simulator baseline and amplitude are not safety thresholds.

Isolation Forest is a secondary candidate if residual detection misses useful fault types. It would consume causal window features such as slope, variability and change magnitude, rather than isolated values. Scikit-learn documents it for outlier detection, and sklearn-onnx lists a converter. Neither fact proves it works for these streams. Evaluate it on the same fault scenarios before adding another artifact. See [outlier detection](https://scikit-learn.org/stable/modules/outlier_detection.html) and [converter support](https://onnx.ai/sklearn-onnx/supported.html).

For the first experiment, generate reproducible sequences with saved random seeds and separate runs. Include nominal operation, spikes, sustained offsets, slow drift, stuck sensors, increased noise, missing readings, duplicate delivery and device restarts. Record fault start/end times independently of model inputs. Do not use scenario labels or generator sequence phase as predictive features. Hold out complete seeds and runs, including changes in amplitude and frequency, so the test does not merely repeat the training waveform.

Use chronological training, calibration and final test segments. Tune model parameters inside training using expanding time splits. Purge training anchors whose future targets reach into the next segment. Fit scalers on training only, choose anomaly thresholds on calibration only, and leave the final test untouched. Shared past input history is acceptable when it would really be available at inference time. Scikit-learn's [lagged-feature example](https://scikit-learn.org/stable/auto_examples/applications/plot_time_series_lagged_features.html) demonstrates the optimism caused by shuffled evaluation; [TimeSeriesSplit](https://scikit-learn.org/stable/modules/generated/sklearn.model_selection.TimeSeriesSplit.html) supplies ordered splits and a configurable gap.

Check forecasting MAE and RMSE per metric and horizon against persistence, which predicts the last observation at every horizon. Also test a simple linear extrapolation baseline. Report anomaly event recall, event precision, false alerts per hour of nominal operation and delay from fault onset. Report failures separately for spikes, drift, offsets and stuck sensors. Synthetic results establish pipeline behaviour only; they do not establish performance on spacecraft telemetry.

Handle irregular delivery explicitly. Define an expected cadence and a timestamp tolerance per stream. Buffer a bounded amount of out-of-order data, then mark stale arrivals without rewriting already emitted predictions. Reset or withhold inference when the 60-sample window has gaps or a restart boundary. If resampling becomes necessary, make it causal and validate the same procedure in training and inference. Do not interpolate using future observations.

Deduplicate delivery before updating model state. Sequence alone is insufficient because it resets. A stable producer event identifier would be preferable; until one exists, define a conservative identity using stream identity, event time and sequence, and document collision handling. Database row IDs generated during ingestion do not by themselves identify duplicate producer readings.

Keep inference outside the ingestion consumer's persistence and acknowledgement path. The existing consumer subscribes to `telemetry.>`; a new inference consumer must filter numeric sensor events so interaction events are excluded. Publish derived results on a separate subject outside `telemetry.>` to avoid feeding results back into the existing persistence consumer or inference itself. Use a separate durable consumer and bounded queues, and retain the original telemetry ID to make derived outputs idempotent.

On startup, reload recent persisted history or expose a warm-up state until enough consecutive valid samples exist. If an artifact cannot load or inference fails, continue raw telemetry ingestion and expose an unavailable state. Do not report the absence of an anomaly result as a normal reading.

ONNX Runtime provides an official Node.js binding with Linux CPU binaries. Its documentation does not establish that this repository's Bun runtime and NixOS environment work with those binaries. First export a tiny model and run an inference smoke test under the actual deployment setup. If native loading fails, use an isolated local inference process in a compatible container while the Bun backend remains unchanged. This is a deployment contingency, not a verified requirement. See the [Node.js binding documentation](https://onnxruntime.ai/docs/get-started/with-javascript/node.html).

Package one `forecast.onnx` per metric alongside metadata containing feature order, window size, horizon offsets, cadence, units, training-data provenance, library versions, opsets, checksum, calibration thresholds and evaluation results. Pin compatible library versions after the smoke test. Load and reuse inference sessions rather than loading artifacts for every reading. Model artifacts and telemetry stay local; no remote inference API is required.

Implementation should proceed in this order:

1. Add a reproducible dataset/scenario generator and a chronological evaluation script, with persistence and linear-extrapolation baselines.
2. Train the Ridge candidate, calibrate residual thresholds and record held-out results by fault scenario and forecast horizon.
3. Export the fitted pipeline and check Python-versus-ONNX output agreement on nominal, boundary and anomalous windows. Define numerical tolerances from metric scale and observed conversion error.
4. Verify local runtime loading on NixOS and Bun, then implement the independent consumer, stream buffers, deduplication and prediction persistence.
5. Test restarts, replay, out-of-order messages, gaps and inference failure. Measure inference latency, queue delay and memory on the target machine before setting capacity expectations.

The first implementation is acceptable only if its forecast improves on persistence on held-out nominal runs, its anomaly results meet an explicitly chosen false-alert budget, export preserves results within the recorded tolerance, and ingestion continues during inference failure. No latency, accuracy or alert-rate target has yet been measured or agreed.
