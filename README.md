# TasteShift

How much should a movie rating from three years ago matter today? TasteShift lets you change the age of the evidence behind a recommendation and see which movies move up the list.

The interactive cinema adapts M3CK’s dark palette, gold accents, profile picker and classic and holiday themes for a standalone recommendation demo. All four viewers, 24 movies and 160 simulated neighbors are fictional. The **Research** tab presents a separate, reproducible study on MovieLens 1M.

## Try it locally

Use Node.js 20 or later. The web app has no package dependencies.

```sh
npm start
```

Open [http://127.0.0.1:4173](http://127.0.0.1:4173). Run `npm test` for the scoring and timeline tests.

1. Pick **Nova** and open **Why this pick?** on *Island Express*. Compare the four predicted ratings. Give the film a rating to update the other recommendations.
2. Drag the **Timeline** back to 2024. Predictions use only evidence available at the selected date. Edits to the same movie can coexist on different dates.
3. Open **Model lab** and adjust the maximum number of neighbors or the support target. Expand the contribution table to trace the predicted score back to each viewer.
4. In **Research**, compare users with sparse and extensive histories. Switch between 90, 365 and 1,095 days for the *Godzilla* (1954) case to see why the adaptive model chose 365 days.

## Publish a portfolio demo

Run `npm run build`. The output is a self-contained `dist/index.html` with the JavaScript, styles, fonts, artwork and benchmark summary embedded. Open it directly in a browser, or publish the contents of `dist/` on a static host. It works from a subdirectory such as `/tasteshift/`. Link to `#research` to open the benchmark directly.

The profile picker selects a demo persona. Visitors need no accounts, API keys or media server. Ratings, saved titles and the theme stay in the current browser under `tasteshift:cinema:v1`. All profiles are accessible to anyone using that browser. The app works in memory if browser storage is unavailable. It contains no household records, private photos, streaming files or raw MovieLens data.

## How it works

[The browser engine](engine.js) ranks unseen movies by predicted stars. It uses cosine similarity on mean-centered ratings to select neighbors, then applies one of four weighting rules to the same evidence. A viewer’s own rating of the target movie is excluded when predicting that score.

| Model | How it weights rating age |
| --- | --- |
| Standard KNN | Uses similarity alone |
| Exponential decay | Halves the weight at a fixed interval |
| Power decay | Reduces weight according to a time scale and exponent |
| SAATD | Tries progressively longer half-lives until it reaches the effective support target |

**Sparsity-Aware Adaptive Temporal Decay (SAATD)** measures effective support as the reciprocal of the sum of squared normalized weights. A single dominant neighbor gives support near one. Eight equally weighted neighbors give support of eight. When no half-life reaches the target, the evaluated rule uses 1,095 days. The optional experimental rule in Model lab chooses the candidate with the greatest support instead.

## What the study found

On 100,021 held-out MovieLens ratings, tuned power decay had the lowest mean absolute error (0.73784 stars). SAATD improved on fixed 90-day decay (0.73908 versus 0.74005) but trailed both tuned fixed methods. All methods used neighbor evidence for 94.66% of test ratings. This experiment measured rating error on a chronological split. It did not evaluate the quality of the ranked movie lists.

The interactive settings affect only the fictional demo. [Reproduction instructions](research/README.md) cover the Python evaluation, dataset attribution, chronological split, paired bootstrap and checks against [the saved aggregate results](data/benchmark.json).

## Credits

The fictional film stills, avatars and cinema backgrounds are AI-generated illustrations. The repository includes licenses for [DM Sans](assets/fonts/DM-LICENSE.txt), [Playfair Display](assets/fonts/Display-LICENSE.txt) and [Lucide icons](assets/LUCIDE-LICENSE.txt). MovieLens 1M is provided by [GroupLens](https://grouplens.org/datasets/movielens/1m/).
