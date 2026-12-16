# TasteShift

How much should a movie rating from three years ago matter today? TasteShift lets you change the age of the evidence behind a recommendation and see which movies move up the list.

The interactive cinema adapts M3CK’s dark palette, gold accents, profile picker and classic and holiday themes. Explore 24 real MovieLens titles through four fictional profiles. Every poster opens a research panel with ratings and an explanation of the recommendation. No movies are hosted or played.

**[Read the research report (PDF, 8 pages)](Report.pdf)** · Matthew Rocky and Keagan Jenson, University of Ottawa

## What the ratings mean

| Label | Source | Changes when you rate a film? |
| --- | --- | --- |
| IMDb | Published IMDb score recorded December 15, 2026. Follow the link in the panel for the current score. | No |
| MovieLens | Mean of all MovieLens 1M ratings for that title, doubled from the original five-star scale and rounded to one decimal | No |
| Your rating | Your own 1–10 score in the current profile and timeline | Yes |
| Predictions | Four models comparing the selected profile with groups of similar MovieLens viewers | Other films update. The model excludes the selected film’s own rating when predicting it. |

For example, *The Matrix* has 2,590 ratings in MovieLens 1M. Their mean of 4.31583 stars displays as 8.6/10. The interactive models use grouped rating histories. IMDb scores and the overall MovieLens means are display references only. The **Research** tab retains the original user-level MovieLens 1M experiment and its five-star units.

## Try it locally

Use Node.js 20.10 or later and a modern browser. The web app has no package dependencies.

```sh
npm start
```

Open [http://127.0.0.1:4173](http://127.0.0.1:4173). Run `npm test` for the scoring and timeline tests.

1. Pick **Nova** and open **Why this pick?** on *Raiders of the Lost Ark*. Compare the four predictions, then choose a score from 1 to 10. Return to **Browse movies** to see your rating on the poster.
2. Drag the **Timeline** back to 2024. The dates represent a simulated clock for exploring relative age. Edits to the same movie can coexist on different dates.
3. Open **Model lab** and adjust the maximum number of groups or the support target. Expand the contribution table to trace the predicted score back to each group.
4. In **Research**, compare users with sparse and extensive histories. Switch between 90, 365 and 1,095 days for the *Godzilla* (1954) case to see why the adaptive model chose 365 days.

## Build the offline demo

Run `npm run build`. The output is a self-contained `dist/index.html` with the JavaScript, styles, fonts, artwork and benchmark summary embedded. Open it directly in a browser, or publish the contents of `dist/` on a static host. It works from a subdirectory such as `/tasteshift/`. Link to `#research` to open the benchmark directly.

Visitors need no accounts, API keys or media server. Ratings, saved titles and the theme stay in the current browser under `tasteshift:movielens:v2`. This separate key prevents the earlier fictional catalog’s ratings from appearing on unrelated real films. All four demo profiles are accessible to anyone using that browser. The app works in memory if browser storage is unavailable. It contains no household records, private photos, streaming files or individual MovieLens histories.

## How it works

[The browser engine](engine.js) ranks unseen films using 128 viewer groups derived from 51,795 MovieLens ratings by 5,914 people. Each group contributes a mean for a film only when at least five members rated it. Group timestamps are ordered and spread over the simulated timeline. The group construction uses the full period, so this interactive replay is illustrative and unsuitable for evaluating future predictions.

The browser uses cosine similarity on mean-centered ratings to select neighboring groups, then applies one of four weighting rules to the same evidence. Personal ratings are halved internally. The models retain the study's 1–5 prediction bounds, displayed as 2–10.

| Model | How it weights rating age |
| --- | --- |
| Standard KNN | Uses similarity alone |
| Exponential decay | Halves the weight at a fixed interval |
| Power decay | Reduces weight according to a time scale and exponent |
| SAATD | Tries progressively longer half-lives until it reaches the effective support target |

**Sparsity-Aware Adaptive Temporal Decay (SAATD)** measures effective support as the reciprocal of the sum of squared normalized weights. A single dominant neighbor gives support near one. Eight equally weighted neighbors give support of eight. When no half-life reaches the target, the evaluated rule uses 1,095 days. The optional experimental rule in Model lab chooses the candidate with the greatest support instead.

## What the study found

On 100,021 held-out MovieLens ratings, tuned power decay had the lowest mean absolute error (0.73784 stars). SAATD improved on fixed 90-day decay (0.73908 versus 0.74005) but trailed both tuned fixed methods. All methods used neighbor evidence for 94.66% of test ratings. This experiment measured rating error on a chronological split. It did not evaluate the quality of the ranked movie lists.

The interactive settings leave the study unchanged. [Reproduction instructions](research/README.md) cover cohort generation, the Python evaluation, dataset attribution, chronological split, paired bootstrap and checks against [the saved aggregate results](data/benchmark.json).

## Credits

See [film credits](FILMS.md) for each IMDb title and the TMDB sources for posters and stills. This product uses the TMDB API but is not endorsed or certified by TMDB. All film and artwork rights remain with their respective owners. Before public distribution, check the applicable permissions for images and ratings, including the [IMDb terms](https://www.imdb.com/conditions/) and [TMDB attribution requirements](https://developer.themoviedb.org/docs/faq).

The avatars and cinema backgrounds are AI-generated illustrations. The repository includes licenses for [DM Sans](assets/fonts/DM-LICENSE.txt), [Playfair Display](assets/fonts/Display-LICENSE.txt) and [Lucide icons](assets/LUCIDE-LICENSE.txt). MovieLens 1M is provided by [GroupLens](https://grouplens.org/datasets/movielens/1m/).
