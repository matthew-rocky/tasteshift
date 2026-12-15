import { profiles, movies } from './catalog.js'
import { recommend, DEFAULTS, GENRES } from './engine.js'
import { icon } from './icons.js'
import { mountBenchmark } from './benchmark.js'

const art = path => './assets/' + path + '.webp'
const benchmark = fetch('./data/benchmark.json').then(r => r.json()).catch(() => null)
const $ = selector => document.querySelector(selector)
const main = $('#content'), shell = $('#shell'), dialog = $('#detail'), finder = $('#search-dialog')
const names = {saatd: 'SAATD', knn: 'Standard KNN', exponential: 'Exponential', power: 'Power decay'}
const models = Object.keys(names)
const routes = {home:'For you', timeline:'Timeline', lab:'Model lab', research:'Research'}
const key = 'tasteshift:cinema:v1'
let preferences
try { preferences = JSON.parse(localStorage.getItem(key)) || {} } catch { preferences = {} }
const store = () => { try { localStorage.setItem(key, JSON.stringify(preferences)) } catch { notify('Changes will last for this session only.') } }
const viewers = () => preferences[profile.id] ??= {ratings:{}, bookmarks:[]}
let profile = profiles.find(p => p.id === preferences.last) || profiles[0]
let model = 'saatd', options = {...DEFAULTS}, state, ranked, page, activeMovie, heroIndex = 0
let genre = 'All', labFilm, researchLoad = 0, noticeTimer
const activeTheme = () => preferences.theme === 'classic' ? 'classic' : 'holiday'
const current = id => state.results.find(r => r.movie.id === id)
const saved = id => viewers().bookmarks.includes(id)
const dayName = (day, long=false) => new Date(Date.UTC(2024,0,1+Number(day))).toLocaleDateString('en-US', {timeZone:'UTC',month:long?'long':'short',day:long?'numeric':undefined,year:'numeric'})
const runtime = m => `${Math.floor(m/60)}h ${m%60}m`
const film = movie => art('films/'+movie.id)
// Subject centers for cropping the wide stills on cards and small screens.
const focal = [50,54,50,16,50,56,43,50,31,46,54,68,32,33,74,68,70,45,49,50,50,49,50,42]
const photo = (m,cls='',loading='lazy') => `<img class="${cls}" src="${film(m)}" style="--focal:${focal[Number(m.id)-1]}%" alt="" loading="${loading}" draggable="false">`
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
  state = recommend(movies, {...options, profile:profile.id, ratings:viewers().ratings})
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
function score(r) { return `<span class="score" aria-label="Predicted rating ${r.models[model].score.toFixed(2)} out of 5">${star}${r.models[model].score.toFixed(2)}</span>` }
function bookmark(id,full=false) {
  const on = saved(id)
  return `<button class="${full?'button glass':'circle save'}" data-act="save" data-id="${id}" aria-pressed="${on}" aria-label="${on?'Remove from my list':'Add to my list'}">${icon(on?'BookmarkCheck':'Bookmark',19)}${full?(on?'Saved':'My list'):''}</button>`
}
function facts(r) {
  const m=r.movie
  return `<div class="facts">${score(r)}<span>${m.year}</span><span>${m.genre}</span><span>${runtime(m.minutes)}</span></div>`
}
function card(r, subtitle='') {
  const m = r.movie
  return `<article class="movie-card">
    <button class="film-open" data-act="detail" data-id="${m.id}" aria-label="${m.title}, predicted ${r.models[model].score.toFixed(2)} stars">
      <span class="card-art">${photo(m)}${score(r)}</span>
      <strong>${m.title}</strong>
      <span class="card-meta">${subtitle||m.genre+' · '+m.year}</span>
    </button>${bookmark(m.id)}
  </article>`
}
function grid(list) {return `<div class="grid">${list.map(r=>card(r)).join('')}</div>`}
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
function featured() {const list=unrated();return (list.length?list:ranked).slice(0,5)}
function hero() {
  const list = featured()
  heroIndex=(heroIndex+list.length)%list.length
  const r = list[heroIndex], m = r.movie
  return `${photo(m,'backdrop','eager')}<div class="hero-shade"></div>
    <div class="hero-content">
      <div class="eyebrow">${icon('Sparkles',16)} ${r.rating===null?'Recommended for '+profile.name:'From your history'}</div>
      <h1>${m.title}</h1>${facts(r)}
      <p class="description">${m.plot}</p>
      <div class="actions"><button class="button primary" data-act="detail" data-id="${m.id}">${icon('Sparkles',18)} Why this pick?</button>${bookmark(m.id,true)}</div>
    </div>
    <div class="hero-switch">${list.length>1?`<div class="hero-dots">${list.map((v,i)=>`<button aria-label="Show ${v.movie.title}" aria-pressed="${i===heroIndex}" data-act="hero-dot" data-id="${i}"></button>`).join('')}</div>${arrows('hero')}`:''}</div>`
}
function statusLine() {
  const custom=Object.keys(DEFAULTS).some(k=>!['day','profile'].includes(k)&&DEFAULTS[k]!==options[k])
  return `<div class="model-line">${modelSelect()}<a href="#timeline">${icon('History',16)} ${dayName(options.day)}</a>
    ${custom?'<a href="#lab">Custom settings</a>':''}</div>`
}
function catalog() {
  const list = ranked.filter(r=>genre==='All'||r.movie.genre===genre)
  return `<section class="catalog">
    <div class="row-title"><h2>Browse movies</h2></div>
    <div class="genres">${['All',...GENRES].map(g=>`<button class="chip" data-act="genre" aria-pressed="${g===genre}" data-id="${g}">${g}</button>`).join('')}</div>
    ${grid(list)}</section>`
}
function home() {
  main.innerHTML = `<section class="hero" aria-label="Featured movies"><div id="feature" aria-live="polite">${hero()}</div>${statusLine()}</section>
    <div class="rails">${shelf('Top picks for you',unrated(),'recommendations')}${catalog()}</div>${foot()}`
}
function foot() {
  return `<div class="page-foot">Fictional films and simulated ratings · ${names[model]} <a href="#research">View the MovieLens study ${icon('ArrowRight',15)}</a></div>`
}
function savedPage() {
  const list = ranked.filter(r=>saved(r.movie.id))
  main.innerHTML=`<div class="page"><div class="row-title"><h1>My list</h1>${modelSelect()}</div>
    <p class="lead">${list.length?`${list.length} saved for ${profile.name} · Sorted by predicted rating`:'Save movies with the bookmark on each card.'}</p>
    ${list.length?grid(list):'<a class="button primary" href="#home">Browse movies</a>'}</div>`
}

