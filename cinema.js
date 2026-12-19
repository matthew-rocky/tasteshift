import selection from './data/catalog.json' with { type: 'json' }
import core from './data/cohorts.json' with { type: 'json' }

export const profiles = [
  { id: 'nova', name: 'Nova', taste: 'Sci-Fi & Adventure' },
  { id: 'atlas', name: 'Atlas', taste: 'Thriller & Drama' },
  { id: 'iris', name: 'Iris', taste: 'Romance & Drama' },
  { id: 'echo', name: 'Echo', taste: 'Animation & Adventure' }
]
export const updated = selection.asOf
// Preserve existing bookmarks, ratings and the local artwork for the first 24 titles.
const originals = [603,105,280,1678,629,274,275,745,278,238,14,857,
  85,11,329,2493,597,137,289,639,862,812,8587,9487]
const idFor = tmdb => originals.includes(tmdb) ?
  String(originals.indexOf(tmdb)+1).padStart(2,'0') : 't'+tmdb
const seedGenres = ['Animation','Sci-Fi','Romance','Adventure','Thriller','Drama']
export const movies = selection.movies.map(m => {
  const [movieId=null, mean=null, count=0] = core.movies[m.tmdb] || []
  const genre = seedGenres.find(g=>m.genres.includes(g)) || m.genres[0]
  return {...m, id:idFor(m.tmdb), local:originals.includes(m.tmdb),
    year:Number(m.release.slice(0,4)), genre, movieId, mean, count, focus:50}
})
export const audience = core.groups.map((cells,i) => {
  const ratings = []
  for (let j=0;j<cells.length;j+=3) {
    ratings.push({id:idFor(cells[j]), day:cells[j+1], rating:cells[j+2]/100})
  }
  return {id:'G'+String(i+1).padStart(2,'0'), ratings}
})
