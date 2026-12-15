# Reproducing the MovieLens 1M evaluation

The dashboard reads [a static benchmark summary](../data/benchmark.json). Its numbers describe a frozen test run on MovieLens 1M. Browsing the interactive demo never changes the benchmark.

## Run locally

1. Obtain the original [MovieLens 1M archive from GroupLens](https://grouplens.org/datasets/movielens/1m/) and review its README. Keep the archive outside this repository.
2. In a Python 3.12 virtual environment, run the following commands from the repository root. Replace the archive path with your own.

```sh
python -m pip install -r research/requirements.txt
python -m unittest discover -s research
python research/benchmark.py /path/to/ml-1m.zip --check data/benchmark.json
```

The unit tests run without the archive. The last command reruns the full experiment and compares every output field at eight decimal places. The scorer reads only ratings and movie titles into memory. Use `--out` instead of `--check` to write another JSON summary, or omit both to print it. No web server or database is needed. Full reproduction requires a few GB of available memory. Library versions and floating-point ties in nearest-neighbor selection can affect exact equality on other platforms.

## Protocol

- Sort observations by timestamp, then user and movie, keeping equal timestamps together at the 80% and 90% boundaries. Use 800,168 ratings for training, 100,020 for validation and 100,021 for testing. Choose settings by the lowest validation RMSE, then refit on training plus validation. Keep that snapshot fixed throughout testing.
- Center each user's ratings by their historical mean and fill missing coordinates with zero. For each viewer, search for up to 300 positively similar users by cosine similarity. Retain up to 50 who rated the target title. Age in days is the difference between the query timestamp and the neighbor's rating timestamp, divided by 86,400.
- Multiply similarity by a time weight, normalize across neighbors and add the weighted rating deviations to the viewer's mean. Clamp the result to 1–5 stars. With no usable neighbors or a weight sum at most 1e-14, use the movie mean, then the user mean, then the overall mean, in that order.
- Plain KNN uses a time weight of one. Exponential decay uses `2^(-age/h)` for h in 90, 365 or 1,095 days. Power decay uses `(1 + age/tau)^(-alpha)` for scales of 90 and 365 days and exponents of 0.75 and 1.5.
- Sparsity-Aware Adaptive Temporal Decay (SAATD) uses the shortest exponential half-life reaching the support target. Effective support is the reciprocal sum of squared normalized weights. It measures weight concentration and does not imply independent observations. Validation selected eight from 2, 3, 5 and 8. If no option qualifies, the evaluated rule uses 1,095 days. The alternative rule maximizing support in this case was proposed separately. The `fixed90` comparator isolates adjustment away from 90 days.
- MAE and RMSE include fallback predictions and weight each test rating equally. Coverage is the fraction of test predictions with neighbor evidence. Mean support excludes fallback cases and is null for cohorts with no eligible predictions. Cohort membership is determined by the viewer's rating count before testing.
- `delta` and `ci` describe SAATD MAE minus each comparator MAE, in stars. Positive differences favor the comparator. The 95% percentile intervals come from 10,000 paired resamples of test users, retaining all ratings per sampled viewer with seed 5170.
- The Godzilla (1954) example is the first test case that selected 365 days. Its summary lists normalized influence shares, in the same anonymous newest-to-oldest order across the three candidate half-lives. The 1,095-day alternative illustrates a counterfactual outcome. No neighbor identities, original neighbor ratings, timestamps or complete histories are exported.

## Interpretation and data use

Tuned power decay had the lowest test MAE on this split. SAATD improved over fixed 90-day decay, while all methods had identical coverage. The validation period had much lower coverage than the test period. A single split cannot establish performance in other periods. The study evaluates rating error, not top-list ranking quality.

The dataset remains with GroupLens. Its archive README permits research use subject to attribution and other conditions. Separate permission is required for redistribution and prior permission is required for commercial or revenue-bearing use. See the original terms for details. No endorsement by GroupLens or the University of Minnesota is implied.

F. Maxwell Harper and Joseph A. Konstan (2015). [The MovieLens Datasets: History and Context](https://doi.org/10.1145/2827872). *ACM Transactions on Interactive Intelligent Systems*, 5(4), Article 19.

## Interactive audience

[The browser's audience](../data/audience.json) uses 51,795 ratings for the 24 catalog films from 5,914 MovieLens 1M viewers. Each film's count and mean include **all** original ratings for that title. The film keys, original movie IDs, titles, years and genre tags come from the MovieLens catalog. English articles are moved to the beginning of display titles.

Run this check with the same original archive and environment as above. Use `--out` with a new path to regenerate the file.

```sh
python research/audience.py /path/to/ml-1m.zip --check data/audience.json
```

The audience generator uses an eight-band chronological grouping and balanced principal-component splits to produce cohorts whose members have related rating patterns.

1. Order viewers by the mean submission time of their selected ratings. Divide the result into eight equally sized bands, subject to integer rounding.
2. Center each viewer's ratings by their own mean on the 24-title subset and fill missing positions with zero. In each band, project onto its first principal component and split at the median rank. Repeat inside each new group for a total of four levels, giving 128 groups of 46–47 people.
3. For every group and title, keep the group's mean star rating only if five or more members rated the film. The export has 2,812 usable cohort-film pairs. The browser treats each retained mean as one observation. All cohort IDs are local labels. No individual histories, viewer IDs or raw timestamps are included.
4. Order the retained observations by their mean submission times. The earliest quarter initializes day 0. The remaining ranks map linearly to relative demo days through 1,095. This spreads dense bursts of activity across the slider while keeping chronological order and ties.

The interactive timeline illustrates changing weight and support for fictional profiles. Its clock does not represent calendar days in the original study. Cohorts are formed using the entire period before playback, so this is a retrospective simulation. The browser's neighbors represent groups of people. These predictions differ from the user-level, strictly chronological benchmark above. The aggregate film means are for reference and cannot be used to evaluate held-out predictions.
