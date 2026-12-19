import { profiles, movies, audience, updated } from './cinema.js?v=3'
import { discover } from './discovery.js?v=3'
import { recommend, DEFAULTS, GENRES } from './engine.js?v=3'
import { icon } from './icons.js'
import { mountBenchmark } from './benchmark.js'

const art = path => './assets/' + path + (path==='tmdb'?'.svg':'.webp')
const benchmark = fetch('./data/benchmark.json').then(r => r.json()).catch(() => null)
const $ = selector => document.querySelector(selector)
const main = $('#content'), shell = $('#shell'), dialog = $('#detail'), finder = $('#search-dialog')
const names = {saatd: 'SAATD', knn: 'Standard KNN', exponential: 'Exponential', power: 'Power decay'}
const models = Object.keys(names)
const routes = {home:'For you', timeline:'Timeline', lab:'Model lab', research:'Research'}
// Keep ratings for the original fictional catalog separate from these MovieLens IDs.
const key = 'tasteshift:movielens:v2'
// Directly opened files can lose their local storage area on a reload.
// Keep a second copy for the current tab in that case.
function readPreferences(storage) {
  try {
    const value=JSON.parse(window[storage].getItem(key))
    if (value && typeof value==='object' && !Array.isArray(value)) return value
  } catch { /* Browser storage is optional. */ }
}
const localFile = location.protocol==='file:'
const preferences = readPreferences('localStorage') || (localFile && readPreferences('sessionStorage')) || {}
function store() {
  const value=JSON.stringify(preferences)
  if(localFile) {
    try { sessionStorage.setItem(key,value) } catch { /* Use localStorage if available. */ }
  }
  try { localStorage.setItem(key,value) } catch { notify('Changes will last for this session only.') }
}
// v2 originally saved edits at the end of its simulated 2026 timeline.
if (!preferences.liveTimeline) {
  for (const {id} of profiles) {
    for (const rows of Object.values(preferences[id]?.ratings || {})) {
      for (const e of [].concat(rows)) if (e?.day === 1095) e.day=Math.min(1095, DEFAULTS.day)
    }
  }
  preferences.liveTimeline=true
}
const viewers = () => preferences[profile.id] ??= {ratings:{}, bookmarks:[]}
let profile = profiles.find(p => p.id === preferences.last) || profiles[0]
let model = 'saatd', options = {...DEFAULTS}, state, ranked, page, activeMovie, heroIndex = 0
let shelves, limit = 36, searchLimit = 24, sort = 'recommended'
let genre = 'All', labFilm, researchLoad = 0, noticeTimer
const activeTheme = () => preferences.theme === 'classic' ? 'classic' : 'holiday'
const current = id => state.results.find(r => r.movie.id === id)
const saved = id => viewers().bookmarks.includes(id)
const dayName = (day, long=false) => new Date(Date.UTC(2024,0,1+Number(day))).toLocaleDateString('en-US', {timeZone:'UTC',month:long?'long':'short',day:long?'numeric':undefined,year:'numeric'})
const runtime = m => `${Math.floor(m/60)}h ${m%60}m`
const esc = s => String(s).replaceAll('&','&amp;').replaceAll('<','&lt;')
  .replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
