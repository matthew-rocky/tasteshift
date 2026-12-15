"""Public audience integrity checks. No MovieLens archive is required."""
import json
from pathlib import Path
import unittest

import numpy as np

from audience import FILMS, MIN_CELL, balanced_groups, local_id


class AudienceTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        path = Path(__file__).resolve().parents[1] / "data" / "audience.json"
        cls.data = json.loads(path.read_text(encoding="utf-8"))

    def test_balanced_partition(self):
        rows = np.random.default_rng(5170).normal(size=(739, 24))
        groups = list(balanced_groups(rows, np.arange(len(rows)), depth=4))
        self.assertEqual(len(groups), 16)
        self.assertEqual({len(g) for g in groups}, {46, 47})
        np.testing.assert_array_equal(np.sort(np.concatenate(groups)), np.arange(len(rows)))

    def test_catalog_matches_original_aggregates(self):
        movies = self.data["movies"]
        self.assertEqual([m["id"] for m in movies], [local_id(i) for i in range(24)])
        self.assertEqual([m["movieId"] for m in movies], FILMS)
        self.assertEqual(sum(m["count"] for m in movies), 51795)
        self.assertEqual(self.data["ratings"], 51795)
        self.assertEqual(self.data["viewers"], 5914)
        for i, count, mean in [(0, 2590, 4.31583012), (3, 301, 3.31893688),
                               (8, 2227, 4.55455770), (16, 1546, 3.58344114),
                               (20, 2077, 4.14684641)]:
            self.assertEqual(movies[i]["count"], count)
            self.assertAlmostEqual(movies[i]["mean"], mean, places=8)

    def test_cohort_fields_and_timeline(self):
        self.assertGreaterEqual(self.data["minCell"], 5)
        self.assertEqual(self.data["minCell"], MIN_CELL)
        valid = {m["id"] for m in self.data["movies"]}
        seeded, days = set(), set()
        groups = self.data["audience"]
        self.assertEqual(len(groups), 128)
        self.assertEqual(len(groups), self.data["clusters"])
        for i, group in enumerate(groups, 1):
            self.assertEqual(set(group), {"id", "ratings"})
            self.assertEqual(group["id"], f"C{i:03}")
            seen = set()
            for row in group["ratings"]:
                self.assertEqual(set(row), {"id", "day", "rating"})
                self.assertIn(row["id"], valid)
                self.assertNotIn(row["id"], seen)
                self.assertIn(row["day"], range(1096))
                self.assertTrue(1 <= row["rating"] <= 5)
                seen.add(row["id"])
                days.add(row["day"])
                if row["day"] == 0:
                    seeded.add(row["id"])
        self.assertEqual(seeded, valid)
        self.assertGreater(len(days), 1000)


if __name__ == "__main__":
    unittest.main()
