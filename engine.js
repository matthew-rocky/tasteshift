/**
 * The demo compares fictional profiles with aggregated MovieLens cohorts.
 * The MovieLens benchmark is separate; changing these controls never refits it.
 */
export const GENRES = Object.freeze(['Sci-Fi', 'Thriller', 'Drama', 'Adventure', 'Romance', 'Animation'])
const DAY_MS = 86400000
const START = Date.UTC(2024, 0, 1)
export const TODAY = Math.floor((Math.max(Date.now(), Date.UTC(2026, 11, 18)) - START) / DAY_MS)
export const DEFAULTS = Object.freeze({
  profile: 'nova', day: TODAY, k: 50, eta: 8, halfLife: 365, tau: 365, alpha: 0.75, revised: false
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

// Stable genre choices for the fictional seed profiles.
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

function releaseDay(movie) {
  return movie.release ? (Date.parse(movie.release) - START) / DAY_MS : -Infinity
}

function historyFor(movies, { profile, day }, ratings) {
  const history = new Map()
  const genres = tastes[profile]
  // Keep seed choices anchored to the rated core. Weekly additions should
  // never rearrange a profile's previous ratings.
  const anchor = profile === 'nova' && movies.find(m => m.tmdb === 157336 ||
    (m.title === 'Interstellar' && m.year === 2014))
  const groups = genres.map(genre => movies
    .filter(m => m !== anchor && m.genre === genre && (!m.release || m.mean > 0))
    .map(movie => ({ movie, order: random(profile + movie.id)() }))
    .sort((a, b) => a.order - b.order))
  for (const [when, index, rating] of events) {
    if (when > day) break
    if (when === 1050 && anchor && releaseDay(anchor) <= when) {
      history.set(anchor.id, { movie: anchor, day: when, rating, custom: false })
      continue
    }
    // Keep at least one discovery in each of the profile's favorite genres.
    const group = groups[index]
    const next = group.findIndex(({ movie }) => releaseDay(movie) <= when)
    if (next < 0 || (index < 2 && !group.some(({ movie }, i) =>
      i > next && releaseDay(movie) <= when))) continue
    const { movie } = group.splice(next, 1)[0]
    history.set(movie.id, { movie, day: when, rating, custom: false })
  }
  for (const movie of movies) {
    const edits = ratings?.[movie.id]
    if (edits == null) continue
    // The viewer can edit the past. Resolve by date, then by insertion order.
    for (const value of Array.isArray(edits) ? edits : [edits]) {
      const rating = typeof value === 'number' ? value : value?.rating
      const when = typeof value === 'number' ? day : value?.day
      if (!Number.isFinite(rating) || rating < 0.5 || rating > 5 ||
          !Number.isInteger(when) || when < 0 || when > day || when < releaseDay(movie)) continue
      const prev = history.get(movie.id)
      if (prev?.custom && prev.day > when) continue
      history.set(movie.id, { movie, day: when, rating, custom: true })
    }
  }
  return [...history.values()].sort((a, b) => b.day - a.day)
}

// A row is an anonymized cohort, not an individual viewer. Cohort–film
// observations enter the demo at their assigned day on its relative timeline.
function snapshot(audience, day, available) {
  const itemRatings = new Map()
  const all = []
  const peers = []
  for (const { id, ratings } of Array.isArray(audience) ? audience : []) {
    const seen = new Map()
    for (const event of ratings) {
      if (!Number.isFinite(event.day) || event.day > day || !Number.isFinite(event.rating) ||
          event.rating < 0.5 || event.rating > 5 || !available.has(event.id)) continue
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
    day: Math.floor(number('day', 0, Math.max(TODAY, 1095))), k: Math.round(number('k', 1, 50)),
    eta: number('eta', 1, 50), halfLife: number('halfLife', 1, 3650),
    tau: number('tau', 1, 3650), alpha: number('alpha', 0.01, 10), revised: input.revised === true
  }
}

// New films may have no neighbor ratings. Compare their genre vectors with
// previously rated titles, weighting each match by recency and preference.
// The 0.5 prior softens weak evidence. A public score can add or subtract at
// most a quarter star and is never presented as a MovieLens observation.
function contentMatch(movie, history, day) {
  const tags = movie.genres || []
  let signal = 0, support = 0.5, strongest = 0, because = null
  for (const event of history) {
    const other = event.movie.genres || []
    let common = 0
    for (const tag of tags) if (other.includes(tag)) common++
    if (!common) continue
    const similarity = common / Math.sqrt(tags.length * other.length)
    const weight = similarity * 2 ** (-(day - event.day) / 365)
    const contribution = weight * (event.rating - 3)
    support += weight
    signal += contribution
    if (event.rating >= 4 && contribution > strongest) {
      strongest = contribution
      because = event.movie
    }
  }
  if (signal <= 0) because = null
  const genres = because ? tags.filter(tag => because.genres.includes(tag)) : []
  const quality = Number.isFinite(movie.tmdbScore) && movie.tmdbScore > 0
    ? clamp((movie.tmdbScore - 6.5) / 10, -0.25, 0.25) : 0
  return { because, genres, score: clipStars(3.25 + signal / support + quality) }
}

/**
 * options.audience supplies the cohort rows for the selected catalog.
 * Results include released movies in input order. Numeric ratings apply today
 * on the selected timeline. A content match is shared across all four models.
 * A dated override {rating, day} or list of edits takes effect as of each date.
 * Rated films are rescored leaving out that user's own rating for that film.
 */
export function recommend(movies, options = {}) {
  const settings = normalize(options)
  const available = movies.filter(m => releaseDay(m) <= settings.day)
  const history = historyFor(available, settings, options.ratings)
  const own = new Map(history.map(e => [e.movie.id, e.rating]))
  const { peers, itemRatings, overall } = snapshot(options.audience, settings.day,
    new Set(available.map(m => m.id)))
  const shared = neighborhood(history, peers)
  const results = available.map(movie => {
    const rating = own.get(movie.id) ?? null
    const past = rating === null ? history : history.filter(e => e.movie.id !== movie.id)
    const item = itemRatings.get(movie.id)
    const { avg, candidates } = rating === null || !item ? shared : neighborhood(past, peers)
    const rows = []
    for (const { peer, similarity } of item ? candidates : []) {
      const event = peer.seen.get(movie.id)
      if (!event) continue
      rows.push({ id: peer.id, age: settings.day - event.day, rating: event.rating,
        mean: peer.mean, similarity })
      if (rows.length === settings.k) break
    }
    if (!rows.length && movie.release) {
      const content = contentMatch(movie, past, settings.day)
      return { movie, rating, content, models: scoreEvidence([], null, content.score, settings) }
    }
    const fallback = clipStars(item ? mean(item) :
      (past.length ? mean(past.map(e => e.rating)) : overall))
    return { movie, rating, models: scoreEvidence(rows, avg, fallback, settings) }
  })
  return { history, results, settings }
}
