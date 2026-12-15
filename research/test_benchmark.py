"""Synthetic unit tests and consistency checks for the published research summary."""
import json
from pathlib import Path
import unittest

import numpy as np
import pandas as pd

from benchmark import COLS, Evidence, Snapshot, normalize, select, split


class AlgorithmTests(unittest.TestCase):
    def test_split_respects_tied_seconds(self):
        data = pd.DataFrame({"time": list(range(15)) + [15, 15, 16, 17, 18]}).assign(user=1, movie=range(20))
        train, val, test = split(data.sample(frac=1, random_state=3))
        self.assertEqual((len(train), len(val), len(test)), (17, 1, 2))
        self.assertLess(train.time.max(), val.time.min())
        self.assertLess(val.time.max(), test.time.min())

    def test_normalization_and_numerical_fallback(self):
        shares, support = normalize(np.array([[1., 1.], [0., 2.], [1e-15, 0.]]))
        np.testing.assert_allclose(shares, [[.5, .5], [0., 1.], [0., 0.]])
        np.testing.assert_allclose(support, [2., 1., 0.])

    def test_first_qualifying_or_longest(self):
        choices = select(np.array([[8., 7., 1.], [9., 8., 7.], [10., 6., 6.]]), 8)
        np.testing.assert_array_equal(choices, [0, 1, 2])

    def test_nonmonotonic_example(self):
        # The older neighbor is four times as similar, and the two ratings are
        # a year apart. A longer half-life can concentrate their weights again.
        e = Evidence(np.array([[.8, .2]]), np.array([[360., 0.]]),
                     np.array([[-.6, .8]]), np.array([3.5]), np.array([3.]), np.array([20]))
        np.testing.assert_allclose(e.exp_scores[:, 0], [4.02, 3.36, 3.23], atol=.005)
        self.assertGreater(e.exp_support[1, 0], e.exp_support[2, 0])
        self.assertEqual(e.adaptive(2)[2][0], 1095)

    def test_mean_centering_clipping_and_fallback_order(self):
        past = pd.DataFrame([(1, 1, 5, 1), (1, 2, 4, 2),
                             (2, 1, 4, 3), (2, 2, 1, 4), (2, 3, 5, 5)], columns=COLS)
        frozen = Snapshot(past)
        future = pd.DataFrame([(1, 3, 1, 6), (7, 2, 2, 6), (1, 9, 1, 6),
                               (7, 9, 5, 6)], columns=COLS)
        e = frozen.evidence(future)
        expected = [5., 2.5, 4.5, 3.8]
        for pred, support in (e.score(e.similarity), e.power(365, .75), e.adaptive(8)[:2]):
            np.testing.assert_allclose(pred, expected)
            np.testing.assert_allclose(support, [1., 0., 0., 0.])
        with self.assertRaises(ValueError):
            frozen.evidence(future.assign(time=5))


class PublishedSummaryTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        path = Path(__file__).resolve().parents[1] / "data" / "benchmark.json"
        cls.summary = json.loads(path.read_text(encoding="utf-8"))

    def test_counts_and_intervals(self):
        data = self.summary
        self.assertEqual(sum(data["split"].values()), data["ratings"])
        self.assertEqual(sum(g["ratings"] for g in data["groups"]), data["split"]["test"])
        self.assertEqual(sum(g["covered"] for g in data["groups"]), data["covered"])
        self.assertEqual(sum(g["users"] for g in data["groups"]), data["testUsers"])
        self.assertEqual(sum(data["adaptive"]["counts"]), data["covered"])
        self.assertEqual(sum(g["extended"] for g in data["groups"]), data["adaptive"]["extended"])
        models = {m["id"]: m for m in data["models"]}
        self.assertEqual(set(models), {"knn", "exponential", "power", "saatd", "fixed90"})
        for key, model in models.items():
            error_sum = 0
            for group in data["groups"]:
                row = next(m for m in group["models"] if m["id"] == key)
                self.assertEqual(row["support"] is None, group["covered"] == 0)
                error_sum += row["mae"] * group["ratings"]
            self.assertAlmostEqual(error_sum / data["split"]["test"], model["mae"], places=7)
            if key != "saatd":
                self.assertAlmostEqual(models["saatd"]["mae"] - model["mae"], model["delta"], places=7)
                self.assertLess(model["ci"][0], model["ci"][1])

    def test_worked_example(self):
        ex = self.summary["example"]
        for trial in ex["trials"]:
            self.assertEqual(len(trial["weights"]), ex["neighbors"])
            self.assertAlmostEqual(sum(trial["weights"]), 1., places=6)
            self.assertAlmostEqual(1 / sum(w*w for w in trial["weights"]), trial["support"], places=5)
        self.assertEqual(ex["selected"], next(
            t["days"] for t in ex["trials"] if t["support"] >= ex["target"]))


if __name__ == "__main__":
    unittest.main()
