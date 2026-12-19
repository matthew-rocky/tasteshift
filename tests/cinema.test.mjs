import test from 'node:test'
import assert from 'node:assert/strict'
import { audience, movies, profiles, updated } from '../cinema.js'
import { movies as previous } from '../catalog.js'
import { recommend } from '../engine.js'
import { discover } from '../discovery.js'

test('catalog preserves saved IDs and links only validated film data and artwork', () => {
  assert.match(updated, /^\d{4}-\d{2}-\d{2}$/)
  assert.ok(movies.length >= 1400)
  assert.ok(movies.filter(m=>m.year===2026).length>=100)
  assert.equal(new Set(movies.map(m=>m.id)).size,movies.length)
  assert.equal(new Set(movies.map(m=>m.tmdb)).size,movies.length)
  for(const m of previous) assert.equal(movies.find(f=>f.id===m.id).tmdb,m.tmdb)
  for(const m of movies) {
    assert.match(m.id,/^(?:\d{2}|t\d+)$/)
    assert.ok(Number.isInteger(m.tmdb) && m.tmdb>0 && m.title && m.plot)
    assert.match(m.imdbId,/^(?:tt\d+)?$/)
    assert.ok(m.tmdbScore>0 && m.tmdbScore<=10)
    assert.ok(!m.imdb || (m.imdb>=1 && m.imdb<=10))
    assert.ok(m.genres.length && m.genres.every(g=>/^[A-Za-z -]+$/.test(g)))
    assert.match(m.poster,/^\/[\w-]+\.(jpg|png)$/)
    assert.match(m.backdrop,/^(?:\/[\w-]+\.(jpg|png))?$/)
    if (m.release>'2023-10-12') assert.equal(m.mean,null,m.title)
  }
})

test('each aggregate maps to one valid title and a simulated day', () => {
  const mapped = new Set(movies.filter(m=>m.mean && m.count>=5).map(m=>m.id))
  assert.ok(mapped.size>=1000)
  assert.equal(audience.length,64)
  for(const group of audience) {
    const seen = new Set()
    for(const {id,rating,day} of group.ratings) {
      assert.ok(!seen.has(id) && mapped.has(id))
      assert.ok(day>=0 && day<=1095 && rating>=.5 && rating<=5)
      seen.add(id)
    }
  }
})

test('each profile gets recent films, both methods and a working historical timeline', () => {
  const leads = new Set()
  for(const p of profiles) {
    const {history,results,settings} = recommend(movies,{audience,profile:p.id,day:1082})
    const shelves = discover(results,history,'saatd',settings.day)
    assert.ok(shelves.featured.every(r=>r.movie.year>=2024 && r.movie.release<='2026-12-18'))
    assert.ok(shelves.featured.some(r=>r.movie.year===2026))
    assert.ok(shelves.picks.some(r=>r.content) && shelves.picks.some(r=>!r.content))
    for(const r of results) {
      for(const value of Object.values(r.models)) assert.ok(Number.isFinite(value.score))
    }
    if (p.id==='nova') assert.equal(shelves.anchor.tmdb,157336)
    leads.add(shelves.featured[0].movie.id)
  }
  assert.ok(leads.size>1)
  const early = recommend(movies,{audience,day:0})
  assert.ok(early.results.every(r=>r.movie.release<='2024-01-01'))
})
