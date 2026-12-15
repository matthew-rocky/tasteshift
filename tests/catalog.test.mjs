import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { movies, audience } from '../catalog.js'
import { recommend } from '../engine.js'

const read = name => readFileSync(new URL('../' + name, import.meta.url))
test('each MovieLens title has one credited IMDb score, poster and film still', () => {
  const sources = read('FILMS.md').toString()
  assert.equal(movies.length,24)
  for(const field of ['movieId','id','imdbId','tmdb']) {
    assert.equal(new Set(movies.map(m=>m[field])).size,24)
  }
  assert.equal(movies.reduce((sum,m)=>sum+m.count,0),51795)
  for (const m of movies) {
    const row = sources.split('\n').find(line=>line.startsWith('| ' + m.movieId + ' | '))
    assert.ok(row?.includes(m.imdbId) && row.includes('/movie/'+m.tmdb+')'))
    assert.match(m.imdbId,/^tt[0-9]+$/)
    assert.ok(m.imdb>=1 && m.imdb<=10 && m.mean>=1 && m.mean<=5)
    for(const kind of ['posters','films']) {
      const bytes = read('assets/'+kind+'/'+m.id+'.webp')
      assert.equal(bytes.subarray(8,12).toString(),'WEBP')
      assert.ok(bytes.length>5000)
    }
  }
})

test('the MovieLens mean uses the full title total and rounds only after scaling', () => {
  const matrix=movies.find(m=>m.movieId===2571)
  assert.equal(matrix.count,2590)
  assert.equal((matrix.mean*2).toFixed(1),'8.6')
  assert.equal(matrix.imdbId,'tt0133093')
  const gojira=movies.find(m=>m.movieId===2363)
  assert.equal(gojira.count,301)
  assert.equal((gojira.mean*2).toFixed(1),'6.6')
})

test('external ratings never enter the model', () => {
  const changed=movies.map(m=>({...m,mean:1,imdb:2,count:10}))
  const predict = items => recommend(items,{audience}).results.map(r=>r.models)
  assert.deepEqual(predict(changed),predict(movies))
})
