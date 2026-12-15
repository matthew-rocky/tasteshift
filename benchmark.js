// The published experiment and the fictional profile simulator are independent.
// All values below come from the research bundle, never from a local profile.
const whole = n => n.toLocaleString('en-US');
const percent = n => (n * 100).toFixed(2) + '%';
const precise = n => n.toFixed(5);

function modelTable(data, group) {
  const best = key => Math.min(...group.models.map(m => m[key]));
  const cell = (m, key) => {
    const highlight = group.covered && m[key] === best(key);
    return highlight ? `<strong>${precise(m[key])}<span class="bm-sr">, lowest</span></strong>` : precise(m[key]);
  };
  const names = new Map(data.models.map(m => [m.id, m.name]));
  return `
    <table class="bm-table">
      <caption class="bm-sr">Errors and mean effective support for ${group.label}</caption>
      <thead><tr>
        <th scope="col">Model</th>
        <th scope="col"><abbr title="Mean absolute error">MAE</abbr></th>
        <th scope="col"><abbr title="Root mean squared error">RMSE</abbr></th>
        <th scope="col">Support</th>
      </tr></thead>
      <tbody>${group.models.map(m => `
        <tr>
          <th scope="row">${names.get(m.id)}</th>
          <td>${cell(m,'mae')}</td>
          <td>${cell(m,'rmse')}</td>
          <td>${m.support == null ? '—' : m.support.toFixed(2)}</td>
        </tr>`).join('')}
      </tbody>
    </table>
    <p class="bm-note">${group.covered
      ? 'Gold marks the lowest error in each column. The 90-day baseline isolates the effect of adaptation.'
      : 'With no earlier ratings, every model used the same historical averages.'}</p>`;
}

function coverage(group) {
  const {ratings, covered, users, extended} = group;
  const frequency = extended / (covered || 1);
  return `
    <h3>Neighbor coverage</h3>
    <div class="bm-big">${percent(group.coverage)}</div>
    <div class="bm-meter"><div style="width:${group.coverage * 100}%"></div></div>
    <p>Similar viewers helped predict ${whole(covered)} of ${whole(ratings)} ratings across ${whole(users)} test users.</p>
    <p class="bm-aside-text">${covered
      ? `SAATD extended the half-life beyond 90 days for <strong>${percent(frequency)}</strong> of these predictions.`
      : 'SAATD needs at least one eligible neighbor to adjust a prediction.'}</p>`;
}

function weightChart(example) {
  // All three views share a fixed 0–30% (or higher for new data) baseline.
  const maxWeight = Math.max(...example.trials.flatMap(t => t.weights));
  const ceiling = Math.ceil(10 * maxWeight) / 10;
  return `
    <div class="bm-chart">
      <h3>Each neighbor’s influence</h3>
      <div class="bm-bars" aria-label="Neighbor weights from newest to oldest" role="list">
        ${Array.from({length:example.neighbors}, () => `<div class="bm-bar" role="listitem">
          <div><span></span></div>
        </div>`).join('')}
      </div>
      <div class="bm-order"><span>Newest rating</span><span>Oldest rating</span></div>
    </div>
    <div class="bm-case-result" data-ceiling="${ceiling}" role="status"></div>`;
}

function selectTrial(panel, example, trial) {
  panel.querySelectorAll('[data-days]').forEach(el => {
    el.setAttribute('aria-pressed', String(Number(el.dataset.days) === trial.days));
  });
  const result = panel.querySelector('.bm-case-result');
  panel.querySelectorAll('.bm-bar').forEach((el,i) => {
    const weight = trial.weights[i];
    el.firstElementChild.style.setProperty('--weight', (weight / Number(result.dataset.ceiling) * 100) + '%');
    el.querySelector('span').textContent = (weight * 100).toFixed(1) + '%';
    el.setAttribute('aria-label', `Neighbor ${i + 1}, ${percent(weight)}`);
  });
  const chosen = example.selected;
  const explanation = trial.days === chosen
    ? `SAATD chose ${whole(chosen)} days, the first half-life to reach the support target of ${example.target}.`
    : trial.support < example.target
      ? `Support falls short of ${example.target}, so SAATD tries a longer half-life.`
      : `Support already reached ${example.target} at ${whole(chosen)} days, so SAATD stopped there.`;
  result.innerHTML = `
    <div class="bm-trial-stats">
      <div>Effective support<strong>${trial.support.toFixed(2)}</strong></div>
      <div>Predicted stars<strong>${trial.prediction.toFixed(2)}</strong></div>
      <div>Actual stars<strong>${example.actual.toFixed(2)}</strong></div>
    </div>
    <p>${explanation}</p>`;
}

