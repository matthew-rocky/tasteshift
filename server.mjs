// Local preview. Only client files have routes; the research workspace stays private.
import { readFile, realpath } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { movies, profiles } from './catalog.js'

const root = fileURLToPath(new URL('.', import.meta.url))
const port = Number(process.env.PORT ?? 4173)
if (!Number.isInteger(port) || port < 0 || port > 65535) throw Error('Invalid PORT')

const files = new Set([
  'index.html', 'app.js', 'engine.js', 'catalog.js', 'icons.js', 'benchmark.js',
  'cinema.js', 'discovery.js', 'data/catalog.json', 'data/cohorts.json', 'Report.pdf',
  'style.css', 'benchmark.css', 'data/benchmark.json', 'data/audience.json', 'assets/tmdb.svg',
  'assets/classic.webp', 'assets/holiday.webp', 'assets/LUCIDE-LICENSE.txt',
  'assets/fonts/DM-LICENSE.txt', 'assets/fonts/Display-LICENSE.txt',
  'assets/fonts/DM-400Regular.woff', 'assets/fonts/DM-700Bold.woff', 'assets/fonts/Display.woff',
  ...profiles.map(p => `assets/${p.id}.webp`),
  ...movies.flatMap(m => [`assets/films/${m.id}.webp`, `assets/posters/${m.id}.webp`])
])
const types = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.pdf': 'application/pdf',
  '.json': 'application/json', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff': 'font/woff', '.txt': 'text/plain'
}

const server = createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' }).end()
    return
  }
  const path = req.url.split('?', 1)[0]
  const name = path === '/' ? 'index.html' : path.slice(1)
  if (!path.startsWith('/') || !files.has(name)) return res.writeHead(404).end()
  try {
    const file = join(root, name)
    if (await realpath(file) !== file) return res.writeHead(404).end()
    const body = await readFile(file)
    res.writeHead(200, { 'Content-Type': types[extname(name)], 'Content-Length': body.length })
    res.end(req.method === 'HEAD' ? undefined : body)
  } catch {
    res.writeHead(404).end()
  }
})
server.listen(port, '127.0.0.1', () => {
  console.log(`TasteShift: http://127.0.0.1:${server.address().port}/`)
})
