# TasteShift

[Open the cinema](https://matthew-rocky.github.io/tasteshift/) · [Research report](Time-Aware%20Collaborative%20Filtering.pdf) · Matthew Rocky and Keagan Jenson, University of Ottawa

TasteShift lets you explore how recommendations change when your taste shifts. Pick one of four fictional profiles, rate a film, then use the timeline to compare your picks on different dates. There is no video playback or account requirement.

## Explore the demo

1. Open **Nova** and choose **Why this pick?** on a recent release. The explanation shows which previously liked title shares its genres, when there is a positive match.
2. Search for **Interstellar** and open **Model lab**. Compare the four predictions and expand the contribution table to see the age and weight of each group.
3. Set **Timeline** to an earlier date. Movies released after the selected date disappear. Your previous edits and the profile’s simulated history determine the recommendations.
4. Use **Browse all movies** to filter by genre or sort by year, popularity, predicted rating or title. Saved films and personal ratings stay in this browser under `tasteshift:movielens:v2`. Original film IDs are preserved.

## Where a score comes from

| Label | Interpretation |
| --- | --- |
| IMDb and TMDB | Public averages from the catalog snapshot. The IMDb link opens current ratings. |
| MovieLens | The MovieLens 32M title mean, doubled for a ten-point display. Only titles with at least five ratings and a release date within the observation window qualify. |
| Collaborative prediction | Similar viewer groups supply ratings to the four models. The selected film’s own profile rating is excluded. |
| Content match | With no usable viewer group, genre overlap with liked and disliked movies determines a shared estimate. The influence of each rating halves every year. The TMDB average contributes at most half a point on the ten-point display. |
| Your rating | Your 1–10 rating at the selected date. Undo removes the latest visible edit. |

The [ranking engine](engine.js) uses cosine similarity on mean-centered ratings. The [homepage](discovery.js) also considers the release year, interest in similar genres, popularity and variety. Top picks mix new content matches with collaborative predictions. Trending now reflects the latest TMDB popularity snapshot and excludes already featured movies. Switching the collaborative model leaves content estimates unchanged.

The demo uses 64 viewer groups derived from a selected subset of [MovieLens 32M](https://grouplens.org/datasets/movielens/32m/). The source ratings end on October 12, 2023. [The aggregation script](scripts/cohorts.py) divides viewers into four time bands and splits each band by centered rating preferences. Only group averages supported by five or more viewers are exported. Group dates are spread across a simulated timeline that starts in January 2024. The simulation uses the full sample and does not evaluate future prediction accuracy.

## Run and refresh

Use Node.js 22.12 or newer. No runtime packages are required.

```sh
npm start
npm test
npm run build
```

Open [the local preview](http://127.0.0.1:4173). The single-file build in `dist/index.html` embeds the catalog, viewer groups, benchmark, fonts and original artwork. Expanded artwork loads online. GitHub Pages serves the source modules directly.

[GitHub Actions](.github/workflows/catalog.yml) refreshes the catalog each Tuesday at 09:27 UTC and supports manual runs. The job selects recent, widely rated and popular releases, preserves previous IDs, checks the tests and build, then publishes the data. The core stays fixed across refreshes. No credentials are needed in the browser.

The movie metadata, cast, IMDb ratings, poster paths and popularity come from [Alan Vourc’h’s daily TMDB export](https://www.kaggle.com/datasets/alanvourch/tmdb-movies-daily-updates). [Asaniczka’s TMDB export](https://www.kaggle.com/datasets/asaniczka/tmdb-movies-dataset-2023-930k-movies) supplies additional still paths under [ODC-By](https://opendatacommons.org/licenses/by/1-0/). Missing stills are matched by TMDB ID using an optional server-side `TMDB_READ_TOKEN`, the [PosterFlix](https://posterflix.vercel.app/) index or the public TMDB preview. Where stills are unavailable, the viewer tries MetaHub and then the poster. Hamilton uses its [original Disney+ release](https://thewaltdisneycompany.com/news/hamilton-film-coming-exclusively-to-disney-beginning-july-3/).

[MovieLens usage conditions](https://files.grouplens.org/datasets/movielens/ml-32m-README.html) apply to the 32M data and transformed summaries, including the attribution and noncommercial research conditions. F. Maxwell Harper and Joseph A. Konstan (2015), [The MovieLens Datasets](https://doi.org/10.1145/2827872). The workflow verifies both input files against the GroupLens checksums before processing the mirror. No individual viewer history is published.

## Original MovieLens 1M benchmark

The **Research** tab and report preserve the original chronological experiment. The 24-title demo remains as a regression fixture in `catalog.js` and `data/audience.json`. The live catalog loads through `cinema.js`.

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

See [the original film credits](FILMS.md) for the first 24 films. The expanded catalog links to each title’s sources in the film panel. This product uses the TMDB API but is not endorsed or certified by TMDB. All film and artwork rights remain with their respective owners. Before public distribution, check the applicable permissions for images and ratings, including the [IMDb terms](https://www.imdb.com/conditions/) and [TMDB attribution requirements](https://developer.themoviedb.org/docs/faq).

The avatars and cinema backgrounds are AI-generated illustrations. The repository includes licenses for [DM Sans](assets/fonts/DM-LICENSE.txt), [Playfair Display](assets/fonts/Display-LICENSE.txt) and [Lucide icons](assets/LUCIDE-LICENSE.txt). MovieLens 1M is provided by [GroupLens](https://grouplens.org/datasets/movielens/1m/).
