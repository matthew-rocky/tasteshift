"""Reproduce the TasteShift evaluation. The only output is an aggregate JSON report."""
from __future__ import annotations

import argparse
import hashlib
import io
import json
from pathlib import Path
import zipfile

import numpy as np
import pandas as pd
from scipy.sparse import csr_matrix
from sklearn.neighbors import NearestNeighbors


# These choices match the evaluated implementation. The proposed maximum-support
# fallback is intentionally excluded from the held-out results.
HALF_LIVES = (90, 365, 1095)
THRESHOLDS = (2, 3, 5, 8)
POWER_GRID = [(tau, alpha) for tau in (90, 365) for alpha in (0.75, 1.5)]
NAMES = {
    "knn": "Standard KNN",
    "exponential": "Exponential decay",
    "power": "Power decay",
    "saatd": "SAATD",
    "fixed90": "Fixed 90 days",
}
N_CANDIDATES, K = 300, 50
RATINGS_SHA256 = "506d64ca44484487c11dc2d9a28de5c54948213e6b96285e298afe28d6ea4e0f"
SEED = 5170
BOOTSTRAPS = 10_000
COLS = ["user", "movie", "rating", "time"]


def load(path):
    """Read in memory. Skip demographics and keep all viewer data off disk."""
    with zipfile.ZipFile(path) as archive:
        raw = archive.read("ml-1m/ratings.dat")
        if hashlib.sha256(raw).hexdigest() != RATINGS_SHA256:
            raise ValueError("Expected the original GroupLens ml-1m.zip ratings file.")
        movies = archive.read("ml-1m/movies.dat").decode("latin-1")
    names = {int(i): title for i, title, _ in (line.split("::") for line in movies.splitlines())}
    ratings = pd.read_csv(io.BytesIO(raw), sep="::", engine="python", names=COLS)
    if ratings.duplicated(["user", "movie"]).any() or not ratings.rating.between(1, 5).all():
        raise ValueError("Invalid MovieLens 1M observations.")
    return ratings, names


def split(ratings):
    ordered = ratings.sort_values(["time", "user", "movie"], kind="stable").reset_index(drop=True)
    times = ordered.time.to_numpy()
    # Include all same-second observations on the earlier side of each boundary.
    limits = times[[int(0.8 * len(times)) - 1, int(0.9 * len(times)) - 1]]
    first, second = np.searchsorted(times, limits, side="right")
    if not 0 < first < second < len(times):
        raise ValueError("Need three distinct chronological periods.")
    return ordered.iloc[:first], ordered.iloc[first:second], ordered.iloc[second:]


class Snapshot:
    """Train once at the start of a period, keeping its neighbors frozen."""

    def __init__(self, past):
        self.end = past.time.max()
        self.mean = past.groupby("user").rating.mean().to_dict()
        self.movie_mean = past.groupby("movie").rating.mean().to_dict()
        self.global_mean = past.rating.mean()
        users = list(self.mean)
        mapping = {u: i for i, u in enumerate(users)}
        items = {m: i for i, m in enumerate(self.movie_mean)}
        centered = (past.rating - past.user.map(self.mean)).to_numpy(np.float32)
        x = csr_matrix((centered, (past.user.map(mapping), past.movie.map(items))),
                       shape=(len(users), len(items)))
        index = NearestNeighbors(n_neighbors=min(N_CANDIDATES + 1, len(users)),
                                 algorithm="brute", metric="cosine", n_jobs=-1).fit(x)
        distance, nearest = index.kneighbors(x)
        self.neighbors = {}
        for row, user in enumerate(users):
            self.neighbors[user] = [
                (users[j], 1.0 - float(d))
                for d, j in zip(distance[row], nearest[row])
                if j != row and d < 1
            ][:N_CANDIDATES]
        self.observations = {user: {} for user in users}
        for u, item, value, ts in past[COLS].itertuples(index=False, name=None):
            self.observations[u][item] = (value - self.mean[u], ts)

    def evidence(self, queries):
        if queries.time.min() <= self.end:
            raise ValueError("Every query must be later than the complete fitting period.")
        n = len(queries)
        similarity, age, offset = np.zeros((3, n, K))
        average, backup = np.zeros((2, n))
        history = np.zeros(n, dtype=int)
        for i, (u, item, ts) in enumerate(queries[["user", "movie", "time"]].itertuples(
                index=False, name=None)):
            average[i] = self.mean.get(u, self.global_mean)
            backup[i] = self.movie_mean.get(item, average[i])
            history[i] = len(self.observations.get(u, ()))
            col = 0
            for other, sim in self.neighbors.get(u, ()):
                prior = self.observations[other].get(item)
                if prior is None:
                    continue
                value, rated_at = prior
                similarity[i, col] = sim
                age[i, col] = (ts - rated_at) / 86400
                offset[i, col] = value
                col += 1
                if col == K:
                    break
        return Evidence(similarity, age, offset, average, backup, history)


