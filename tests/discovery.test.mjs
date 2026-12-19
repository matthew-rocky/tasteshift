import test from 'node:test'
import assert from 'node:assert/strict'
import { discover } from '../discovery.js'
import { recommend } from '../engine.js'

const day = 1082
const film = (id, year, genres, extra = {}) => ({
  id, title: id, year, release: String(year) + '-01-01', genre: genres[0], genres,
  votes: 900, tmdbScore: 7.2, popularity: 70, mean: year < 2024 ? 3.5 : null, ...extra
})
function result(movie, score = 4, other = score) {
  const fallback = !movie.mean
  return { movie, rating: null, content: fallback ? { score } : null,
    models: { saatd: { score, fallback }, knn: { score: other, fallback } } }
}
const list = (n, fn) => Array.from({ length: n }, (_, i) => fn(i))
const ids = rows => rows.map(r => r.movie.id)

test('featured films balance taste, year, length and public interest', () => {
  const interest = film('favorite', 2014, ['Sci-Fi', 'Adventure', 'Drama'])
  const match = film('space', 2026, ['Sci-Fi', 'Adventure'], { tmdbScore: 8.5 })
  const other = film('love', 2026, ['Romance'], { tmdbScore: 8.5 })
  const pool = [
    film('not released', 2026, ['Sci-Fi'], { release: '2026-12-19' }),
    film('few votes', 2026, match.genres, { votes: 2, tmdbScore: 10 }),
    film('very long title', 2026, match.genres, { title: 'x'.repeat(51) }),
    ...list(8, i => film('old' + i, 1990, match.genres, { tmdbScore: 10 })),
    ...list(6, i => film('earlier' + i, 2025, match.genres, { tmdbScore: 8.2 })),
    other, match, interest
  ].map(m => result(m))
  const feed = discover(pool, [{ movie: interest, day: 1080, rating: 5 }], 'saatd', day)
  assert.equal(feed.featured.length, 5)
  assert.equal(feed.featured[0].movie, match)
  assert.ok(feed.featured.every(r => r.movie.year >= 2024))
  assert.ok(feed.featured.filter(r => r.movie.year === 2026).length >= 2)
  assert.ok(!ids(feed.featured).includes('few votes'))
  assert.ok(!ids(feed.featured).includes('very long title'))
  assert.ok(!ids(feed.featured).includes('not released'))
  const romance = film('romance', 2000, ['Romance'])
  const shifted = discover(pool, [{ movie: romance, day, rating: 5 }], 'saatd', day)
  assert.equal(shifted.featured[0].movie, other)
})

test('shelves mix methods, keep their sort order and avoid reusing films', () => {
  const anchor = film('liked', 2011, ['Adventure'])
  const history = [
    { movie: film('too early', 2013, ['Drama']), rating: 5, day: 700 },
    { movie: film('disliked', 2025, ['Thriller']), rating: 1, day },
    { movie: anchor, rating: 4, day: 1050 }
  ]
  const pool = list(240, i => {
    const year = i < 40 ? 1998 : i < 100 ? 2010 : 2026
    return result(film('film' + i, year, i % 2 ? ['Adventure'] : ['Drama'], {
      popularity: 250 - i, release: year + '-02-' + String(i % 28 + 1).padStart(2, '0')
    }), 3 + i / 150, 5 - i / 150)
  })
  const snapshot = structuredClone(pool)
  const feed = discover(pool, history, 'saatd', day)
  assert.equal(feed.anchor, anchor)
  const rows = ['picks', 'trending', 'releases', 'related', 'classics']
  for (const key of rows) assert.equal(feed[key].length, 12, key)
  const all = [feed.featured, ...rows.map(key => feed[key])].flat()
  assert.equal(new Set(ids(all)).size, all.length)
  assert.equal(feed.picks.filter(r => r.content).length, 6)
  assert.equal(feed.picks.filter(r => !r.models.saatd.fallback).length, 6)
  assert.ok(feed.related.every(r => r.movie.genres.includes('Adventure')))
  assert.ok(feed.classics.every(r => r.movie.year < 2000))
  const ordered = (row, field) => row.every((r, i) => !i ||
    row[i - 1].movie[field] >= r.movie[field])
  assert.ok(ordered(feed.trending, 'popularity'))
  assert.ok(ordered(feed.releases, 'release'))
  assert.notDeepEqual(ids(feed.picks), ids(discover(pool, history, 'knn', day).picks))
  assert.deepEqual(snapshot, pool)
})

test('moving the clock removes future releases and likes and handles a sparse profile', () => {
  const movies = [
    film('first', 2024, ['Drama']),
    film('second', 2025, ['Drama']),
    film('third', 2026, ['Drama'])
  ]
  const { results, history } = recommend(movies, { day, ratings: { second: 5 } })
  const early = discover(results, history, 'saatd', 1)
  assert.equal(early.anchor, null)
  assert.deepEqual(early.related, [])
  assert.deepEqual(ids(early.featured), ['first'])
  const late = discover(results, history, 'saatd', day)
  assert.equal(late.anchor.id, 'second')
  for (const list of Object.values(late).filter(Array.isArray)) {
    assert.ok(!ids(list).includes('second'))
    assert.equal(new Set(ids(list)).size, list.length)
  }
  assert.deepEqual(discover([], [], 'saatd', day).featured, [])
})
