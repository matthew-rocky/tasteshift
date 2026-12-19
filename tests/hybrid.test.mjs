import test from 'node:test'
import assert from 'node:assert/strict'
import { recommend, DEFAULTS, TODAY } from '../engine.js'

const film = (id, genres, release = '2024-01-01', extra = {}) => ({
  id, title: id, genres, genre: genres[0], release,
  year: Number(release.slice(0, 4)), mean: null, count: 0, ...extra
})
const liked = film('liked', ['Sci-Fi', 'Adventure'])
const disliked = film('disliked', ['Comedy'])
const space = film('space', ['Sci-Fi', 'Adventure'], '2026-01-01')
const comedy = film('comedy', ['Comedy'], '2026-01-01')
const catalog = [liked, disliked, space, comedy]

test('only released titles appear, and no pre-release rating can be used', () => {
  assert.equal(DEFAULTS.day, TODAY)
  assert.ok(TODAY >= 1082)
  const ratings = { space: [{ day: 730, rating: 4 }, { day: 732, rating: 1 }] }
  const asOf = day => recommend(catalog, { day, ratings })
  assert.deepEqual(asOf(730).results.map(r => r.movie.id), ['liked', 'disliked'])
  assert.deepEqual(asOf(731).results.map(r => r.movie.id), ['liked', 'disliked', 'space', 'comedy'])
  assert.deepEqual(asOf(731).history, [])
  assert.equal(asOf(732).history[0].rating, 1)
})

test('content picks reflect likes and dislikes and explain their strongest match', () => {
  const ratings = { liked: 5, disliked: 1 }
  const { results } = recommend(catalog, { ratings })
  const [,, a, b] = results
  assert.ok(a.content.score > b.content.score)
  assert.equal(a.content.because, liked)
  assert.deepEqual(a.content.genres, ['Sci-Fi', 'Adventure'])
  assert.equal(b.content.because, null)
  for (const model of Object.values(a.models)) {
    assert.equal(model.score, a.content.score)
    assert.equal(model.fallback, true)
    assert.equal(model.count, 0)
    assert.deepEqual(model.weights, [])
  }
  const swapped = recommend(catalog, { ratings: { liked: 1, disliked: 5 } }).results
  assert.ok(swapped[2].content.score < swapped[3].content.score)
})

test('a content estimate never reads its own rating, including on an otherwise empty profile', () => {
  const estimate = ratings => recommend(catalog, { ratings }).results[2].content
  for (const context of [{}, { liked: 5, disliked: 1 }]) {
    assert.deepEqual(estimate({ ...context, space: 5 }), estimate(context))
    assert.deepEqual(estimate({ ...context, space: 0.5 }), estimate(context))
  }
})

test('recent same-genre evidence wins, public score influence stays modest', () => {
  const older = film('older', ['Sci-Fi', 'Adventure'])
  const ratings = {
    older: { day: 0, rating: 1 },
    liked: { day: 800, rating: 5 }
  }
  const estimate = tmdbScore => recommend([older, liked, { ...space, tmdbScore }],
    { day: 800, ratings }).results[2].content
  assert.equal(estimate().because, liked)
  assert.ok(estimate(10).score > estimate().score)
  assert.ok(estimate(10).score - estimate(1).score <= 0.5)
  assert.deepEqual(estimate(0), estimate())
})

test('usable half-star cohort evidence takes precedence over a content match', () => {
  const ratings = { liked: 5, disliked: 1 }
  const audience = [{
    id: 'C001', ratings: [
      { id: 'liked', day: 0, rating: 5 },
      { id: 'disliked', day: 0, rating: 1 },
      { id: 'space', day: 801, rating: 0.5 }
    ]
  }]
  const at = day => recommend(catalog, { ratings, audience, day }).results[2]
  assert.ok(at(800).content)
  assert.equal(at(801).content, undefined)
  for (const model of Object.values(at(801).models)) {
    assert.equal(model.count, 1)
    assert.equal(model.fallback, false)
    assert.equal(model.weights[0].rating, 0.5)
  }
})

test('Nova discovers Interstellar at the same time even as new films are added', () => {
  const core = [film('interstellar', ['Sci-Fi'], '2014-11-07', { tmdb: 157336, mean: 4 })]
  const before = recommend(core, { day: 1049 })
  assert.deepEqual(before.history, [])
  const after = recommend(core, { day: 1050 })
  assert.equal(after.history[0].movie, core[0])
  assert.equal(after.history[0].rating, 5)
  assert.deepEqual(recommend([...core, ...catalog]).history, after.history)
  assert.equal(recommend([...core, ...catalog]).results[3].content.because, core[0])
  assert.ok(!recommend(core, { profile: 'iris' }).history.some(h => h.day === 1050))
})

test('releasing a film cannot retroactively change simulated viewing history', () => {
  const releases = [
    film('first', ['Sci-Fi'], '2023-11-07', { mean: 4 }),
    film('second', ['Sci-Fi'], '2026-07-01', { mean: 3 })
  ]
  const earlier = recommend(releases, { day: 830 })
  const later = recommend(releases, { day: 1000 })
  assert.deepEqual(later.history.filter(row => row.day <= 830), earlier.history)
})