def normalize(weights):
    totals = weights.sum(axis=1, keepdims=True)
    shares = np.divide(weights, totals, out=np.zeros_like(weights), where=totals > 1e-14)
    concentration = np.einsum("ij,ij->i", shares, shares)
    support = np.divide(1., concentration, out=np.zeros_like(concentration),
                        where=concentration > 0)
    return shares, support


def select(support, target):
    """Choose the first qualifying half-life or the longest if none qualifies."""
    passed = support >= target
    return np.where(passed.any(axis=0), passed.argmax(axis=0), len(support) - 1)


class Evidence:
    def __init__(self, similarity, age, offset, average, backup, history):
        self.similarity, self.age, self.offset = similarity, age, offset
        self.average, self.backup, self.history = average, backup, history
        self.count = (similarity > 0).sum(axis=1)
        scores = [self.score(similarity * np.exp2(-age / h)) for h in HALF_LIVES]
        self.exp_scores, self.exp_support = map(np.stack, zip(*scores))

    def score(self, weights):
        shares, support = normalize(weights)
        residual = np.einsum("ij,ij->i", shares, self.offset)
        predicted = np.clip(self.average + residual, 1, 5)
        return np.where(support > 0, predicted, self.backup), support

    def power(self, tau, alpha):
        return self.score(self.similarity * (1 + self.age / tau) ** -alpha)

    def adaptive(self, target):
        choice = select(self.exp_support, target)
        loc = (choice, np.arange(len(choice)))
        return self.exp_scores[loc], self.exp_support[loc], np.array(HALF_LIVES)[choice]

    def example(self, i, target):
        # The same anonymous columns are ordered from newest to oldest in all trials.
        newest = np.argsort(self.age[i, :self.count[i]], kind="stable")
        trials = []
        for idx, h in enumerate(HALF_LIVES):
            weights = self.similarity[i, newest] * np.exp2(-self.age[i, newest] / h)
            trials.append(dict(days=h, prediction=self.exp_scores[idx, i],
                               support=self.exp_support[idx, i],
                               weights=(weights / weights.sum()).round(8).tolist()))
        return dict(title="Godzilla (1954)", history=int(self.history[i]),
                    neighbors=int(self.count[i]), target=target, trials=trials)


def rmse(error):
    return np.sqrt(np.mean(error ** 2))


def tune(train, validation):
    e = Snapshot(train).evidence(validation)
    y = validation.rating.to_numpy()

    def loss(prediction):
        # Original grid search compares validation RMSE rounded to six decimals.
        return round(float(rmse(prediction - y)), 6)

    idx = min(range(len(HALF_LIVES)), key=lambda idx: loss(e.exp_scores[idx]))
    tau, alpha = min(POWER_GRID, key=lambda pair: loss(e.power(*pair)[0]))
    eta = min(THRESHOLDS, key=lambda target: loss(e.adaptive(target)[0]))
    return dict(halfLife=HALF_LIVES[idx], tau=tau, alpha=alpha, target=eta,
                k=K, candidates=N_CANDIDATES), float((e.count > 0).mean())


def bootstrap(errors, users):
    """Paired user-block percentile intervals. Ratings retain equal weight."""
    rng = np.random.default_rng(SEED)
    _, block = np.unique(users, return_inverse=True)
    sizes = np.bincount(block)
    results = {}
    for model in ("power", "knn", "exponential", "fixed90"):
        diff = np.abs(errors["saatd"]) - np.abs(errors[model])
        summed = np.bincount(block, weights=diff)
        draws = []
        for start in range(0, BOOTSTRAPS, 200):
            idx = rng.integers(len(sizes), size=(min(200, BOOTSTRAPS - start), len(sizes)))
            draws.extend(summed[idx].sum(axis=1) / sizes[idx].sum(axis=1))
        results[model] = dict(ci=np.quantile(draws, [.025, .975]).tolist(), delta=diff.mean())
    return results


