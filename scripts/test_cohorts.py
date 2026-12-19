"""Small synthetic archive checks. Run with python scripts/test_cohorts.py."""

import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from zipfile import ZIP_DEFLATED, ZipFile

import cohorts


def fixture(path, duplicate=False):
    links = ("movieId,imdbId,tmdbId\n10,000001,101\n20,000002,102\n30,000003,103\n"
             "40,000004,102\n50,000005,105\n60,000006,106\n70,000007,\n")
    rows = ["userId,movieId,rating,timestamp"]
    for i in range(640):
        user = 100_000 + i
        time = 1_500_000_000 + 1000 * i
        # Two opposite tastes and four successive rating eras.
        rows.append(f"{user},10,{.5 if i % 2 else 5},{time}")
        rows.append(f"{user},20,{5 if i % 2 else .5},{time + 1}")
        rows.append(f"{user},30,3.5,{time + 2}")
        if i < 12:  # The less popular duplicate link for 102
            rows.append(f"{user},40,4,{time + 3}")
        if i < 4:  # Fails the overall movie threshold
            rows.append(f"{user},50,2,{time + 4}")
        if i % 160 < 4:  # 16 in total, at most 4 in any one group
            rows.append(f"{user},60,2,{time + 5}")
    if duplicate:
        rows.append(rows[-1])
    with ZipFile(path, "w", compression=ZIP_DEFLATED) as archive:
        archive.writestr("ml-32m/links.csv", links)
        archive.writestr("ml-32m/ratings.csv", "\n".join(rows))


class CohortTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.path = Path(folder.name) / "ml-32m.zip"
        fixture(self.path)
        self.ids = [101, 102, 103, 105, 106, 1000]

    def test_movie_summaries_and_reproducibility(self):
        result = cohorts.build(self.path, self.ids)
        with patch.object(cohorts, "CHUNK", 101):
            rerun = cohorts.build(self.path, [101, *reversed(self.ids)])
        self.assertEqual(result, rerun)
        self.assertEqual(result, json.loads(json.dumps(result, allow_nan=False)))
        self.assertEqual(result["movies"], {
            "101": [10, 2.75, 640], "102": [20, 2.75, 640],
            "103": [30, 3.5, 640], "106": [60, 2, 16],
        })
        self.assertEqual(result["ratings"], 1936)
        self.assertEqual(result["viewers"], 640)
        self.assertEqual(result["cells"], 192)

    def test_suppression_tastes_and_timeline(self):
        groups = cohorts.build(self.path, self.ids)["groups"]
        self.assertEqual(len(groups), 64)
        scores, days = set(), set()
        for group in groups:
            self.assertEqual(group[::3], [101, 102, 103])
            scores.add(tuple(group[2::3]))
            days.update(group[1::3])
        self.assertEqual(scores, {(50, 500, 350), (500, 50, 350)})
        self.assertEqual((min(days), max(days)), (0, 1095))
        self.assertEqual(cohorts.replay_days([5, 2, 5, 9]).tolist(), [365, 0, 365, 1095])

    def test_reject_invalid_data(self):
        for ids in [[], ["101"], [True], [105], [1000]]:
            with self.assertRaises(ValueError):
                cohorts.build(self.path, ids)
        fixture(self.path, duplicate=True)
        with self.assertRaisesRegex(ValueError, "Repeated"):
            cohorts.build(self.path, self.ids)


if __name__ == "__main__":
    unittest.main()
