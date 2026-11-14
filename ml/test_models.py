import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import numpy as np

from predict import Forecaster, StreamMonitor
from data import HORIZON, PROFILES, WINDOW, SPLITS, fault_run, partition, signal, windows
from detection import alert_sequence, event_counts
from train import conformal_bounds, train


class ModelTests(unittest.TestCase):
    def test_failed_training_preserves_existing_artifacts(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / "artifacts"
            output.mkdir()
            existing = output / "forecast.onnx"
            existing.write_bytes(b"existing-model")
            with patch("train._train", side_effect=RuntimeError("export failed")):
                with self.assertRaisesRegex(RuntimeError, "export failed"):
                    train(output, 1200, "cpu", 1)
            self.assertEqual(existing.read_bytes(), b"existing-model")
            self.assertEqual(list(Path(directory).iterdir()), [output])

    def test_window_alignment_excludes_prediction_targets(self):
        values = np.arange(100, dtype=np.float32)
        x, y = windows(values)
        np.testing.assert_array_equal(x[0], np.arange(WINDOW))
        np.testing.assert_array_equal(y[0], np.arange(WINDOW, WINDOW + HORIZON))
        self.assertTrue(np.all(x[:, -1] + 1 == y[:, 0]))
        self.assertEqual(len(x), 100 - WINDOW - HORIZON + 1)

    def test_exported_models_and_anomaly_scoring(self):
        for metric in PROFILES:
            folder = Path(__file__).parent / "artifacts" / metric
            with self.subTest(metric=folder.name):
                fixture = json.loads((folder / "fixture.json").read_text())
                model = Forecaster(folder)
                result = model.predict(fixture["history"])
                np.testing.assert_allclose(result["forecast"], fixture["forecast"],
                                           rtol=1e-5, atol=fixture["absolute_tolerance"])
                expected = result["forecast"][0]
                self.assertFalse(model.predict(fixture["history"], expected)["anomaly"]["flagged"])
                config = model.metadata["anomaly"]
                deviation = config["residual_scale"] * config["threshold"] * config["immediate_multiplier"] * 2
                self.assertTrue(model.predict(fixture["history"], expected + deviation)["anomaly"]["flagged"])
                flat = model.predict([fixture["history"][0]] * WINDOW, fixture["history"][0])
                self.assertIn("flatline", flat["anomaly"]["reasons"])
                self.assertEqual(len(result["interval"]["lower"]), HORIZON)
                self.assertTrue(np.all(np.array(result["interval"]["lower"]) <= result["forecast"]))
                for invalid in ([], fixture["history"][:-1], [float("nan")] * WINDOW):
                    with self.assertRaises(ValueError):
                        model.predict(invalid)

    def test_chronological_partitions_never_share_targets(self):
        values = signal(10, 4800, 91.4, 1.2)
        previous_end = 0
        for name, (lo, hi) in SPLITS.items():
            x, y = partition(10, 4800, 91.4, 1.2, name)
            begin, end = int(lo * 4800), int(hi * 4800)
            self.assertGreaterEqual(begin, previous_end)
            np.testing.assert_array_equal(x[0], values[begin:begin + WINDOW])
            np.testing.assert_array_equal(y[-1], values[end - HORIZON:end])
            previous_end = end

    def test_faults_are_reproducible_and_labels_exclude_nominal_prefix(self):
        for kind in ("spike", "offset", "drift", "stuck", "noise", "oscillation"):
            a, bounds = fault_run(900, kind, 1000, 91.4, 1.2)
            b, other = fault_run(900, kind, 1000, 91.4, 1.2)
            np.testing.assert_array_equal(a, b)
            self.assertEqual(bounds, other)
            nominal = signal(900, 1000, 91.4, 1.2)
            np.testing.assert_array_equal(a[:bounds[0]], nominal[:bounds[0]])
            np.testing.assert_array_equal(a[bounds[1]:], nominal[bounds[1]:])

    def test_alarm_persistence_and_event_matching(self):
        config = {"threshold": 1., "persistence": 3, "immediate_multiplier": 2.5}
        flags = alert_sequence(np.array([0., 1.1, 1.2, 1.3, 0., 3., 0.]), np.zeros(7, bool), config)
        np.testing.assert_array_equal(flags, [False, False, False, True, False, True, False])
        result = event_counts(flags, np.arange(7), (1, 4))
        self.assertTrue(result["detected"])
        self.assertEqual(result["delay_samples"], 2)
        self.assertEqual(result["alarm_episodes"], 2)
        self.assertEqual(result["matched_alarm_episodes"], 1)

    def test_finite_sample_interval_rank(self):
        values = np.arange(1, 10)[:, None]
        self.assertEqual(conformal_bounds(values, .9)[0], 9)

    def test_checksum_rejects_changed_artifact(self):
        folder = Path(__file__).parent / "artifacts" / "oxygen_pressure"
        with tempfile.TemporaryDirectory() as directory:
            temp = Path(directory)
            (temp / "metadata.json").write_bytes((folder / "metadata.json").read_bytes())
            (temp / "forecast.onnx").write_bytes(b"changed")
            with self.assertRaisesRegex(ValueError, "checksum"):
                Forecaster(temp)

    def test_stream_warmup_stale_events_and_gaps(self):
        class Spy:
            metadata = {"window": 3, "cadence_seconds": 2}
            scored_histories = []

            def predict(self, history, observed=None, previous_exceedances=0):
                if observed is not None:
                    self.scored_histories.append((list(history), observed))
                return {"anomaly": {"consecutive_exceedances": 0, "flagged": False}}

        spy = Spy()
        stream = StreamMonitor(spy)
        self.assertEqual(stream.update(1, 0)["status"], "warming_up")
        stream.update(2, 2)
        self.assertEqual(stream.update(3, 4)["status"], "ready")
        self.assertEqual(stream.update(99, 4)["status"], "ignored_stale_or_duplicate")
        stream.update(4, 6)
        self.assertEqual(spy.scored_histories, [([1, 2, 3], 4)])
        self.assertEqual(stream.update(5, 20), {"status": "warming_up", "samples": 1})
        with self.assertRaises(ValueError):
            stream.update(float("nan"), 22)


if __name__ == "__main__":
    unittest.main()