def evaluate(data, titles):
    train, val, test = split(data)
    params, val_coverage = tune(train, val)
    e = Snapshot(pd.concat([train, val])).evidence(test)
    y = test.rating.to_numpy()
    users = test.user.to_numpy()
    pred, support, half_life = e.adaptive(params["target"])
    idx = HALF_LIVES.index(params["halfLife"])
    scores = {
        "knn": e.score(e.similarity),
        "exponential": (e.exp_scores[idx], e.exp_support[idx]),
        "power": e.power(params["tau"], params["alpha"]),
        "saatd": (pred, support),
        "fixed90": (e.exp_scores[0], e.exp_support[0]),
    }
    covered = support > 0
    if any(not np.array_equal(covered, s > 0) for _, s in scores.values()):
        raise ValueError("Unequal coverage requires per-model denominators.")
    errors = {key: rating - y for key, (rating, _) in scores.items()}
    intervals = bootstrap(errors, users)

    def summarize(mask):
        result = []
        for key in NAMES:
            err = errors[key][mask]
            evidence = scores[key][1][mask & covered]
            result.append(dict(id=key, mae=np.abs(err).mean(), rmse=rmse(err),
                               support=evidence.mean() if evidence.size else None))
        return result

    overall = summarize(np.ones(len(y), dtype=bool))
    for m in overall:
        m.update(name=NAMES[m["id"]], ci=None, delta=None)
        m.update(intervals.get(m["id"], {}))
    hist = e.history
    groups = []
    for key, label, mask in (
        ("cold", "No history", hist == 0),
        ("short", "1–30 ratings", (hist > 0) & (hist <= 30)),
        ("medium", "31–100 ratings", (hist > 30) & (hist <= 100)),
        ("long", "101+ ratings", hist > 100),
    ):
        groups.append(dict(id=key, label=label, ratings=int(mask.sum()),
                           users=int(np.unique(users[mask]).size),
                           covered=int(covered[mask].sum()), coverage=covered[mask].mean(),
                           extended=int((half_life[mask & covered] > 90).sum()),
                           models=summarize(mask)))
    i = np.flatnonzero(covered & (half_life == 365))[0]
    if titles[test.movie.iloc[i]] != "Godzilla (Gojira) (1954)":
        raise ValueError("The first 365-day case changed. Check the input and environment.")
    example = e.example(i, params["target"])
    example.update(actual=int(y[i]), selected=int(half_life[i]))
    return dict(
        dataset="MovieLens 1M", ratings=len(data), users=int(data.user.nunique()),
        split=dict(train=len(train), validation=len(val), test=len(test)),
        coverage=covered.mean(), covered=int(covered.sum()), testUsers=int(test.user.nunique()),
        validationCoverage=val_coverage, parameters=params, resamples=BOOTSTRAPS,
        models=overall, groups=groups, example=example,
        adaptive=dict(extended=int((half_life[covered] > 90).sum()),
                      below=int((support[covered] < params["target"]).sum()),
                      shortage=int((e.count[covered] < params["target"]).sum()),
                      days=list(HALF_LIVES),
                      counts=[int((half_life[covered] == h).sum()) for h in HALF_LIVES]),
    )


def rounded(value):
    if isinstance(value, dict):
        return {k: rounded(v) for k, v in value.items()}
    if isinstance(value, list):
        return [rounded(v) for v in value]
    return round(float(value), 8) if isinstance(value, (float, np.floating)) else value


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path, help="Official GroupLens ml-1m.zip")
    target = parser.add_mutually_exclusive_group()
    target.add_argument("--out", type=Path, help="Write the dashboard's benchmark JSON")
    target.add_argument("--check", type=Path, help="Compare with an existing benchmark JSON")
    args = parser.parse_args()
    summary = rounded(evaluate(*load(args.archive)))
    if args.check:
        if summary != json.loads(args.check.read_text(encoding="utf-8")):
            raise SystemExit("Metrics differ. Review tool versions and nearest-neighbor ties.")
        print("All reported metrics, intervals, counts and example weights reproduced.")
    else:
        report = json.dumps(summary, ensure_ascii=False, allow_nan=False, indent=2)
        if args.out:
            args.out.write_text(report + "\n", encoding="utf-8")
        else:
            print(report)
