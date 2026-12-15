/**
 * Local, deterministic teaching demo. All movie ratings here are fictional.
 * The MovieLens benchmark is separate; changing these controls never refits it.
 */
export const GENRES = Object.freeze(['Sci-Fi', 'Thriller', 'Drama', 'Adventure', 'Romance', 'Animation'])
export const DEFAULTS = Object.freeze({
  profile: 'nova', day: 1095, k: 50, eta: 8, halfLife: 365, tau: 365, alpha: 0.75, revised: false
})
const GRID = [90, 365, 1095]
const EPSILON = 1e-14
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n))
const mean = values => values.reduce((a, b) => a + b, 0) / values.length
const clipStars = n => clamp(n, 1, 5)

// Each profile's recent favorites, previous favorites, neutral genre and least favorite.
// These select *history* only. Scoring has no access to a profile or its genres.
const tastes = {
  nova:  ['Sci-Fi', 'Adventure', 'Drama', 'Romance', 'Animation', 'Thriller'],
  atlas: ['Thriller', 'Drama', 'Adventure', 'Animation', 'Sci-Fi', 'Romance'],
  iris:  ['Romance', 'Drama', 'Animation', 'Adventure', 'Thriller', 'Sci-Fi'],
  echo:  ['Animation', 'Adventure', 'Romance', 'Sci-Fi', 'Thriller', 'Drama']
}
const events = [
  // [day, index in tastes, stars]. Negative days predate the visible timeline.
  [-281, 2, 5], [-129, 5, 2], [0, 3, 4], [112, 4, 3],
  [221, 2, 4], [350, 3, 2], [465, 5, 1], [602, 2, 2],
  [694, 1, 5], [827, 0, 5], [958, 1, 4], [1050, 0, 5]
]