const remote = (path, size) => 'https://image.tmdb.org/t/p/' + size + path
const film = (m, size='w780') => {
  if(m.local) return art('films/'+m.id)
  if(m.backdrop) return remote(m.backdrop,size)
  return m.imdbId ? `https://images.metahub.space/background/${size==='w1280'?'large':'medium'}/${m.imdbId}/img` : cover(m)
}
const cover = m => m.local ? art('posters/'+m.id) : remote(m.poster,'w500')
const photo = (m,cls='',loading='lazy') => `<img class="${cls}" src="${film(m,loading==='eager'?'w1280':'w780')}" data-alternate="${cover(m)}" style="--focal:${m.focus}%" alt="" loading="${loading}" decoding="async" ${cls==='backdrop'?'fetchpriority="high"':''} draggable="false">`
const poster = (m, loading='lazy') => `<img class="poster" loading="${loading}" src="${cover(m)}" data-alternate="${film(m)}" width="500" height="750" alt="" draggable="false">`
document.addEventListener('error', e => {
  const img=e.target
  if (!(img instanceof HTMLImageElement)) return
  if (img.dataset.alternate) {
    const url=img.dataset.alternate
    delete img.dataset.alternate
    img.src=url
  } else if (img.closest('.card-art,.detail-art,#feature,.entry,.lab-pick')) {
    img.style.visibility='hidden'
  }
},true)
const brand = `<span class="brand"><span class="mark" aria-hidden="true"></span>Taste<span>Shift</span></span>`
const star = icon('Star',16)
const xButton = `<button type="button" class="circle close" aria-label="Close" data-act="close">${icon('X',22)}</button>`
const resetLabel = `${icon('RotateCcw',16)} Reset`
function notify(message) {
  const notice = $('#notice')
  notice.textContent = message
  notice.classList.add('show')
  clearTimeout(noticeTimer)
  noticeTimer = setTimeout(() => notice.classList.remove('show'), 2200)
}
function calculate() {
  heroIndex=0
  state = recommend(movies, {...options, audience, profile:profile.id, ratings:viewers().ratings})
  ranked = [...state.results].sort((a,b) => b.models[model].score - a.models[model].score)
}
function renderProfiles() {
  shell.innerHTML = ''
  const winter = activeTheme() === 'holiday'
  main.innerHTML = `<section class="gate ${activeTheme()}" aria-labelledby="gate-title">
    <img class="scene" src="${art(activeTheme())}" alt="" fetchpriority="high">
    <header>${brand}
      <button class="theme-toggle glass" data-act="theme">${icon(winter?'Clapperboard':'Snowflake',17)} ${winter?'Classic cinema':'Holiday theme'}</button>
    </header>
    <div class="profile-selection">
      <h1 id="gate-title">Who’s watching?</h1>
      <p class="gate-sub">Pick a profile to see how movie recommendations change over time.</p>
      <div class="profile-cards">${profiles.map(p=>`<button class="profile-card" data-act="enter" data-id="${p.id}">
        <span class="avatar"><img src="${art(p.id)}" alt="" fetchpriority="high"></span>
        <strong>${p.name}</strong><span class="taste">${p.taste}</span>
      </button>`).join('')}</div>
    </div>
    <footer><a href="#research" class="research-link">${icon('ChartNoAxesCombined',18)} Explore the research ${icon('ArrowRight',17)}</a></footer>
  </section>`
}
function header() {
  shell.innerHTML = `<header class="site-header">
    <a href="#home" aria-label="TasteShift home">${brand}</a>
    <nav aria-label="Main">${Object.entries(routes).map(([id,title])=>`<a class="nav-link" href="#${id}" ${page===id?'aria-current="page"':''}>${title}</a>`).join('')}</nav>
    <div class="tools">
      <button class="tool" aria-label="Search movies" title="Search movies" data-act="search">${icon('Search',21)}</button>
      <a class="tool ${page==='saved'?'active':''}" aria-label="My list" title="My list" href="#saved">${icon('Bookmark',20)}</a>
      <a class="viewer" href="#profiles" aria-label="Switch profile, current viewer ${profile.name}" title="Switch profile"><img src="${art(profile.id)}" alt=""><span>${profile.name}</span> ${icon('ChevronDown',15)}</a>
    </div></header>`
}
function modelSelect() {
  return `<label class="model-picker glass">${icon('SlidersHorizontal',16)}
    <select id="model" aria-label="Recommendation model">${models.map(k=>`<option value="${k}" ${model===k?'selected':''}>${names[k]}</option>`).join('')}</select>
    ${icon('ChevronDown',15)}</label>`
}
// MovieLens uses a 1–5 scale. Multiply once at the presentation boundary.
const ten = (value, digits=1) => (value*2).toFixed(digits)
function score(r) {
  return `<span class="score" aria-label="Prediction ${ten(r.models[model].score)} out of 10">${star} ${ten(r.models[model].score)}/10</span>`
}
function ratings(m) {
  return `<span class="ratings-pair">
    ${m.imdb?`<span class="rating-label"><b class="imdb">IMDb</b><span>${m.imdb.toFixed(1)}<small>/10</small></span></span>`:''}
    ${!m.count||!m.imdb?`<span class="rating-label"><b class="tmdb-label">TMDB</b><span>${m.tmdbScore.toFixed(1)}<small>/10</small></span></span>`:''}
    ${m.count ? `<span class="rating-label"><b>MovieLens</b><span>${ten(m.mean)}<small>/10</small></span></span>` : ''}
  </span>`
}
function bookmark(id,full=false) {
  const on = saved(id)
  return `<button class="${full?'button glass':'circle save'}" data-act="save" data-id="${id}" aria-pressed="${on}" aria-label="${on?'Remove from my list':'Add to my list'}">${icon(on?'BookmarkCheck':'Bookmark',19)}${full?(on?'Saved':'My list'):''}</button>`
}
function facts(r) {
  const m=r.movie
  return `<div class="facts"><span>${m.year}</span><span>${m.genre}</span><span>${runtime(m.minutes)}</span></div>${ratings(m)}`
}
function card(r, portrait=false) {
  const m = r.movie
  const own = state.history.some(e=>e.movie.id===m.id && e.custom)
  return `<article class="movie-card ${portrait?'portrait':''}">
    <button class="film-open" data-act="detail" data-id="${m.id}" title="${esc(m.title)} (${m.year})" aria-label="${esc(m.title)}, ${m.year}. ${m.imdb?'IMDb '+m.imdb.toFixed(1):'TMDB '+m.tmdbScore.toFixed(1)} out of 10. ${own?'You rated '+ten(r.rating,0)+' out of 10. ':''}View research details.">
      <span class="card-art">${portrait?poster(m):photo(m)}${own?`<span class="your-score">${star} You · ${ten(r.rating,0)}/10</span>`:''}</span>
      <strong>${esc(m.title)}</strong>
      <span class="card-meta">${m.genre} · ${m.year}</span>
      ${ratings(m)}
    </button>${bookmark(m.id)}
  </article>`
}
function grid(list,portrait=false) {return `<div class="grid ${portrait?'posters':''}">${list.map(r=>card(r,portrait)).join('')}</div>`}
function shelf(title, list, id) {
  if (!list.length) return ''
  return `<section class="shelf">
    <div class="row-title"><h2>${title}</h2><div class="arrow-pair">${arrows('scroll', id)}</div></div>
    <div class="carousel" id="${id}">${list.map(r=>card(r)).join('')}</div></section>`
}
function arrows(act,id='') {
  return [-1,1].map(n=>`<button class="circle" data-act="${act}" data-id="${id}" data-step="${n}" aria-label="${n<0?'Previous':'Next'} ${id||'featured movie'}">${icon(n<0?'ChevronLeft':'ChevronRight',20)}</button>`).join('')
}
function unrated() {return ranked.filter(r=>r.rating===null)}
function featured() {return shelves.featured}
function hero() {
  const list = featured()
  heroIndex=(heroIndex+list.length)%list.length
  const r = list[heroIndex], m = r.movie
  return `${photo(m,'backdrop','eager')}<div class="hero-shade"></div>
    <div class="hero-content">
      <div class="eyebrow">${icon('Sparkles',16)} ${r.rating===null?'Recommended for '+profile.name:'From your history'}</div>
      <h1 class="${m.title.length>19?'long-title':''}">${esc(m.title)}</h1>${facts(r)}
      <p class="description">${esc(m.plot)}</p>
      <div class="actions"><button class="button primary" data-act="detail" data-id="${m.id}">${icon('Sparkles',18)} Why this pick?</button>${bookmark(m.id,true)}</div>
    </div>
    <div class="hero-switch">${list.length>1?`<div class="hero-dots">${list.map((v,i)=>`<button aria-label="Show ${esc(v.movie.title)}" aria-pressed="${i===heroIndex}" data-act="hero-dot" data-id="${i}"></button>`).join('')}</div>${arrows('hero')}`:''}</div>`
}
function statusLine() {
  const custom=Object.keys(DEFAULTS).some(k=>!['day','profile'].includes(k)&&DEFAULTS[k]!==options[k])
  return `<div class="model-line">${modelSelect()}<a href="#timeline">${icon('History',16)} ${dayName(options.day)}</a>
    ${custom?'<a href="#lab">Custom settings</a>':''}</div>`
}
function tasteRow() {
  const liked = state.history.filter(e=>e.rating>=4 && e.day>=0)
  const moments = (liked.length >= 2 ? liked : state.history).slice(0,4).reverse()
  return `<section class="shelf taste-row">
    <div class="row-title"><h2>Your taste over time</h2>
      <a class="mini" href="#timeline">Timeline ${icon('ArrowRight',16)}</a></div>
    <div class="moments">${moments.map(({movie:m,day,rating})=>`<button data-act="detail" data-id="${m.id}">
      ${photo(m)}<span><small>${dayName(day)} · ${ten(rating,0)}/10</small><strong>${esc(m.title)}</strong>
      <small>${m.genre}</small></span></button>`).join('')}</div>
  </section>`
}
function filtered() {
  const list=ranked.filter(r=>genre==='All'||r.movie.genres.includes(genre))
  if (sort==='newest') list.sort((a,b)=>b.movie.release.localeCompare(a.movie.release))
  if (sort==='popular') list.sort((a,b)=>b.movie.popularity-a.movie.popularity)
  if (sort==='title') list.sort((a,b)=>a.movie.title.localeCompare(b.movie.title))
  return list
}
function browseResults() {
  const list=filtered()
  return `${grid(list.slice(0,limit),true)}
    <div class="more-films"><span class="muted" role="status">${Math.min(limit,list.length)} of ${list.length.toLocaleString('en-US')} movies</span>
    ${list.length>limit?'<button class="button glass" data-act="more">Show more movies</button>':''}</div>`
}
function catalog() {
  return `<section class="catalog" id="browse">
    <div class="row-title"><h2>Browse all movies</h2>
      <select id="order" class="glass" aria-label="Sort movies">
      ${Object.entries({recommended:'For you',newest:'Newest first',popular:'Most popular',title:'A to Z'}).map(([id,text])=>`<option value="${id}" ${sort===id?'selected':''}>${text}</option>`).join('')}</select>
    </div>
    <div class="genres">${['All',...GENRES,...new Set(movies.flatMap(m=>m.genres).filter(g=>!GENRES.includes(g)))].map(g=>`<button class="chip" data-act="genre" aria-pressed="${g===genre}" data-id="${esc(g)}">${esc(g)}</button>`).join('')}</div>
    <div id="browse-results">${browseResults()}</div></section>`
}
function home() {
  shelves=discover(ranked,state.history,model,options.day)
  main.innerHTML = `<section class="hero" aria-label="Featured movies"><div id="feature" aria-live="polite">${hero()}</div>${statusLine()}</section>
    <div class="rails">${shelf('Top picks for you',shelves.picks,'recommendations')}
      ${shelf('Trending now',shelves.trending,'trending')}
      ${shelf('New releases',shelves.releases,'releases')}
      ${shelves.anchor?shelf('Because you loved '+esc(shelves.anchor.title),shelves.related,'similar'):''}
      ${tasteRow()}
      ${shelf('Rediscover classics',shelves.classics,'classics')}
      ${catalog()}</div>${foot()}`
}
function foot() {
  return `<footer class="page-foot">
    <span>${ranked.length.toLocaleString('en-US')} movies · ${names[model]} + content matches</span>
    <a href="#research">View the MovieLens study ${icon('ArrowRight',15)}</a>
    <details class="credits"><summary>Data and image credits</summary>
      <p>Film details, popularity, TMDB and IMDb scores come from
        <a href="https://www.kaggle.com/datasets/alanvourch/tmdb-movies-daily-updates" target="_blank" rel="noopener noreferrer">Alan Vourc’h’s TMDB export</a>. TMDB stills are matched via the
        <a href="https://www.kaggle.com/datasets/asaniczka/tmdb-movies-dataset-2023-930k-movies" target="_blank" rel="noopener noreferrer">Asaniczka dataset</a> (ODC-By). Snapshot dated ${updated}. Trending now reflects popularity at that date.</p>
      <p>MovieLens averages use <a href="https://grouplens.org/datasets/movielens/32m/" target="_blank" rel="noopener noreferrer">MovieLens 32M</a> ratings through October 2023, doubled for display. The demo uses ${audience.length} groups of viewers and four fictional profiles on a simulated timeline. The Research tab retains the original MovieLens 1M study.</p>
      <p>Harper and Konstan (2015), The MovieLens Datasets. <a href="https://files.grouplens.org/datasets/movielens/ml-32m-README.html" target="_blank" rel="noopener noreferrer">GroupLens usage conditions</a> apply to all 32M summaries.</p>
      <a href="https://www.themoviedb.org/" target="_blank" rel="noopener noreferrer"><img src="${art('tmdb')}" alt="TMDB" width="95"></a>
      <p>This product uses the TMDB API but is not endorsed or certified by TMDB. Additional TMDB image paths via PosterFlix. If a still is missing, the app tries MetaHub. Posters and stills belong to their respective owners.</p>
    </details></footer>`
}
function savedPage() {
  const list = ranked.filter(r=>saved(r.movie.id))
  main.innerHTML=`<div class="page"><div class="row-title"><h1>My list</h1>${modelSelect()}</div>
    <p class="lead">${list.length?`${list.length} saved for ${profile.name} · Sorted by predicted rating`:'Save movies with the bookmark on each card.'}</p>
    ${list.length?grid(list,true):'<a class="button primary" href="#home">Browse movies</a>'}</div>`
}

