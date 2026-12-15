"""Build the interactive, cohort-based demo from an original MovieLens 1M archive."""
from __future__ import annotations

import argparse
import json
from pathlib import Path
import re
from zipfile import ZipFile

import numpy as np
import pandas as pd
from threadpoolctl import threadpool_limits

from benchmark import load


# The order defines the local two-digit catalog keys used by the front end.
FILMS = [
    2571, 1270, 589, 2363, 50, 593, 608, 2762, 318, 858, 2858, 2028,
    1198, 260, 480, 1197, 1721, 1265, 912, 1307, 1, 588, 364, 2355,
]
MIN_CELL = 5


def local_id(index):
    return f"{index + 1:02}"


def balanced_groups(features, members, depth):
    """Recursively split a time band along its largest axis of taste variation."""
    if depth == 0:
        yield members
        return
    rows = features[members]
    rows = rows - rows.mean(axis=0)
    _, _, axes = np.linalg.svd(rows, full_matrices=False)
    axis = axes[0]
    # Principal component signs are arbitrary. Orient by the largest loading.
    if axis[np.argmax(abs(axis))] < 0:
        axis = -axis
    order = np.argsort((rows @ axis).round(10), kind="stable")
    for half in np.array_split(members[order], 2):
        yield from balanced_groups(features, half, depth - 1)


def movie_metadata(archive):
    with ZipFile(archive) as source:
        lines = source.read("ml-1m/movies.dat").decode("latin-1").splitlines()
    result = {}
    for row in lines:
        key, name, tags = row.split("::")
        if int(key) not in FILMS:
            continue
        title, year = name.rsplit(" (", 1)
        title = re.sub(r"^(.+), (The|An|A)$", r"\2 \1", title)
        result[int(key)] = dict(title=title, year=int(year.rstrip(")")), genres=tags.split("|"))
    return result


def build(archive):
    ratings, _ = load(archive)
    sample = ratings[ratings.movie.isin(FILMS)]
    raw = sample.pivot(index="user", columns="movie", values="rating")[FILMS].to_numpy()
    times = sample.pivot(index="user", columns="movie", values="time")[FILMS].to_numpy()
    centered = np.nan_to_num(raw - np.nanmean(raw, axis=1, keepdims=True))
    metadata = movie_metadata(archive)
    movies = [
        dict(id=local_id(j), movieId=key, **metadata[key],
             mean=round(float(np.nanmean(raw[:, j])), 8),
             count=int(np.isfinite(raw[:, j]).sum()))
        for j, key in enumerate(FILMS)
    ]

    audience = []
    dates = []
    # Aggregate across people first. No individual user IDs, dates or profiles
    # are included in the output. Suppress sparsely rated cells.
    order = np.argsort(np.nanmean(times, axis=1), kind="stable")
    with threadpool_limits(limits=1):
        for band in np.array_split(order, 8):
            for group in balanced_groups(centered, band, depth=4):
                values = raw[group]
                cells = []
                for j in np.flatnonzero(np.isfinite(values).sum(axis=0) >= MIN_CELL):
                    cells.append(dict(id=local_id(j),
                                      rating=round(float(np.nanmean(values[:, j])), 4)))
                    dates.append(np.nanmean(times[group, j]))
                audience.append(dict(id=f"C{len(audience) + 1:03}", ratings=cells))

    # Translate the skewed mean dates into a playback clock. Seed the
    # first frame with a quarter of the cells. Preserve ties and ordering.
    ranks = pd.Series(dates).rank(method="average").to_numpy()
    progress = (ranks - 1) / (len(ranks) - 1)
    days = np.rint(1095 * np.clip((progress - .25) / .75, 0, 1)).astype(int)
    cells = (cell for group in audience for cell in group["ratings"])
    for cell, day in zip(cells, days, strict=True):
        cell["day"] = int(day)

    return dict(dataset="MovieLens 1M", movies=movies, audience=audience,
                minCell=MIN_CELL, clusters=len(audience), ratings=len(sample), viewers=len(raw))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path, help="Official GroupLens ml-1m.zip")
    target = parser.add_mutually_exclusive_group()
    target.add_argument("--out", type=Path, help="Write the aggregate audience to a file")
    target.add_argument("--check", type=Path, help="Compare against an existing audience file")
    args = parser.parse_args()
    result = build(args.archive)
    if args.check:
        if result != json.loads(args.check.read_text(encoding="utf-8")):
            raise SystemExit("The exported audience differs from the supplied file.")
        print("All 24 film summaries, cohort means and relative days reproduced.")
    else:
        payload = json.dumps(result, ensure_ascii=False, allow_nan=False, separators=(",", ":"))
        if args.out:
            args.out.write_text(payload + "\n", encoding="utf-8")
        else:
            print(payload)