function notes(data) {
  const {split, parameters:p, adaptive:a} = data;
  const power = data.models.find(m => m.id === 'power');
  return `
    <details class="bm-notes">
      <summary>Method and limitations</summary>
      <div>
        <h3>Time split</h3>
        <p>We sorted ${whole(data.ratings)} ratings from ${whole(data.users)} users by time. We trained on ${whole(split.train)}, tuned parameters on ${whole(split.validation)} and tested on the final ${whole(split.test)}. We refit on training and validation together and froze that history throughout testing.</p>
        <h3>Model settings</h3>
        <p>All four models selected up to ${p.k} neighbors from the ${p.candidates} nearest users with positive similarity. Only the weights changed. Exponential decay used a ${p.halfLife}-day half-life. Power decay used a ${p.tau}-day time scale and an exponent of ${p.alpha}. Fixed 90 days is an extra baseline for measuring the effect of adaptation.</p>
        <h3>What the numbers mean</h3>
        <p>Mean absolute error (MAE) and root mean squared error (RMSE) measure prediction error in stars, including fallback predictions. Support averages the effective number of contributing neighbors across covered predictions only. Concentrating weight on fewer ratings reduces support.</p>
        <h3>Adaptive decay</h3>
        <p>Sparsity-Aware Adaptive Temporal Decay (SAATD) chose the shortest half-life that reached ${p.target} effective neighbors. If none qualified, it used ${whole(a.days.at(-1))} days. Of ${whole(a.extended)} extensions, ${whole(a.below)} still missed the target. In ${whole(a.shortage)} of those cases, fewer than ${p.target} neighbors were available.</p>
        <h3>Uncertainty</h3>
        <p>Across the full test set, SAATD’s MAE exceeded power decay’s by ${precise(power.delta)} stars. The paired 95% confidence interval was ${precise(power.ci[0])} to ${precise(power.ci[1])} stars across ${whole(data.resamples)} bootstrap samples of users, keeping each user’s ratings together.</p>
        <h3>Limits</h3>
        <p>Coverage changed from ${percent(data.validationCoverage)} in validation to ${percent(data.coverage)} in testing. This experiment uses one chronological split. The results do not establish how these models will perform on other datasets or in future periods.</p>
      </div>
    </details>`;
}

/** Render the self-contained research view. Replacing the view removes its listeners. */
export function mountBenchmark(root, data) {
  const {example, adaptive, split} = data;
  const all = {id:'all', label:'All viewers', ratings:split.test, covered:data.covered,
    coverage:data.coverage, users:data.testUsers, models:data.models, extended:adaptive.extended};
  const groups = [all, ...data.groups];
  const baseline = data.models.find(m => m.id === 'power');
  root.innerHTML = `
    <div class="bm-page">
      <header class="bm-intro">
        <h1>${data.dataset}</h1>
        <p>On ${whole(split.test)} test ratings, power decay had the lowest mean absolute error. SAATD’s average absolute error was about ${precise(baseline.delta)} stars higher.</p>
      </header>
      <section aria-label="Benchmark results">
        <div class="bm-heading">
          <h2>Model comparison</h2>
          <label class="bm-filter">Prior ratings
            <select>${groups.map((g,i) => `<option value="${i}">${g.label}</option>`).join('')}</select>
          </label>
        </div>
        <div class="bm-results" aria-live="polite" aria-atomic="true">
          <div class="bm-card bm-data"></div>
          <div class="bm-card bm-coverage"></div>
        </div>
      </section>
      <section class="bm-card bm-case" aria-label="Worked example">
        <div class="bm-case-copy">
          <h2>${example.title}</h2>
          <p>A viewer had rated ${example.history} films. See how a longer half-life changes the influence of the same ${example.neighbors} neighbors on this prediction.</p>
          <div class="bm-options" role="group" aria-label="Half-life in days">
            ${example.trials.map(t => `<button type="button" data-days="${t.days}">${whole(t.days)} days</button>`).join('')}
          </div>
        </div>
        ${weightChart(example)}
      </section>
      ${notes(data)}
      <footer class="bm-source">
        <span>Data from <a href="https://grouplens.org/datasets/movielens/1m/" rel="noopener noreferrer" target="_blank">GroupLens · MovieLens 1M</a>.</span>
        <span>Harper &amp; Konstan (2015). <a href="https://doi.org/10.1145/2827872" rel="noopener noreferrer" target="_blank">The MovieLens Datasets: History and Context</a>.</span>
      </footer>
    </div>`;
  const page = root.querySelector('.bm-page');
  const select = page.querySelector('select');
  const renderGroup = () => {
    const selected = groups[Number(select.value)];
    page.querySelector('.bm-data').innerHTML = modelTable(data, selected);
    page.querySelector('.bm-coverage').innerHTML = coverage(selected);
  };
  select.addEventListener('change', renderGroup);
  renderGroup();
  const panel = page.querySelector('.bm-case');
  panel.querySelectorAll('[data-days]').forEach((button,i) => {
    button.addEventListener('click', () => selectTrial(panel, example, example.trials[i]));
  });
  selectTrial(panel, example, example.trials.find(t => t.days === example.selected));
}