function timeline() {
  main.innerHTML=`<div class="page">
    <div class="row-title"><h1>Taste timeline</h1>${modelSelect()}</div>
    <p class="lead">Travel through three years of simulated ratings. Each stop uses only the history available then.</p>
    <section class="time-slider panel">
      <div class="row-title"><output for="day" id="date">${dayName(options.day,true)}</output>
        <button class="mini" data-act="latest">Latest ${icon('ArrowRight',16)}</button></div>
      <input aria-label="History date" type="range" id="day" min="0" max="1095" value="${options.day}">
      <div class="scale"><span>Jan 2024</span><span>Jan 2025</span><span>Jan 2026</span><span>Dec 2026</span></div>
    </section>
    <div id="snapshot">${snapshotView()}</div></div>${foot()}`
  styleRange($('#day'))
}
function snapshotView() {
  const history = state.history
  return `<div class="time-columns"><section>
    <div class="row-title"><h2>${profile.name}’s ratings</h2><span class="muted">${history.length} films</span></div>
    <div class="history">${history.map(e=>`<button data-act="detail" data-id="${e.movie.id}" class="entry">
      ${photo(e.movie)}<span><strong>${e.movie.title}</strong><small>${dayName(e.day)} · ${e.movie.genre}${e.custom?' · Your edit':''}</small></span>
      <b>${star} ${e.rating}</b></button>`).join('')}</div></section>
    <section><div class="row-title"><h2>Top picks at this point</h2></div>
    ${unrated().length?grid(unrated().slice(0,6)):'<p>All titles have ratings. Try an earlier date.</p>'}</section></div>`
}
function modelStats(r, selected, mode) {
  return `<div class="scores" aria-label="Predicted ratings for each model">
    ${models.map(id=>`<button class="model-stat" data-act="${mode}" data-id="${id}" aria-pressed="${id===selected}">
      <span>${names[id]}</span><strong>${r.models[id].score.toFixed(2)} ${star}</strong></button>`).join('')}</div>`
}
function explain(r,selected,showTable=false) {
  const m=r.models[selected]
  if(m.fallback) return `<p class="explain">No usable neighbor ratings. A historical average gives the fallback score of ${m.score.toFixed(2)}.</p>`
  const adaptive=selected==='saatd'
  const strategy = {
    knn: 'KNN weights each rating by how closely the viewer’s preferences match this profile. Rating age has no effect.',
    power: `Older ratings fade gradually with a ${options.tau}-day time scale and an exponent of ${options.alpha}.`,
    exponential: `The time weight halves every ${options.halfLife} days, regardless of how much support is available.`,
    saatd: m.support>=options.eta ? `The shortest half-life that reaches ${options.eta} effective neighbors is ${m.halfLife.toLocaleString('en-US')} days.` :
      `${m.count<options.eta?'Only '+m.count+' neighbors rated this film, so the target of '+options.eta+' is out of reach.':'No half-life meets the support target of '+options.eta+'.'} ${options.revised?'The proposed rule picks the highest support.':'The original rule uses the longest half-life.'}`
  }[selected]
  return `<div class="explain">
    <div class="hints"><span><b>${m.count}</b> neighbors</span><span><b>${m.support.toFixed(2)}</b> effective support</span>
    ${m.halfLife?`<span><b>${m.halfLife.toLocaleString('en-US')}d</b> half-life</span>`:''}</div>
    <p>${strategy}</p>${adaptive?`<div class="steps">${m.steps.map(s=>`<div class="step ${s.halfLife===m.halfLife?'chosen':''}">
      <span>${s.halfLife.toLocaleString('en-US')} days ${s.halfLife===m.halfLife?icon('Check',14):''}</span>
      <div class="meter"><i style="width:${100*s.support/Math.max(options.eta,...m.steps.map(t=>t.support))}%"></i></div>
      <small>${s.support.toFixed(2)} support</small></div>`).join('')}</div>`:''}
    ${showTable?`<details class="weights"><summary>How ${m.count} ratings contribute</summary>
       <p>Start at ${m.base.toFixed(2)} stars, the profile mean. Each neighbor contributes their rating minus their usual score, multiplied by their share of the weight. The result is limited to 1–5 stars.</p>
       <div class="weight-table"><table><thead><tr><th>Viewer</th><th>Age</th><th>Rating</th><th>Weight</th><th>Effect</th></tr></thead>
       <tbody>${m.weights.map(w=>`<tr><td>${w.id}</td><td>${w.age}d</td><td>${w.rating}</td><td>${(w.weight*100).toFixed(1)}%</td><td>${w.contribution>0?'+':''}${w.contribution.toFixed(3)}</td></tr>`).join('')}</tbody></table></div></details>`:''}
  </div>`
}
function detailBody(r,selected) {
  const m=r.movie
  const own=state.history.find(e=>e.movie.id===m.id)?.custom
  return `<div class="detail-art">${photo(m,'','eager')}${xButton}
      <div><h2 id="detail-title">${m.title}</h2><p>${m.year} · ${m.genre} · ${runtime(m.minutes)}</p></div>
    </div>
    <div class="detail-body">
      <p class="synopsis">${m.plot}</p>
      <div class="rating-row"><div><span>${own?'Your rating':r.rating?profile.name+'’s rating':'Rate this film'}</span>
      <div class="star-buttons">${[1,2,3,4,5].map(i=>`<button class="${i<=r.rating?'lit':''}" data-act="rate" data-id="${i}" aria-pressed="${r.rating===i}" aria-label="Rate ${i} out of 5">${icon('Star',23)}</button>`).join('')}
      ${own?'<button class="undo" data-act="unrate">Undo</button>':''}</div></div>${bookmark(m.id,true)}</div>
      <h3>Predicted ratings</h3>
      ${r.rating?'<p class="hint">Your rating for this film is excluded from its prediction.</p>':''}
      <div id="detail-models">${modelStats(r,selected,'detail-model')}${explain(r,selected)}</div>
      <button class="link-button" data-act="lab-open">Explore in the model lab ${icon('ArrowRight',16)}</button>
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
  labFilm=labFilm||unrated().find(r=>r.models.saatd.halfLife===365)?.movie.id||ranked[0].movie.id
  main.innerHTML=`<div class="page lab">
    <div class="row-title"><h1>Model lab</h1><button class="button glass" data-act="reset">${resetLabel}</button></div>
    <p class="lead">Compare the same film across four models. Your changes also update the recommendations for ${profile.name}.</p>
    <div class="lab-layout">
      <section class="panel tuning">
        <h2>Model settings</h2>
        ${control('k','Maximum neighbors',1,50,1)}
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
        <label><small>Choose a movie</small><select id="lab-title">${[...movies].sort((a,b)=>a.title.localeCompare(b.title)).map(m=>`<option value="${m.id}" ${m.id===labFilm?'selected':''}>${m.title}</option>`).join('')}</select></label>
        </div>
        <div class="panel calculation">
          <h2>Predicted ratings</h2>
          <p class="hint">Choose a model to inspect its calculation.</p>
          <div id="calculation">${calculation()}</div>
        </div>
        <div class="method"><h3>What is effective support?</h3>
        <p>It measures how evenly the neighbors share influence. Eight equal weights give a support of eight. One dominant rating can bring it close to one.</p>
        <p>SAATD stands for Sparsity-Aware Adaptive Temporal Decay. It tries 90, 365 and 1,095 days in order, using the same set of similar viewers.</p>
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
  $('#lab-still').src=film(current(labFilm).movie)
  $('.page-foot').outerHTML=foot()
}
function styleRange(input) {
  input.style.setProperty('--ratio',100*(input.value-input.min)/(input.max-input.min)+'%')
}
function searchList() {
  const term=$('#query').value.trim().toLowerCase()
  const list=ranked.filter(({movie:m})=>(m.title+' '+m.genre+' '+m.year).toLowerCase().includes(term))
  $('#matches').innerHTML=list.map(r=>`<button class="entry" data-act="detail" data-id="${r.movie.id}">
      ${photo(r.movie)}<span><strong>${r.movie.title}</strong><small>${r.movie.year} · ${r.movie.genre}</small></span>${score(r)}</button>`).join('')||'<p class="empty">No matches. Try a title, year or genre.</p>'
}
function search() {
  finder.innerHTML=`<div class="find-bar">${icon('Search',24)}<input id="query" placeholder="Search movies, genres or years" type="search" aria-label="Search movies, genres or years" autocomplete="off" autofocus>${xButton}</div><div id="matches"></div>`
  finder.showModal()
  searchList()
  $('#query').focus()
}