// Reproducible, independent random streams for viewers, films and pairs.
function random(key) {
  let seed = 2166136261
  for (const char of key) seed = Math.imul(seed ^ char.charCodeAt(0), 16777619)
  return () => {
    seed = (seed + 0x6D2B79F5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function historyFor(movies, { profile, day }, ratings) {
  const history = new Map()
  const genres = tastes[profile]
  const groups = genres.map(genre => movies.filter(movie => movie.genre === genre)
    .sort((a, b) => random(profile + a.id)() - random(profile + b.id)()))
  for (const [when, index, rating] of events) {
    if (when > day) break
    // Keep at least one discovery in each of the profile's favorite genres.
    if (groups[index].length <= (index < 2 ? 1 : 0)) continue
    const movie = groups[index].shift()
    history.set(movie.id, { movie, day: when, rating, custom: false })
  }
  for (const movie of movies) {
    const edits = ratings?.[movie.id]
    if (edits == null) continue
    // The viewer can edit the past. Resolve by date, then by insertion order.
    for (const value of Array.isArray(edits) ? edits : [edits]) {
      const rating = typeof value === 'number' ? value : value?.rating
      const when = typeof value === 'number' ? day : value?.day
      if (!Number.isFinite(rating) || rating < 1 || rating > 5 ||
          !Number.isInteger(when) || when < 0 || when > day) continue
      const prev = history.get(movie.id)
      if (prev?.custom && prev.day > when) continue
      history.set(movie.id, { movie, day: when, rating, custom: true })
    }
  }
  return [...history.values()].sort((a, b) => b.day - a.day)
}

// Synthetic taste correlations produce co-ratings while some films intentionally
// have fewer viewers. Generating a complete stream before slicing by date keeps
// past events fixed as the timeline moves.
function simulatedAudience(movies) {
  const occurrences = new Map()
  const catalog = [...movies].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  const films = catalog.map(({ id, genre }) => {
    const index = occurrences.get(genre) ?? 0
    occurrences.set(genre, index + 1)
    const rng = random('film:' + id)
    return { id, genre, popularity: [0.15, 0.32, 0.55, 0.76][index % 4],
      appeal: rng() - 0.35, drift: 1.3 * (rng() - 0.5) }
  })
  return Array.from({ length: 160 }, (_, i) => {
    const id = 'N' + String(i + 1).padStart(3, '0')
    const rng = random('viewer:' + id)
    const bias = rng() - 0.5
    const preferences = Object.fromEntries(GENRES.map(g => [g, (rng() - 0.5) * 3.4]))
    const ratings = []
    for (const film of films) {
      const pair = random(id + ':' + film.id)
      if (pair() >= film.popularity) continue
      // A recent cluster gives popular films enough support even at 90 days.
      const phase = pair()
      const day = phase < 0.32 ? Math.floor(phase / 0.32 * 540) - 540
        : phase < 0.72 ? Math.floor((phase - 0.32) / 0.40 * 900)
          : 900 + Math.floor((phase - 0.72) / 0.28 * 196)
      const rating = 3.08 + bias + film.appeal + (preferences[film.genre] ?? 0)
        + film.drift * ((day - 280) / 820) + 1.5 * (pair() - 0.5)
      ratings.push({ id: film.id, day, rating: clipStars(Math.round(rating)) })
    }
    return { id, ratings }
  })
}

// The cache contains only generated history, never any visitor's ratings.
let cachedKey, cachedAudience
function snapshot(movies, day) {
  const key = JSON.stringify(movies.map(m => [m.id, m.genre]))
  if (key !== cachedKey) {
    cachedAudience = simulatedAudience(movies)
    cachedKey = key
  }
  const itemRatings = new Map()
  const all = []
  const peers = []
  for (const { id, ratings } of cachedAudience) {
    const seen = new Map()
    for (const event of ratings) {
      if (event.day > day) continue
      seen.set(event.id, event)
      if (!itemRatings.has(event.id)) itemRatings.set(event.id, [])
      itemRatings.get(event.id).push(event.rating)
      all.push(event.rating)
    }
    if (seen.size < 2) continue
    const stars = [...seen.values()].map(e => e.rating)
    const avg = mean(stars)
    const norm = Math.hypot(...stars.map(r => r - avg))
    if (norm > 0) peers.push({ id, seen, mean: avg, norm })
  }
  return { peers, itemRatings, overall: all.length ? mean(all) : 3 }
}

// Cosine uses the full sparse, mean-centered rating vectors, not co-rated
// entries alone. Select candidates before considering the target film.
function neighborhood(history, peers) {
  const avg = history.length ? mean(history.map(e => e.rating)) : null
  const norm = Math.hypot(...history.map(e => e.rating - avg))
  const candidates = []
  if (norm > 0) {
    for (const peer of peers) {
      let dot = 0
      for (const { movie, rating } of history) {
        const event = peer.seen.get(movie.id)
        if (event) dot += (rating - avg) * (event.rating - peer.mean)
      }
      const similarity = dot / (norm * peer.norm)
      if (similarity > 0) candidates.push({ peer, similarity: Math.min(1, similarity) })
    }
    candidates.sort((a, b) => b.similarity - a.similarity)
  }
  return { avg, candidates: candidates.slice(0, 300) }
}

function measure(rows, decay, halfLife = null) {
  const raw = rows.map(row => row.similarity * decay(row.age))
  const total = raw.reduce((a, v) => a + v, 0)
  const squares = raw.reduce((a, v) => a + v * v, 0)
  return { raw, total, halfLife, support: squares > 0 ? total * total / squares : 0 }
}

/**
 * Predict from an already-selected neighborhood. Each row includes:
 * { id, age (days), rating, mean, similarity }. A weight is a normalized share.
 * The proposed rule changes only the no-target-met decision. Ties favor recency.
 */
export function scoreEvidence(rows, base, fallback, options = {}) {
  const { halfLife, tau, alpha, eta, revised } = { ...DEFAULTS, ...options }
  const exponential = h => measure(rows, age => 2 ** (-age / h), h)
  function finish({ raw, total, support, halfLife }, steps = []) {
    if (total <= EPSILON) return { score: fallback, base: fallback, count: 0, fallback: true,
      support: 0, weights: [], steps, halfLife: null }
    const weights = rows.map((row, i) => {
      const weight = raw[i] / total
      return { ...row, weight, contribution: weight * (row.rating - row.mean) }
    }).sort((a, b) => b.weight - a.weight)
    const score = clipStars(base + weights.reduce((s, w) => s + w.contribution, 0))
    return { score, base, count: rows.length, fallback: false, support, weights, steps, halfLife }
  }
  const grid = GRID.map(exponential)
  const selected = grid.find(step => step.support >= eta) ?? (revised
    ? grid.reduce((best, step) => step.support > best.support ? step : best)
    : grid.at(-1))
  return {
    knn: finish(measure(rows, () => 1)),
    exponential: finish(grid.find(step => step.halfLife === halfLife) ?? exponential(halfLife)),
    power: finish(measure(rows, age => (1 + age / tau) ** -alpha)),
    saatd: finish(selected, rows.length ? grid.map(({ halfLife, support }) => ({ halfLife, support })) : [])
  }
}

function normalize(input) {
  const number = (key, min, max) => Number.isFinite(input[key])
    ? clamp(input[key], min, max) : DEFAULTS[key]
  return {
    profile: Object.hasOwn(tastes, input.profile) ? input.profile : DEFAULTS.profile,
    day: Math.floor(number('day', 0, 1095)), k: Math.round(number('k', 1, 50)),
    eta: number('eta', 1, 50), halfLife: number('halfLife', 1, 3650),
    tau: number('tau', 1, 3650), alpha: number('alpha', 0.01, 10), revised: input.revised === true
  }
}

/**
 * Results preserve input order. Numeric ratings apply at the current day.
 * A dated override {rating, day} or list of edits takes effect as of each date.
 * Rated films are rescored leaving out that user's own rating for that film.
 */
export function recommend(movies, options = {}) {
  const settings = normalize(options)
  const history = historyFor(movies, settings, options.ratings)
  const { peers, itemRatings, overall } = snapshot(movies, settings.day)
  const shared = neighborhood(history, peers)
  const results = movies.map(movie => {
    const rating = history.find(e => e.movie.id === movie.id)?.rating ?? null
    const { avg, candidates } = rating === null ? shared :
      neighborhood(history.filter(e => e.movie.id !== movie.id), peers)
    const rows = []
    for (const { peer, similarity } of candidates) {
      const event = peer.seen.get(movie.id)
      if (!event) continue
      rows.push({ id: peer.id, age: settings.day - event.day, rating: event.rating,
        mean: peer.mean, similarity })
      if (rows.length === settings.k) break
    }
    const item = itemRatings.get(movie.id)
    const fallback = item ? mean(item) : avg ?? overall
    return { movie, rating, models: scoreEvidence(rows, avg, fallback, settings) }
  })
  return { history, results, settings }
}