function timeline() {
  main.innerHTML=`<div class="page">
    <div class="row-title"><h1>Taste timeline</h1>${modelSelect()}</div>
    <p class="lead">Move through the simulated history to see how ratings change your picks. Films appear on their release date. Public averages and popularity stay fixed.</p>
    <section class="time-slider panel">
      <div class="row-title"><output for="day" id="date">${dayName(options.day,true)}</output>
        <button class="mini" data-act="latest">Latest ${icon('ArrowRight',16)}</button></div>
      <input aria-label="History date" type="range" id="day" min="0" max="${DEFAULTS.day}" value="${options.day}">
      <div class="scale"><span>Jan 2024</span><span>Jan 2025</span><span>Jan 2026</span><span>${dayName(DEFAULTS.day)}</span></div>
    </section>
    <div id="snapshot">${snapshotView()}</div></div>${foot()}`
  styleRange($('#day'))
}
function snapshotView() {
  const history = state.history
  return `<div class="time-columns"><section>
    <div class="row-title"><h2>${profile.name}’s ratings</h2><span class="muted">${history.length} films</span></div>
    <div class="history">${history.map(e=>`<button data-act="detail" data-id="${e.movie.id}" class="entry">
      ${photo(e.movie)}<span><strong>${esc(e.movie.title)}</strong><small>${dayName(e.day)} · ${e.movie.genre}${e.custom?' · Your edit':''}</small></span>
      <b>${star} ${ten(e.rating,0)}/10</b></button>`).join('')}</div></section>
    <section><div class="row-title"><h2>Top picks at this point</h2></div>
    ${unrated().length?grid(unrated().slice(0,6)):'<p>All titles have ratings. Try an earlier date.</p>'}</section></div>`
}
function modelStats(r, selected, mode) {
  if(r.content) return `<div class="content-score"><span>${icon('Sparkles',17)} Content match</span><strong>${ten(r.content.score)}/10</strong></div>`
  return `<div class="scores" aria-label="Predicted ratings for each model">
    ${models.map(id=>`<button class="model-stat" data-act="${mode}" data-id="${id}" aria-pressed="${id===selected}">
      <span>${names[id]}</span><strong>${ten(r.models[id].score,2)}<small>/10</small></strong></button>`).join('')}</div>`
}
function explain(r,selected,showTable=false) {
  const m=r.models[selected]
  if(r.content) {
    const {because,genres}=r.content
    const reason=because ? `You liked <b>${esc(because.title)}</b>. Both films share ${esc(genres.join(' and '))}.` :
      'This estimate weighs your ratings for similar genres, including films you disliked.'
    return `<div class="explain"><p>${reason}</p><p>${r.movie.count?'No similar group has a usable rating at this date.':'This title has no usable MovieLens 32M history.'} Recent ratings count more, with a small adjustment for the TMDB score. Changing the collaborative model leaves this match unchanged.</p></div>`
  }
  if(m.fallback) return `<p class="explain">No similar group has a usable rating. The fallback average is ${ten(m.score,2)}/10.</p>`
  const adaptive=selected==='saatd'
  const strategy = {
    knn: 'KNN weights each group by how closely its preferences match this profile. Rating age has no effect.',
    power: `Older ratings fade gradually with a ${options.tau}-day time scale and an exponent of ${options.alpha}.`,
    exponential: `The time weight halves every ${options.halfLife} days, regardless of how much support is available.`,
    saatd: m.support>=options.eta ? `The shortest half-life that reaches ${options.eta} effective groups is ${m.halfLife.toLocaleString('en-US')} days.` :
      `${m.count<options.eta?'Only '+m.count+' groups rated this film, so the target of '+options.eta+' is out of reach.':'No half-life meets the support target of '+options.eta+'.'} ${options.revised?'The proposed rule picks the highest support.':'The original rule uses the longest half-life.'}`
  }[selected]
  return `<div class="explain">
    <div class="hints"><span><b>${m.count}</b> groups</span><span><b>${m.support.toFixed(2)}</b> effective support</span>
    ${m.halfLife?`<span><b>${m.halfLife.toLocaleString('en-US')}d</b> half-life</span>`:''}</div>
    <p>${strategy}</p>${adaptive?`<div class="steps">${m.steps.map(s=>`<div class="step ${s.halfLife===m.halfLife?'chosen':''}">
      <span>${s.halfLife.toLocaleString('en-US')} days ${s.halfLife===m.halfLife?icon('Check',14):''}</span>
      <div class="meter"><i style="width:${100*s.support/Math.max(options.eta,...m.steps.map(t=>t.support))}%"></i></div>
      <small>${s.support.toFixed(2)} support</small></div>`).join('')}</div>`:''}
    ${showTable?`<details class="weights"><summary>How ${m.count} ratings contribute</summary>
       <p>Start at the profile mean of ${ten(m.base,2)}/10. Each group contributes its rating minus its usual score, multiplied by its share of the weight. Predictions stay within the MovieLens scale of 2–10 after conversion.</p>
       <div class="weight-table"><table><thead><tr><th>Group</th><th>Age</th><th>Rating /10</th><th>Weight</th><th>Effect</th></tr></thead>
       <tbody>${m.weights.map(w=>`<tr><td>${w.id}</td><td>${w.age}d</td><td>${ten(w.rating,2)}</td><td>${(w.weight*100).toFixed(1)}%</td><td>${w.contribution>0?'+':''}${ten(w.contribution,3)}</td></tr>`).join('')}</tbody></table></div></details>`:''}
  </div>`
}
function detailBody(r,selected) {
  const m=r.movie
  const own=state.history.find(e=>e.movie.id===m.id)?.custom
  return `<div class="detail-art">${photo(m,'','eager')}${xButton}
      ${poster(m,'eager')}
      <div><h2 id="detail-title">${esc(m.title)}</h2><p>${m.year} · ${m.genre} · ${runtime(m.minutes)}</p></div>
    </div>
    <div class="detail-body">
      <p class="research-note">${icon('ChartNoAxesCombined',17)} <span><b>Research demo</b> · Compare recommendations and rate this film. No streaming.</span></p>
      <div class="movie-ratings">${ratings(m)}
        <span>${m.count?m.count.toLocaleString('en-US')+' MovieLens ratings':m.votes.toLocaleString('en-US')+' TMDB votes'}</span>
      </div>
      <p class="synopsis">${esc(m.plot)}</p>
      ${m.cast?`<p class="hint">Starring ${esc(m.cast)}</p>`:''}
      <div class="rating-row">
        <div class="my-rating"><div><span>${own?'Your rating':r.rating?profile.name+'’s rating':'Rate this film'}${r.rating?' · '+ten(r.rating,0)+'/10':''}</span>
          ${own?'<button class="undo" data-act="unrate">Undo</button>':''}</div>
          <div class="star-buttons" role="group" aria-label="Rate this movie out of 10">${Array.from({length:10},(_,index)=>index+1).map(i=>`<button class="${i<=r.rating*2?'lit':''}" data-act="rate" data-id="${i}" aria-pressed="${r.rating*2===i}" aria-label="Rate ${i} out of 10" title="${i}/10">${icon('Star',21)}</button>`).join('')}</div>
        </div>${bookmark(m.id,true)}
      </div>
      <h3>Predictions for ${profile.name}</h3>
      ${r.rating?'<p class="hint">Your rating for this film is excluded from its prediction.</p>':''}
      <div id="detail-models">${modelStats(r,selected,'detail-model')}${explain(r,selected)}</div>
      <button class="link-button" data-act="lab-open">Explore in the model lab ${icon('ArrowRight',16)}</button>
      <div class="sources">
        ${m.imdbId?`<a target="_blank" rel="noopener noreferrer" href="https://www.imdb.com/title/${m.imdbId}/ratings/">IMDb ratings</a>`:''}
        ${m.movieId?`<span>MovieLens ID ${m.movieId}</span>`:''}
        <a target="_blank" rel="noopener noreferrer" href="https://www.themoviedb.org/movie/${m.tmdb}">TMDB artwork</a>
      </div>
    </div>`
}
let inspectModel
function details(id,update=false) {
  const r=current(id)
  if(!r)return
  activeMovie=id
  if(!update)inspectModel=model
  const pos=dialog.scrollTop
  dialog.innerHTML=detailBody(r,inspectModel)
  if(!dialog.open)dialog.showModal()
  dialog.scrollTop=update?pos:0
}
function control(key,label,min,max,step,suffix='') {
  return `<label class="setting"><span>${label}<output id="v-${key}">${options[key]}${suffix}</output></span>
    <input type="range" data-setting="${key}" data-suffix="${suffix}" min="${min}" max="${max}" step="${step}" value="${options[key]}"></label>`
}
function lab() {
  labFilm=(current(labFilm) && labFilm)||unrated().find(r=>r.models.saatd.halfLife===365)?.movie.id||ranked[0].movie.id
  main.innerHTML=`<div class="page lab">
    <div class="row-title"><h1>Model lab</h1><button class="button glass" data-act="reset">${resetLabel}</button></div>
    <p class="lead">Compare the same film across four models. Your changes also update the recommendations for ${profile.name}.</p>
    <div class="lab-layout">
      <section class="panel tuning">
        <h2>Model settings</h2>
        ${control('k','Maximum groups',1,50,1)}
        <h3>Adaptive decay · SAATD</h3>
        ${control('eta','Support target',2,25,1)}
        <label class="switch"><input id="revised" type="checkbox" ${options.revised?'checked':''}><span>Try the proposed rule</span></label>
        <p class="hint">When no half-life meets the target, choose the one with the highest support. This variation is experimental.</p>
        <h3>Fixed exponential</h3>${control('halfLife','Half-life',30,1095,1,' days')}
        <h3>Power decay</h3>${control('tau','Time scale',30,1095,1,' days')}${control('alpha','Exponent',0.25,3,0.05)}
      </section>
      <section class="lab-result">
        <div class="lab-pick">
        <img src="${film(current(labFilm).movie)}" alt="" id="lab-still">
        <label><small>Choose a movie</small><select id="lab-title">${state.results.map(r=>r.movie).sort((a,b)=>a.title.localeCompare(b.title)).map(m=>`<option value="${m.id}" ${m.id===labFilm?'selected':''}>${esc(m.title)} (${m.year})</option>`).join('')}</select></label>
        </div>
        <div class="panel calculation">
          <h2>Predicted ratings</h2>
          <p class="hint">Compare viewer groups when available. Films without usable group ratings use a content match.</p>
          <div id="calculation">${calculation()}</div>
        </div>
        <div class="method"><h3>What is effective support?</h3>
        <p>It measures how evenly the viewer groups share influence. Eight equal weights give a support of eight. One dominant rating can bring it close to one.</p>
        <p>SAATD stands for Sparsity-Aware Adaptive Temporal Decay. It tries 90, 365 and 1,095 days in order, using the same set of similar groups.</p>
        <a href="#timeline">${icon('History',16)} ${dayName(options.day,true)} · Change date</a></div>
      </section>
    </div></div>${foot()}`
  main.querySelectorAll('input[type=range]').forEach(styleRange)
}
function calculation() {
  const r=current(labFilm)
  return `${modelStats(r,model,'lab-model')}${explain(r,model,true)}${r.rating?'<p class="hint">This film’s profile rating is left out when predicting its score.</p>':''}`
}
function updateLab(){
  const opened = !!$('.weights')?.open
  $('#calculation').innerHTML=calculation()
  if(opened && $('.weights'))$('.weights').open=true
  $('#lab-still').style.visibility='';$('#lab-still').src=film(current(labFilm).movie)
  $('.page-foot').outerHTML=foot()
}
function styleRange(input) {
  input.style.setProperty('--ratio',100*(input.value-input.min)/(input.max-input.min)+'%')
}
function searchList() {
  const term=$('#query').value.trim().toLowerCase()
  const list=ranked.filter(({movie:m})=>(m.title+' '+m.genres.join(' ')+' '+m.year).toLowerCase().includes(term))
  $('#matches').innerHTML=list.slice(0,searchLimit).map(r=>`<button class="entry" data-act="detail" data-id="${r.movie.id}">
      ${photo(r.movie)}<span><strong>${esc(r.movie.title)}</strong><small>${r.movie.year} · ${r.movie.genre}</small></span><span class="search-prediction">Predicted ${score(r)}</span></button>`).join('')||'<p class="empty">No matches. Try a title, year or genre.</p>'
  if (list.length>searchLimit) $('#matches').insertAdjacentHTML('beforeend',`<button class="button glass" data-act="more-search">More results (${list.length-searchLimit})</button>`)
}
function search() {
  searchLimit=24
  finder.innerHTML=`<div class="find-bar">${icon('Search',24)}<input id="query" placeholder="Search movies, genres or years" type="search" aria-label="Search movies, genres or years" autocomplete="off" autofocus>${xButton}</div><div id="matches"></div>`
  finder.showModal()
  searchList()
  $('#query').focus()
}