function syncShelf() {
  main.querySelectorAll('.shelf').forEach(section=>{
    const tray=section.querySelector('.carousel')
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
  if(page!=='research')renderPage()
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
      model='saatd';genre='All';heroIndex=0;labFilm=null
      calculate()
      location.hash='home'
      break
    case 'scroll': {
      const el=document.getElementById(id)
      el.scrollBy({left:Number(step)*el.clientWidth*.85,behavior:scrollMode()})
      break
    }
    case 'genre':
      genre=id
      $('.catalog .grid').outerHTML=grid(ranked.filter(r=>genre==='All'||r.movie.genre===genre))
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
      edits.push({rating:Number(id),day:options.day})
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
  if(el.id==='query')searchList()
  if(el.id==='day'){
    options.day=Number(el.value)
    el.setAttribute('aria-valuetext',dayName(options.day,true))
    $('#date').textContent=dayName(options.day,true)
    styleRange(el)
    calculate();heroIndex=0
    $('#snapshot').innerHTML=snapshotView()
  }
  if(el.dataset.setting){
    options[el.dataset.setting]=Number(el.value)
    $('#v-'+el.dataset.setting).textContent=el.value+el.dataset.suffix
    styleRange(el);calculate();updateLab()
  }
})
document.addEventListener('change',e=>{
  const el=e.target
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
