// Single-file client with the catalog embedded. New artwork loads from TMDB.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { movies, profiles } from './catalog.js'

const file = path => new URL(path, import.meta.url)
const text = path => readFileSync(file(path), 'utf8')
const inline = (path, mime) => `data:${mime};base64,${readFileSync(file(path), 'base64')}`
const art = Object.fromEntries([
  'classic', 'holiday', ...profiles.map(p => p.id), ...movies.flatMap(m => ['films/' + m.id, 'posters/' + m.id])
].map(id => [id, inline('assets/' + id + '.webp', 'image/webp')]))
art.tmdb = inline('assets/tmdb.svg','image/svg+xml')

// Preserve each dependency's private scope. This targets the app's flat,
// named imports; fail explicitly if dependencies change shape.
const imports = new Set(['cinema.js', 'discovery.js', 'engine.js', 'icons.js', 'benchmark.js'])
const script = text('app.js')
  .replace(/^import \{([\w, ]+)\} from ['"]\.\/([\w.-]+)(?:\?v=\d+)?['"];?\r?$/gm, (_, names, path) => {
    if (!imports.delete(path)) throw Error('Unexpected import: ' + path)
    const body = text(path)
      .replace(/^import (selection|core) from '\.\/data\/(catalog|cohorts)\.json(?:\?v=\d+)?'.*$/gm,
        (_, key, file) => 'const '+key+' = '+text('data/'+file+'.json'))
      .replace(/^export (?=(const|function) )/gm, '')
    if (/^(import|export)\b/m.test(body)) throw Error('Unsupported module syntax: ' + path)
    return `const {${names}} = (() => {\n${body}\nreturn {${names}}\n})();`
  })
  .replace(/^const art = .*$/m, () =>
    `const artwork = ${JSON.stringify(art)};\nconst art = path => artwork[path]`)
  .replace(/^const benchmark = .*$/m, () =>
    `const benchmark = Promise.resolve(${JSON.stringify(JSON.parse(text('data/benchmark.json')))})`)
if (imports.size || /^import\b|\bfetch\(/m.test(script) || !script.includes('const artwork = ')) {
  throw Error('Unresolved client dependencies')
}

const css = ['style.css', 'benchmark.css'].map(text).join('\n')
  .replace(/url\(\s*['"]?(?:\.\/)?(assets\/fonts\/[\w-]+\.woff)['"]?\s*\)/g,
    (_, path) => `url("${inline(path, 'font/woff')}")`)
if (/@import\b|url\(\s*['"]?(?!['"]?data:)/i.test(css)) throw Error('Unresolved CSS asset')

const licenses = ['assets/LUCIDE-LICENSE.txt', 'assets/fonts/DM-LICENSE.txt', 'assets/fonts/Display-LICENSE.txt']
  .map(path => path + '\n' + text(path)).join('\n\n')
const html = text('index.html')
  .replace(/<link rel="stylesheet" href="style\.css(?:\?v=\d+)?">/, () => `<style>\n${css}\n</style>`)
  .replace('<link rel="stylesheet" href="benchmark.css">', '')
  .replace(/<script type="module" src="\.\/app\.js(?:\?v=\d+)?"><\/script>/, () =>
    `<script type="text/plain" id="third-party-licenses">${licenses}</script>\n` +
    `<script type="module">\n${script.replace(/<\/script/gi, '<\\/script')}\n</script>`)
if (!html.includes('<style>') || !html.includes('id="third-party-licenses"') ||
    /<link rel="stylesheet"|<script[^>]*\ssrc=/i.test(html)) throw Error('Unresolved entry point')

mkdirSync(file('dist/'), { recursive: true })
writeFileSync(file('dist/index.html'), html)
console.log(`Built dist/index.html (${(Buffer.byteLength(html) / 1e6).toFixed(2)} MB)`)
