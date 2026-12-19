"""Build compact movie summaries and viewer groups from a local MovieLens 32M zip.

    python scripts/cohorts.py ml-32m.zip ids.json output.json

ids.json contains an array of TMDB movie IDs. Requires NumPy, pandas and SciPy.
No user IDs or individual observations appear in the export. The replay clock
uses the whole sample to define groups, so this is not an evaluation split.
"""

import argparse
import json
from pathlib import Path
from zipfile import ZipFile

import numpy as np
import pandas as pd
from scipy.sparse import csr_matrix


MIN_CELL = 5
CHUNK = 500_000


def load(archive, ids):
    if not isinstance(ids, list) or not ids or not all(
        type(i) is int and i > 0 for i in ids
    ):
        raise ValueError("Expected a nonempty JSON array of positive TMDB IDs")
    with ZipFile(archive) as source:
        with source.open("ml-32m/links.csv") as file:
            links = pd.read_csv(file, usecols=["movieId", "tmdbId"])
        links = links[links.tmdbId.isin(ids)].astype({"tmdbId": "int64"})
        if links.empty:
            raise ValueError("No TMDB IDs matched MovieLens 32M")
        selected = links.movieId.to_numpy()
        dtypes = dict(userId="int32", movieId="int32", rating="float32", timestamp="int32")
        with source.open("ml-32m/ratings.csv") as file:
            chunks = pd.read_csv(file, dtype=dtypes, chunksize=CHUNK)
            sample = pd.concat(
                (chunk[chunk.movieId.isin(selected)] for chunk in chunks),
                ignore_index=True,
            )

    # Some links refer to the same TMDB title. Keep the most-rated MovieLens
    # record, breaking ties by ID, to avoid counting a viewer twice.
    links = links.assign(n=links.movieId.map(sample.movieId.value_counts()))
    links = (links[links.n >= MIN_CELL]
             .sort_values(["tmdbId", "n", "movieId"], ascending=[True, False, True])
             .drop_duplicates("tmdbId"))
    if links.empty:
        raise ValueError("No linked movies have enough ratings to publish")
    index = pd.Index(links.movieId)
    movie = index.get_indexer(sample.movieId).astype(np.int32)
    if (movie < 0).any():
        sample = sample[movie >= 0]
        movie = movie[movie >= 0]
    if not sample.rating.between(.5, 5).all():
        raise ValueError("Unexpected MovieLens rating outside 0.5–5")
    user = pd.factorize(sample.userId, sort=True)[0].astype(np.int32)
    return (links.tmdbId.to_numpy(), links.movieId.to_numpy(), user, movie,
            sample.rating.to_numpy(), sample.timestamp.to_numpy())


def split(features, members, parts, rng):
    """Balanced recursive PCA of sparse preferences, with fixed initialization."""
    if parts == 1:
        yield members
        return
    rows = features[members]
    # Power iteration on the centered matrix. Subtracting the scalar mean
    # from each projection avoids densifying the viewer-by-film matrix.
    axis = rng.standard_normal(rows.shape[1])
    for _ in range(12):
        scores = rows @ axis
        axis = rows.T @ (scores - scores.mean())
        norm = np.linalg.norm(axis)
        if norm < 1e-12:
            break
        axis /= norm
    if axis[np.argmax(abs(axis))] < 0:
        axis *= -1
    order = np.argsort((rows @ axis).round(9), kind="stable")
    del rows
    for half in np.array_split(members[order], 2):
        yield from split(features, half, parts // 2, rng)


def group_labels(user, movie, ratings, timestamps, counts):
    # Center on each viewer's own scale and then remove the average residual
    # for each film. Similarity now reflects tastes beyond broad popularity.
    residual = ratings - (np.bincount(user, weights=ratings) / counts)[user]
    residual -= (np.bincount(movie, weights=residual) / np.bincount(movie))[movie]
    residual /= np.sqrt(4 + np.bincount(user, weights=residual**2))[user]
    features = csr_matrix((residual, (user, movie)))
    del residual
    if features.nnz != len(ratings):
        raise ValueError("Repeated user/movie pairs in ratings")

    # Preserve multiple eras of evidence, even for films rated throughout the
    # dataset. Scale down for tiny input samples without making groups under 5.
    order = np.argsort(np.bincount(user, weights=timestamps) / counts, kind="stable")
    n_groups = 1
    while n_groups < 64 and len(order) >= 2 * n_groups * MIN_CELL:
        n_groups *= 2
    bands = 4 if n_groups >= 16 else 1
    rng = np.random.default_rng(5170)
    labels = np.empty(len(order), dtype=np.int32)
    for b, band in enumerate(np.array_split(order, bands)):
        per_band = n_groups // bands
        for j, members in enumerate(split(features, band, per_band, rng)):
            labels[members] = b * per_band + j
    return labels


def replay_days(times):
    """Rank transform mean timestamps, seeding the oldest quarter at day 0."""
    ranks = pd.Series(times).rank(method="average").to_numpy()
    progress = (ranks - 1) / max(len(ranks) - 1, 1)
    return np.rint(1095 * np.clip((progress - .25) / .75, 0, 1)).astype(int)


def build(archive, ids):
    tmdb, movie_ids, user, movie, ratings, timestamps = load(archive, ids)
    counts = np.bincount(movie)
    means = np.bincount(movie, weights=ratings) / counts
    movies = {
        str(int(t)): [int(mid), round(float(mean), 8), int(n)]
        for t, mid, mean, n in zip(tmdb, movie_ids, means, counts, strict=True)
    }
    viewers = np.bincount(user)
    labels = group_labels(user, movie, ratings, timestamps, viewers)
    key = labels[user] * len(tmdb) + movie
    sizes = np.bincount(key)
    cells = np.flatnonzero(sizes >= MIN_CELL)
    if not len(cells):
        raise ValueError("No group-film combination met the minimum viewer count")
    stars = np.bincount(key, weights=ratings)[cells] / sizes[cells]
    times = np.bincount(key, weights=timestamps)[cells] / sizes[cells]
    groups = [[] for _ in range(int(labels.max()) + 1)]
    for cell, day, score in zip(cells, replay_days(times), stars, strict=True):
        group, item = divmod(int(cell), len(tmdb))
        groups[group].extend([int(tmdb[item]), int(day), round(100 * float(score))])

    return dict(
        dataset="MovieLens 32M",
        source="https://grouplens.org/datasets/movielens/32m/",
        license="https://files.grouplens.org/datasets/movielens/ml-32m-README.html",
        citation="Harper & Konstan (2015). The MovieLens Datasets: History and Context. doi:10.1145/2827872",
        method="Balanced principal-component splits of centered viewer ratings within time bands",
        timeline="Ranked group-film mean timestamps mapped to days 0–1095, oldest quarter at day 0",
        minCell=MIN_CELL, clusters=len(groups), ratings=len(ratings),
        viewers=len(viewers), cells=len(cells), movies=movies, groups=groups,
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("ids", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    result = build(args.archive, json.loads(args.ids.read_text(encoding="utf-8-sig")))
    payload = json.dumps(result, allow_nan=False, separators=(",", ":"))
    args.output.write_text(payload + "\n", encoding="utf-8")
    print(f"{len(result['movies']):,} movies, {result['ratings']:,} ratings, "
          f"{result['viewers']:,} viewers, {result['clusters']} groups, "
          f"{result['cells']:,} visible cells, {len(payload):,} JSON bytes")
