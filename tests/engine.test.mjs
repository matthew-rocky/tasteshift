import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { recommend, scoreEvidence, DEFAULTS } from '../engine.js'
import { movies as catalog, profiles as personas } from '../catalog.js'

const data = JSON.parse(readFileSync(new URL('../data/audience.json', import.meta.url), 'utf8'))
const { audience } = data
const movies = catalog
const profiles = ['nova', 'atlas', 'iris', 'echo']
const close = (actual, expected, tolerance = 1e-10) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} ≠ ${expected}`)
const example = [
  { id: 'older', rating: 3, mean: 3.6, similarity: 0.8, age: 360 },
  { id: 'newer', rating: 4, mean: 3.2, similarity: 0.2, age: 0 }
]

test('time functions and weighted deviations reproduce the two-neighbor counterexample', () => {
  const { knn, exponential, power, saatd } = scoreEvidence(example, 3.5, 3, {
    halfLife: 180, tau: 180, alpha: 1, eta: 2
  })
  close(knn.score, 3.5 + 0.8 * -0.6 + 0.2 * 0.8)
  close(exponential.support, 2)
  close(exponential.score, 3.6)
  close(power.weights.find(w => w.id === 'older').weight, 4 / 7)
  close(power.score, 3.5 + (4 * -0.6 + 3 * 0.8) / 7)
  assert.deepEqual(saatd.steps.map(step => step.halfLife), [90, 365, 1095])
  assert.deepEqual(saatd.steps.map(step => step.support.toFixed(3)), ['1.471', '1.795', '1.572'])
  assert.equal(saatd.halfLife, 1095)
  close(saatd.score, 3.23, 0.005)
  const revised = scoreEvidence(example, 3.5, 3, { revised: true, eta: 2 }).saatd
  assert.equal(revised.halfLife, 365)
  close(revised.score, 3.36, 0.005)
  assert.ok(revised.support > saatd.support)
})

test('SAATD stops at the first supported half-life and breaks revised ties toward 90 days', () => {
  assert.equal(scoreEvidence(example, 3.5, 3, { eta: 1.4 }).saatd.halfLife, 90)
  assert.equal(scoreEvidence(example, 3.5, 3, { eta: 1.5 }).saatd.halfLife, 365)
  const equal = example.map(row => ({ ...row, age: 0, similarity: 0.25 }))
  assert.equal(scoreEvidence(equal, 3, 3, { eta: 2 }).saatd.halfLife, 90)
  assert.equal(scoreEvidence(equal, 3, 3, { eta: 3, revised: true }).saatd.halfLife, 90)
})

test('adding the same age to every rating preserves normalized exponential weights but changes power decay', () => {
  const before = scoreEvidence(example, 3.5, 3)
  const after = scoreEvidence(example.map(row => ({ ...row, age: row.age + 210 })), 3.5, 3)
  for (const model of ['knn', 'exponential', 'saatd']) {
    close(before[model].score, after[model].score)
    close(before[model].support, after[model].support)
  }
  assert.notEqual(before.power.score, after.power.score)
})

test('empty evidence, numerical fallback, and one-neighbor clipping are explicit', () => {
  for (const model of Object.values(scoreEvidence([], 2, 3.4))) {
    assert.equal(model.score, 3.4)
    assert.equal(model.count, 0)
    assert.equal(model.support, 0)
    assert.equal(model.fallback, true)
    assert.deepEqual(model.weights, [])
  }
  const ancient = [{ ...example[0], age: 100000 }]
  assert.ok(scoreEvidence(ancient, 2, 3.4).exponential.fallback)
  for (const [base, neighbor, expected] of [[4.9, example[1], 5], [1.2, example[0], 1]]) {
    for (const model of Object.values(scoreEvidence([neighbor], base, 3.4))) {
      assert.equal(model.score, expected)
      close(model.support, 1)
      assert.equal(model.weights[0].weight, 1)
    }
  }
})

test('all four methods see the same positive neighbors and explain their predictions', () => {
  for (const profile of profiles) {
    for (const day of [0, 542, 1095]) {
      const { history, results } = recommend(movies, { audience, profile, day, k: 12 })
      assert.ok(history.every(row => row.day <= day))
      assert.ok(results.filter(row => row.rating === null).length >= 11)
      for (const { models } of results) {
        const ids = model => model.weights.map(row => row.id).sort()
        for (const model of Object.values(models)) {
          assert.deepEqual(ids(model), ids(models.knn))
          assert.ok(model.count <= 12 && model.count === model.weights.length)
          assert.ok(model.score >= 1 && model.score <= 5)
          if (model.fallback) continue
          assert.ok(model.support >= 1 - 1e-9 && model.support <= model.count + 1e-9)
          assert.ok(model.weights.every(w => w.age >= 0 && w.similarity > 0 && w.weight > 0))
          close(model.weights.reduce((s, w) => s + w.weight, 0), 1)
          close(model.support, 1 / model.weights.reduce((s, w) => s + w.weight ** 2, 0))
          const raw = model.weights.reduce((s, w) => s + w.contribution, model.base)
          close(model.score, Math.min(5, Math.max(1, raw)))
        }
      }
    }
  }
})

test('custom ratings are local, respect cutoffs, and cannot predict themselves', () => {
  const initial = recommend(movies, { audience, day: 500 })
  const id = initial.results.find(r => r.rating === null).movie.id
  const ratings = { [id]: { day: 501, rating: 1 } }
  assert.deepEqual(recommend(movies, { audience, day: 500, ratings }), initial)
  const { results, history } = recommend(movies, { audience, day: 501, ratings })
  assert.equal(history[0].movie.id, id)
  assert.equal(history[0].custom, true)
  const changes = recommend(movies, { audience, day: 501, ratings: { [id]: 5 } }).results
  const prediction = list => list.find(row => row.movie.id === id).models
  assert.deepEqual(prediction(changes), prediction(results))
  assert.ok(changes.some((row, i) => row.models.saatd.score !== results[i].models.saatd.score))
  assert.deepEqual(recommend(movies, { audience, day: 500 }), initial)
})

test('profile changes alter rankings, and recommendation results are repeatable', () => {
  const ranking = profile => recommend(movies, { audience, profile }).results
    .filter(r => r.rating === null)
    .sort((a, b) => b.models.saatd.score - a.models.saatd.score)
    .map(r => r.movie.id).join()
  assert.equal(new Set(profiles.map(ranking)).size, profiles.length)
  const initial = recommend(movies, { audience })
  assert.deepEqual(initial.settings, DEFAULTS)
  assert.deepEqual(initial, recommend(movies, { audience }))
  const reranked = recommend([...movies].reverse(), { audience }).results.reverse()
  assert.deepEqual(initial.results, reranked)
  assert.equal(new Set(initial.results.map(r => r.models.saatd.halfLife)).size, 3)
  const revised = recommend(movies, { audience, revised: true }).results
  for (const [i, row] of initial.results.entries()) {
    assert.ok(revised[i].models.saatd.support >= row.models.saatd.support - 1e-10)
  }
})

test('empty and single-film catalogs work without a usable user vector', () => {
  assert.deepEqual(recommend([]).results, [])
  const { results } = recommend([movies[0]], { profile: 'unknown', k: NaN })
  for (const model of Object.values(results[0].models)) {
    assert.ok(model.fallback)
    assert.ok(model.score >= 1 && model.score <= 5)
  }
})

test('the demo catalog offers relevant discoveries and shows all three decision paths', () => {
  const decisions = new Set()
  for (const { id, taste } of personas) {
    const { results } = recommend(catalog, { audience, profile: id })
    const unseen = results.filter(row => row.rating === null)
    assert.ok(unseen.length >= 11)
    for (const genre of taste.split(' & ')) {
      assert.ok(unseen.some(row => row.movie.genre === genre))
    }
    for (const row of unseen) decisions.add(row.models.saatd.halfLife)
    const ranking = key => [...unseen].sort((a, b) => b.models[key].score - a.models[key].score)
      .map(row => row.movie.id)
    assert.notDeepEqual(ranking('saatd'), ranking('knn'))
  }
  assert.deepEqual(decisions, new Set([90, 365, 1095]))
})

test('timeline preserves edits to the same title even when entered out of order', () => {
  const id = '15'
  const edits = [{day:954,rating:4}, {day:30,rating:1}, {day:30,rating:3}, {day:602,rating:2}]
  const at = day => recommend(catalog, { audience, day, ratings: { [id]: edits } })
    .history.find(e => e.movie.id === id && e.custom)?.rating
  assert.equal(at(29), undefined)
  assert.equal(at(30), 3)
  assert.equal(at(601), 3)
  assert.equal(at(602), 2)
  assert.equal(at(1095), 4)
})

test('the engine uses MovieLens cohort cells available by the selected day', () => {
  assert.equal(audience.length, data.clusters)
  assert.deepEqual(catalog.map(m => m.id), data.movies.map(m => m.id))
  assert.ok(data.minCell >= 5)
  const cells = new Map(audience.map(row => [row.id, new Map(row.ratings.map(e => [e.id, e]))]))
  for (const day of [0, 365, 1095]) {
    const { results } = recommend(movies, { audience, day })
    assert.ok(results.some(row => !row.models.saatd.fallback))
    for (const { movie, models } of results) {
      for (const row of models.saatd.weights) {
        assert.match(row.id, /^C\d+$/)
        const cell = cells.get(row.id).get(movie.id)
        assert.equal(row.age, day - cell.day)
        assert.equal(row.rating, cell.rating)
      }
    }
    const asOf = audience.map(c => ({ id: c.id, ratings: c.ratings.filter(r => r.day <= day) }))
    assert.deepEqual(recommend(movies, { audience: asOf, day }).results, results)
  }
})

test('half-star edits work, invalid scores are ignored, and predictions stay in [1, 5]', () => {
  const ratings = Object.fromEntries(movies.map(m => [m.id, 0.5]))
  for (const source of [undefined, [], audience]) {
    const { history, results } = recommend(movies, { audience: source, ratings })
    assert.equal(history.length, movies.length)
    assert.ok(history.every(row => row.custom && row.rating === 0.5))
    for (const { models } of results) {
      for (const m of Object.values(models)) {
        assert.equal(m.fallback, true)
        assert.ok(m.score >= 1 && m.score <= 5)
      }
    }
  }
  for (const invalid of [0, 0.49, 5.5, 'bad', NaN]) {
    const { history } = recommend(movies, { ratings: { '01': invalid } })
    assert.ok(history.every(row => !row.custom))
  }
})
