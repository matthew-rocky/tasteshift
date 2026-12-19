// Choosing what to display is separate from estimating ratings. Neither
// popularity nor the mix of shelves changes the model values shown in the lab.
const descending = score => (a, b) => score(b) - score(a)
const tags = movie => movie.genres?.length ? movie.genres : movie.genre ? [movie.genre] : []
const visualGenres = new Set(['Adventure', 'Sci-Fi', 'Fantasy', 'Action', 'Animation'])

function overlap(a, b) {
  if (!a.length || !b.length) return 0
  return a.filter(g => b.includes(g)).length / Math.sqrt(a.length * b.length)
}

function carousel(pool, year) {
  const selected = []
  const recent = pool.filter(x => x.modern)
  if (recent.length >= 5) pool = recent
  // Leave room for two films from this year. Diversify the rest of the
  // rotation by reducing the priority of nearly identical genre combinations.
  const current = pool.filter(x => x.year === year)
  const quota = Math.min(2, current.length)
  const size = Math.min(5, pool.length)
  for (let i = 0; i < size; i++) {
    const remaining = quota - selected.filter(x => x.year === year).length
    const choices = remaining === size - i ? current : pool
    let best = null, high = -Infinity
    for (const x of choices) {
      if (selected.includes(x)) continue
      const repetition = selected.reduce((s, y) => s + overlap(x.genres, y.genres) ** 2, 0)
      const score = x.hero - 0.64 * repetition
      if (score > high) { best = x; high = score }
    }
    selected.push(best)
  }
  return selected
}

export function discover(ranked, history, model, day) {
  const date = new Date(Date.UTC(2024, 0, 1 + Number(day))).toISOString().slice(0, 10)
  const year = Number(date.slice(0, 4))
  const watched = new Set(history.filter(e => e.day <= day).map(e => e.movie.id))
  const anchor = history.filter(e => e.day <= day && e.rating >= 4 &&
    (!e.movie.release || e.movie.release <= date))
    .sort((a, b) => b.day - a.day || b.rating - a.rating)[0]?.movie ?? null
  const reference = anchor ? tags(anchor) : []

  const released = ranked.filter(({ movie: m }) => m.release ? m.release <= date : m.year <= year)
  const eligible = released.filter(r => r.rating == null && !watched.has(r.movie.id))
  const pool = eligible.map(r => {
    const m = r.movie, genres = tags(m)
    const popularity = m.popularity || 0, votes = m.votes || 0
    const known = votes >= 150 || m.count >= 500 || (votes >= 50 && popularity >= 30)
    const affinity = overlap(genres, reference)
    const quality = (m.tmdbScore || 2 * m.mean || 6.5) - 6.5
    const prediction = r.models[model].score
    const reach = Math.log1p(Math.max(0, popularity)) * 0.1 + Math.log1p(votes) * 0.07
    const filmYear = Number(m.year || m.release.slice(0, 4))
    const score = prediction + 0.09 * quality + 0.12 * reach + 0.36 * affinity
      + 0.23 * Math.exp(-Math.max(0,year-filmYear)/8)
    const modern = filmYear >= year - 2
    const hero = prediction + 1.7 * affinity + 0.7 * quality + reach
      + (genres.some(g => visualGenres.has(g)) ? 0.22 : 0)
      + (filmYear === year ? 0.65 : filmYear === year - 1 ? 0.2 : 0)
      - (m.title.length > 50 ? 4 : 0) - (known ? 0 : 6) - (modern ? 0 : 10)
    return { r, genres, known, modern, popularity, votes, affinity, score, hero,
      year: filmYear, release: m.release || String(filmYear) }
  })
  const featured = pool.length ? carousel(pool, year).map(x => x.r) : released.slice(0, 5)
  const used = new Set(featured.map(r => r.movie.id))

  // Prioritize recognizable titles, then allow repeats for small catalogs.
  // Return every shelf in its own original order (including chronology).
  function shelf(items, limit = 12) {
    const fresh = items.filter(x => !used.has(x.r.movie.id))
    const selection = new Set([...fresh.filter(x => x.known), ...fresh, ...items])
    const chosen = new Set([...selection].slice(0, limit))
    const results = items.filter(x => chosen.has(x)).map(x => x.r)
    for (const r of results) used.add(r.movie.id)
    return results
  }

  const best = [...pool].sort(descending(x => x.score))
  const newPicks = shelf(best.filter(x => x.modern && x.r.content), 6)
  const collaborative = best.filter(x => !x.r.models[model].fallback)
  const newer = collaborative.filter(x => x.year >= year-16)
  const established = shelf(newer.length>=12 ? newer : collaborative, 6)
  const picks = []
  for (let i = 0; i < Math.max(newPicks.length, established.length); i++) {
    if (newPicks[i]) picks.push(newPicks[i])
    if (established[i]) picks.push(established[i])
  }
  if (picks.length < 12) {
    picks.push(...shelf(best.filter(x => !picks.includes(x.r)), 12 - picks.length))
  }
  const trending = shelf(pool.filter(x => x.popularity > 0).sort(descending(x => x.popularity)))
  const releases = shelf(pool.filter(x => x.modern)
    .sort((a, b) => b.release.localeCompare(a.release) || b.votes - a.votes))
  const related = shelf(pool.filter(x => x.affinity > 0)
    .sort(descending(x => 3 * x.affinity + x.score)))
  const classics = shelf(best.filter(x => x.year < 2000))
  return { featured, picks, trending, releases, related, anchor, classics }
}
