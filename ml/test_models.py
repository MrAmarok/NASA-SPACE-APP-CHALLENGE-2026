import json
from pathlib import Path
import unittest

import numpy as np

from predict import Forecaster
from train import HORIZON, PROFILES, WINDOW, windows


class ModelTests(unittest.TestCase):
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
                threshold = model.metadata["residual_thresholds"][0]
                self.assertTrue(model.predict(fixture["history"], expected + 2 * threshold)["anomaly"]["flagged"])
                for invalid in ([], fixture["history"][:-1], [float("nan")] * WINDOW):
                    with self.assertRaises(ValueError):
                        model.predict(invalid)


if __name__ == "__main__":
    unittest.main()