function syncShelf() {
  main.querySelectorAll('.shelf .carousel').forEach(tray=>{
    const section=tray.closest('.shelf')
    const max=tray.scrollWidth-tray.clientWidth
    const pair=section.querySelector('.arrow-pair')
    pair.hidden=max<=2
    pair.firstElementChild.disabled=tray.scrollLeft<2
    pair.lastElementChild.disabled=tray.scrollLeft>=max-2
  })
}
function renderPage() {
  const ticket=++researchLoad
  if(page==='profiles')return renderProfiles()
  if(page==='home')home()
  if(page==='saved')savedPage()
  if(page==='timeline')timeline()
  if(page==='lab')lab()
  if(page==='research'){
    main.innerHTML='<p class="empty" role="status">Loading study…</p>'
    benchmark.then(data=>{
      if(ticket!==researchLoad)return
      if(data)mountBenchmark(main,data)
      else main.innerHTML='<p class="empty">Study data unavailable. <a href="#home">Return to the cinema</a></p>'
    })
  }
  syncShelf()
}
function route() {
  if(dialog.open)dialog.close()
  if(finder.open)finder.close()
  const target=location.hash.slice(1)
  page=Object.hasOwn(routes,target)||target==='saved'?target:'profiles'
  document.title = (routes[page]|| (page==='saved'?'My list':'Choose a profile'))+' · TasteShift'
  document.body.classList.toggle('splash',page==='profiles')
  if(page!=='profiles')header()
  renderPage()
  window.scrollTo(0,0)
  main.focus({preventScroll:true})
}
const scrollMode=()=>matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'
function refreshAfterRating() {
  store()
  calculate()
  heroIndex=0
  if(page!=='research'){
    const positions=Array.from(main.querySelectorAll('.carousel,.genres'),el=>el.scrollLeft)
    renderPage()
    main.querySelectorAll('.carousel,.genres').forEach((el,i)=>{el.scrollLeft=positions[i]||0})
    syncShelf()
  }
  details(activeMovie,true)
}
document.addEventListener('click',e=>{
  const button=e.target.closest('[data-act]')
  if(!button)return
  const {act,id,step}=button.dataset
  switch(act) {
    case 'theme':
      preferences.theme=activeTheme()==='classic'?'holiday':'classic'
      store();renderProfiles();$('.theme-toggle').focus({preventScroll:true})
      break
    case 'enter':
      profile=profiles.find(p=>p.id===id)
      preferences.last=id
      store()
      options={...DEFAULTS}
      model='saatd';genre='All';heroIndex=0;labFilm=null;sort='recommended';limit=36
      calculate()
      location.hash='home'
      break
    case 'scroll': {
      const el=document.getElementById(id)
      el.scrollBy({left:Number(step)*el.clientWidth*.85,behavior:scrollMode()})
      break
    }
    case 'more': {
      const first=limit
      limit+=36
      $('#browse-results').innerHTML=browseResults()
      if (e.detail===0) main.querySelectorAll('#browse-results .film-open')[first]?.focus()
      break
    }
    case 'more-search':
      searchLimit+=24;searchList();break
    case 'genre':
      genre=id;limit=36
      $('#browse-results').innerHTML=browseResults()
      main.querySelectorAll('.chip').forEach(el=>el.setAttribute('aria-pressed',String(el.dataset.id===id)))
      break
    case 'hero':case 'hero-dot':
      heroIndex=act==='hero'?heroIndex+Number(step):Number(id)
      $('#feature').innerHTML=hero()
      if(e.detail===0)$('#feature button[data-act="'+act+'"]['+(step?'data-step="'+step:'data-id="'+id)+'"]')?.focus({preventScroll:true})
      break
    case 'detail':
      if(finder.open)finder.close()
      details(id);break
    case 'save': {
      const isSaved=saved(id)
      viewers().bookmarks=isSaved?viewers().bookmarks.filter(v=>v!==id):[...viewers().bookmarks,id]
      store()
      if(page==='saved')savedPage()
      document.querySelectorAll('button[data-act="save"][data-id="'+id+'"]').forEach(el=>{
        const focus=el===document.activeElement
        const parent=el.parentElement
        el.outerHTML=bookmark(id,el.classList.contains('button'))
        if(focus)parent.querySelector('[data-act="save"]')?.focus({preventScroll:true})
      })
      if(!dialog.open)notify(isSaved?'Removed from my list':'Saved to my list')
      break
    }
    case 'rate': {
      const ratings=viewers().ratings
      const edits=[].concat(ratings[activeMovie] || [])
      edits.push({rating:Number(id)/2,day:options.day})
      ratings[activeMovie]=edits
      refreshAfterRating()
      dialog.querySelector('[data-act="rate"][data-id="'+id+'"]').focus({preventScroll:true})
      break
    }
    case 'unrate': {
      const ratings=viewers().ratings
      const visible=state.history.find(e=>e.custom && e.movie.id===activeMovie)
      if(!visible)break
      const edits=[].concat(ratings[activeMovie] || [])
      const index=edits.findLastIndex(edit=>edit.day===visible.day)
      if(index<0)break
      edits.splice(index,1)
      if(edits.length)ratings[activeMovie]=edits
      else delete ratings[activeMovie]
      refreshAfterRating()
      dialog.querySelector('.star-buttons button').focus({preventScroll:true})
      break
    }
    case 'detail-model':
      inspectModel=id
      $('#detail-models').innerHTML=modelStats(current(activeMovie),id,act)+explain(current(activeMovie),id)
      dialog.querySelector('[data-act="detail-model"][data-id="'+id+'"]').focus({preventScroll:true})
      break
    case 'lab-open':
      labFilm=activeMovie;model=inspectModel
      dialog.close()
      calculate()
      if(page==='lab')lab()
      else location.hash='lab'
      break
    case 'lab-model':
      model=id
      calculate()
      updateLab()
      main.querySelector('[data-act="lab-model"][data-id="'+id+'"]').focus({preventScroll:true})
      break
    case 'latest':
      options.day=DEFAULTS.day
      calculate();timeline()
      break
    case 'reset':
      options={...DEFAULTS,day:options.day}
      model='saatd'
      calculate();lab()
      notify('Model defaults restored')
      break
    case 'close': button.closest('dialog').close(); break
    case 'search':search();break
  }
})
document.addEventListener('input',e=>{
  const el=e.target
  if(el.id==='query'){searchLimit=24;searchList()}
  if(el.id==='day'){
    options.day=Number(el.value)
    el.setAttribute('aria-valuetext',dayName(options.day,true))
    $('#date').textContent=dayName(options.day,true)
    styleRange(el)
    calculate();heroIndex=0
    $('#snapshot').innerHTML=snapshotView()
    $('.page-foot').outerHTML=foot()
  }
  if(el.dataset.setting){
    options[el.dataset.setting]=Number(el.value)
    $('#v-'+el.dataset.setting).textContent=el.value+el.dataset.suffix
    styleRange(el);calculate();updateLab()
  }
})
document.addEventListener('change',e=>{
  const el=e.target
  if(el.id==='order'){sort=el.value;limit=36;$('#browse-results').innerHTML=browseResults()}
  if(el.id==='model'){
    model=el.value;heroIndex=0
    calculate();renderPage()
    $('#model')?.focus({preventScroll:true})
  }
  if(el.id==='lab-title'){labFilm=el.value;updateLab()}
  if(el.id==='revised'){options.revised=el.checked;calculate();updateLab()}
})
for(const d of [dialog,finder]){
  d.addEventListener('click',e=>{
    if(e.target!==d)return
    const {left,right,top,bottom}=d.getBoundingClientRect()
    if(e.clientX<left||e.clientX>right||e.clientY<top||e.clientY>bottom)d.close()
  })
}
document.addEventListener('keydown',e=>{
  if(!dialog.open&&!finder.open&&page!=='profiles'&&e.key==='/'&&!e.altKey&&!e.metaKey&&!e.ctrlKey){
    e.preventDefault();search()
  }
})
document.addEventListener('scroll',e=>{if(e.target.classList?.contains('carousel'))syncShelf()},true)
window.addEventListener('resize',syncShelf)
window.addEventListener('hashchange',route)
$('.skip').addEventListener('click',e=>{e.preventDefault();main.focus()})
calculate()
route()
