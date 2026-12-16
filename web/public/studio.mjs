import { icon } from './ui.mjs'
import { setupReview } from './review.mjs'
import { setupAssembly } from './assembly.mjs'
import { setupBackup } from './backup.mjs'
import { setupRecorder } from './record.mjs'
import { setupHistory,listTakes } from './history.mjs'
import { setupBrands } from './brands.mjs'
import { bundle, importProject, portable } from './brand-kit.mjs'
import { findVersion, remember } from './evidence.mjs'
import { blank, sample, toScenario, step, actions, locators } from './model.mjs'

const $ = selector => document.querySelector(selector)
const key = 'itsademo.studio.v1'
const fixture = () => sample(location.origin)
const initial = () => ({ projects: [fixture()], active: 0 })
let library, saved, blocked = false
try {
  saved = localStorage.getItem(key)
  library = saved ? JSON.parse(saved) : initial()
  if (!library.projects[library.active]?.scenes?.length) throw Error()
} catch {
  blocked = true
  library = initial()
}
let project, selected = 0, scriptMode = false
library.entries ??= []
const entry = (i = library.active) => library.entries[i] ??= { versions:[] }
const encode = obj => JSON.stringify(obj,null,2) + '\n'
const same = (a,b) => JSON.stringify(a) === JSON.stringify(b)
const date = at => new Date(at).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'})
let previous
const scene = () => project.scenes[selected]
const isSample = () => JSON.stringify(project) === JSON.stringify(fixture())
const number = index => String(index + 1).padStart(2, '0')
const controls = [
  ['embedded','frame','Embedded frame','Place the app inside a branded frame.'],
  ['zoom','zoom','Camera zoom','Apply Focus and Wide steps.'],
  ['voice','voice','Voice','Use the CLI’s local speech model.'],
  ['captions','captions','Captions','Burn scene text into the video.'],
  ['highlights','cursor','Highlights','Show click rings and callouts.']
]

function persist() {
  try {
    if (blocked || localStorage.getItem(key) !== saved) throw Error()
    const next = JSON.stringify(library)
    localStorage.setItem(key, next)
    saved = next
    $('#status').textContent = 'Saved locally'
    return true
  } catch {
    $('#status').textContent = 'Unsaved • export a copy'
    return false
  }
}

function update() {
  latestTake()
  $('#attached-name').textContent = project.brand?.name || 'Choose brand'
  $('#detach').hidden = !project.brand
  if (!same(previous,project)) {
    if (previous || !entry().updated) entry().updated = Date.now()
    previous = structuredClone(project)
  }
  persist()
  timeline()
  const hasLine = project.scenes.some(s => s.line.trim())
  $('#tip').textContent = (project.voice || project.captions) && !hasLine
    ? 'Enter scene text to use voice or captions.'
    : !project.voice && !project.captions ? 'Scene text stays in this draft while voice and captions are off.' : ''
  $('#json').classList.remove('invalid')
  try {
    $('#json').textContent = JSON.stringify(toScenario(project), null, 2)
  } catch (error) {
    $('#json').textContent = error.message
    $('#json').classList.add('invalid')
  }
  $('#caption').textContent = scriptMode
    ? 'Generated JSON updates as you edit. Validate it in the CLI before recording.'
    : isSample() ? 'Original Forma recording  ·  3 scenes  ·  12 seconds'
    : 'This is the original Forma sample. Switch to Script to see your edits.'
}

function mode(showScript) {
  scriptMode = showScript
  if (showScript) $('video').pause()
  $('#preview').setAttribute('aria-pressed', String(!showScript))
  $('#script').setAttribute('aria-pressed', String(showScript))
  $('video').hidden = showScript
  $('#json').hidden = !showScript
  update()
}
$('#preview').onclick = () => mode(false)
$('#script').onclick = () => mode(true)

function button(label, symbol, handler) {
  const el = document.createElement('button')
  el.title = label
  el.setAttribute('aria-label', label)
  el.innerHTML = icon(symbol)
  el.onclick = handler
  return el
}

function sorting(items, index, kind) {
  const group = document.createElement('div')
  group.className = 'tools'
  for (const [icon, offset] of [['up', -1], ['down', 1], ['delete', 0]]) {
    const target = index + offset
    const label = offset ? `Move ${kind} ${index + 1} ${icon}` : `Delete ${kind} ${index + 1}`
    const el = button(label, icon, () => {
      const [moved] = items.splice(index, 1)
      if (offset) items.splice(target, 0, moved)
      if (kind === 'scene') selected = Math.min(target, items.length - 1)
      renderScene()
    })
    el.disabled = target < 0 || target >= items.length || (!offset && items.length === 1)
    group.append(el)
  }
  return group
}

function select(values, current, title, handler) {
  const el = document.createElement('select')
  el.setAttribute('aria-label', title)
  for (const value of values) el.add(new Option(value === 'testId' ? 'Test ID'
    : value === 'css' ? 'CSS' : value[0].toUpperCase() + value.slice(1), value))
  el.value = current
  el.onchange = () => handler(el.value)
  return el
}

function field(title, value, handler, numeric = false) {
  const el = document.createElement('input')
  el.type = numeric ? 'number' : 'text'
  el.setAttribute('aria-label', title)
  el.autocomplete = 'off'
  el.placeholder = title
  el.value = value
  el.oninput = () => { handler(el.value); update() }
  return el
}

function renderStep(item, i) {
  const line = document.createElement('div')
  line.className = 'step'
  line.append(select(actions, item.action, 'Action ' + (i + 1), value => {
    item.action = value
    if (value === 'select' || value === 'type') item.by = 'label'
    renderScene()
    document.querySelectorAll('.step > select')[i].focus()
  }))
  const detail = document.createElement('div')
  detail.className = 'detail'
  if (item.action === 'pause') {
    detail.append(field('Duration', item.duration, value => { item.duration = Number(value) }, true), 'ms')
  } else if (item.action === 'wide') {
    detail.append('Return to full view')
  } else {
    detail.append(select(locators, item.by, 'Find by', value => { item.by = value; update() }),
      field('Target', item.value, value => { item.value = value }))
    if (['type','select'].includes(item.action)) {
      detail.append(field(item.action === 'type' ? 'Text to type' : 'Option label',
        item.input, value => { item.input = value }))
    }
  }
  line.append(detail, sorting(scene().steps, i, 'step'))
  return line
}

const frames = [1,6,11]
const starts = [0,2.1,7.4]
function choose(i) {
  selected = i
  if (isSample() && !scriptMode) $('video').currentTime = starts[i]
  renderScene()
}
function timeline() {
  const rail = $('#timeline')
  const original = isSample()
  const offset = rail.scrollLeft
  rail.replaceChildren(...project.scenes.map((part,i) => {
    const el = document.createElement('button')
    const markers = document.createElement('span')
    if (original) {
      const img = document.createElement('img')
      img.src = '/frame-' + frames[i] + '.png'
      img.alt = ''
      markers.append(img)
    } else {
      const glyph = {focus:'zoom',wide:'frame',highlight:'cursor',pause:'pause',assert:'check',
        click:'cursor',type:'terminal',select:'down',hover:'cursor'}
      for (const item of part.steps.slice(0,5)) markers.insertAdjacentHTML('beforeend',icon(glyph[item.action]))
      if (part.steps.length > 5) markers.append('…')
    }
    const label = document.createElement('b')
    label.textContent = number(i) + '   ' + (part.name || 'Untitled')
    const line = document.createElement('small')
    line.textContent = part.line && (project.voice || project.captions) ? part.line :
      part.steps.map(s => s.action).join(' · ')
    el.append(markers,label,line)
    el.title = label.textContent + '  /  ' + line.textContent
    el.setAttribute('aria-pressed', String(i === selected))
    el.onclick = () => {
      choose(i)
      $('#timeline [aria-pressed=true]').focus({preventScroll:true})
    }
    return el
  }))
  rail.scrollLeft = offset
}

function renderScene() {
  $('#scenes').replaceChildren(...project.scenes.map((s, i) => {
    const item = document.createElement('button')
    item.innerHTML = `<span>${number(i)}</span><div></div><small>${s.steps.length} ${s.steps.length === 1 ? 'step' : 'steps'}${i === 0 ? ' + navigation' : ''}</small>`
    item.querySelector('div').textContent = s.name || 'Untitled scene'
    if (i === selected) item.setAttribute('aria-current', 'step')
    item.onclick = () => {
      choose(i)
      $('#scenes [aria-current]').focus({ preventScroll: true })
      if (matchMedia('(max-width: 760px)').matches) $('.editor').scrollIntoView({block:'start'})
    }
    return item
  }))
  $('#count').textContent = project.scenes.length
  $('.index').textContent = number(selected)
  $('#scene-name').value = scene().name
  $('#line').value = scene().line
  $('#sort').replaceChildren(sorting(project.scenes, selected, 'scene'))
  $('#steps').replaceChildren(...scene().steps.map(renderStep))
  update()
  const rail = $('#timeline')
  const active = rail.children[selected]
  if (active.offsetLeft < rail.scrollLeft || active.offsetLeft + active.offsetWidth > rail.scrollLeft + rail.clientWidth)
    rail.scrollLeft = active.offsetLeft
}

function openProject(i) {
  library.active = i
  project = library.projects[i]
  previous = null
  selected = 0
  $('#projects').close()
  $('#name').value = project.name
  $('#url').value = project.url
  $('#effects').replaceChildren(...controls.map(([key, symbol, title, description]) => {
    const el = document.createElement('label')
    el.innerHTML = icon(symbol) + `<span>${title}</span><input type="checkbox" role="switch" aria-label="${title}"><small>${description}</small>`
    const input = el.querySelector('input')
    input.id = 'switch-'+key
    input.checked = project[key]
    input.onchange = () => { project[key] = input.checked; update() }
    return el
  }))
  $('video').pause()
  $('video').currentTime = 0
  renderScene()
  mode(!isSample())
}

for (const id of ['name', 'url']) {
  $('#' + id).oninput = event => { project[id] = event.target.value; update() }
}
$('#line').oninput = event => { scene().line = event.target.value; update() }
$('#scene-name').oninput = event => {
  scene().name = event.target.value
  $('#scenes [aria-current] div').textContent = scene().name || 'Untitled scene'
  update()
}
$('#add-scene').onclick = () => {
  selected = project.scenes.push({ name: 'New scene', line: '', steps: [step('pause')] }) - 1
  renderScene()
  $('#scene-name').select()
}
for (const [id, action] of [['add-step','click'],['focus-step','focus'],['callout','highlight']]) {
  $('#' + id).onclick = () => {
  scene().steps.push(step(action))
  renderScene()
  $('.step:last-child input').focus()
  }
}

const backups=setupBackup({
  download,open:openProject,
  insert(draft,meta) {
    const index=library.projects.length,prior=library.active
    library.projects.push(draft)
    library.entries[index]=meta
    library.active=index
    if (!persist()) {
      library.active=prior
      library.projects.pop()
      library.entries.length=index
      throw Error('Could not save the copy. Check browser space or reload if another tab changed your library.')
    }
    return index
  }
})
function renderLibrary() {
  $('#list').replaceChildren(...library.projects.map((p, i) => {
    const row = document.createElement('div')
    const meta = entry(i)
    const last = meta.versions.at(-1)
    const current = last && same(last.draft,p)
    const run = current && last.runs.at(-1)
    row.hidden = !p.name.toLowerCase().includes($('#find').value.toLowerCase().trim())
    const item = document.createElement('button')
    const cover = document.createElement('span')
    cover.className = 'cover'
    if (same(p,fixture())) cover.innerHTML = '<img alt="" src="/frame-1.png">'
    else {
      cover.innerHTML = icon('script')
      cover.append(String(p.name.trim() || 'D').slice(0,1).toUpperCase())
    }
    const text = document.createElement('span')
    text.className = 'details'
    const title = document.createElement('b')
    title.textContent = p.name || 'Untitled demo'
    const description = document.createElement('small')
    description.textContent = (meta.restored?'Restored copy · ':'')+(p.brand ? p.brand.name + '  ·  ' : '') + p.scenes.length + (p.scenes.length === 1 ? ' scene' : ' scenes')
    try {
      const count = toScenario(p).scenes.reduce((n,s) => n + s.steps.length,0)
      description.textContent += '  ·  ' + count + ' steps'
    } catch { description.textContent += '  ·  Incomplete' }
    text.append(title,description)
    const badge = document.createElement('span')
    badge.className = 'state'
    badge.textContent = run?.take && run.take === meta.approval?.take ? 'Approved' :
      run ? (run.manual ? 'Manual · ' : '')+run.status : current ? 'Version saved' : same(p,fixture()) ? 'Sample' : 'Draft'
    const modified = document.createElement('small')
    modified.textContent = meta.updated ? date(meta.updated) : 'Saved locally'
    item.append(cover,text,badge,modified)
    item.onclick = () => openProject(i)
    if (i === library.active) item.setAttribute('aria-current', 'true')
    const historyButton = button('Project history ' + (i+1),'repeat',() => {
      openProject(i)
      showHistory()
    })
    historyButton.append(' ' + meta.versions.length)
    const remove = button('Delete project ' + (i + 1), 'delete', () => {
      const linked = meta.links?.approved || meta.links?.review
      $('#remove-name').textContent = `“${title.textContent}” and its history will be removed from this browser.`+
        (linked?' Its viewing links will be revoked.':'')
      $('#confirm').showModal()
      $('#remove').onclick = async () => {
        if (linked) {
          $('#confirm').inert = true
          try { await revisions.revokeAll(meta) }
          catch (error) { $('#remove-name').textContent = 'Could not revoke the links. '+error.message; return }
          finally { $('#confirm').inert = false }
        }
        library.projects.splice(i, 1)
        library.entries.splice(i,1)
        if (!library.projects.length) library.projects.push(blank())
        $('#confirm').close()
        if (i === library.active) openProject(0)
        else {
          library.active = library.projects.indexOf(project)
          persist()
          renderLibrary()
        }
      }
    })
    remove.disabled = meta.versions.some(v=>v.pending)
    const backup=button('Back up '+title.textContent,'download',()=>backups.create(p,meta))
    backup.className='back-up'
    const caption=document.createElement('span')
    caption.textContent='Back up'
    backup.append(caption)
    row.append(item,backup,historyButton,remove)
    return row
  }))
  $('#empty').hidden = !!$('#list>div:not([hidden])')
}
function dashboard() {
  $('video').pause()
  $('#find').value = ''
  $('#import-status').hidden = true
  renderLibrary()
  $('#projects').showModal()
}
$('#library').onclick = () => { location.hash = 'projects' }
const openBrands = setupBrands({
  library, active:() => project, save:persist, download,
  apply(brand,defaults) {
    Object.assign(project,defaults,{brand})
    for (const [key, value] of Object.entries(defaults)) $('#switch-'+key).checked = value
    mode(true)
  }
})
$('#detach').onclick = () => {
  delete project.brand
  update()
}
const openReview = setupReview({
  editAssembly:(...args)=>restoreAssembly(...args),
  mask:(...args)=>recorder.mask(...args),
  approve:(...args)=>revisions.offerApproval(...args),
  versions: () => entry().versions,
  current: draft => same(project,draft),
  save:persist,
  download,
  edit(draft,ref) {
    if (!same(draft,project)) openProject(library.projects.push(structuredClone(draft))-1)
    choose(ref.index)
    const row = $('#steps').children[ref.editorStep]
    const target = ref.action === 'navigate' ? $('#url') : ref.editorStep < 0 ? $('#line') :
      row.querySelector('input') || row.querySelector('select')
    target.focus()
    target.scrollIntoView({block:'center'})
  }
})
function route() {
  if (location.hash !== '#brands' && $('#brands').open) {
    $('#brands .close').click()
    if ($('#brands').open) {
      history.replaceState(null,'','#brands')
      return
    }
  }
  if (location.hash !== '#review' && $('#review').open) {
    $('#review .close').click()
    if ($('#review').open) {
      history.replaceState(null,'','#review')
      return
    }
  }
  if (location.hash !== '#assemble' && $('#assembly').open) $('#assembly').close()
  if (location.hash === '#projects') dashboard()
  else $('#projects').close()
  if (location.hash === '#review') openReview()
  if (location.hash === '#brands') openBrands()
  if (location.hash === '#assemble' && !$('#assembly').open) $('#assemble').click()
}
window.onhashchange = route
$('#projects').onclose = () => {
  if (location.hash === '#projects') window.history.replaceState(null,'',location.pathname)
}
$('#find').oninput = renderLibrary
$('#cancel').onclick = () => $('#confirm').close()
$('#new').onclick = () => { openProject(library.projects.push(blank()) - 1); $('#name').select() }
$('#example').onclick = () => openProject(library.projects.push(fixture()) - 1)

async function readFile(input, limit = 2_000_000) {
  const file = input.files[0]
  input.value = ''
  if (!file || file.size > limit) throw Error('Select a JSON file under ' + limit/1e6 + ' MB.')
  try { return JSON.parse(await file.text()) }
  catch { throw Error('Choose a valid JSON file.') }
}
$('#import').onclick = () => $('#import-file').click()
$('#import-file').onchange = async event => {
  try {
    const draft = await importProject(await readFile(event.target,12_000_000))
    openProject(library.projects.push(draft)-1)
    mode(true)
  } catch (error) {
    $('#import-status').hidden = false
    $('#import-status').textContent = error.message
  }
}

function checkpoint() {
  const versions = entry().versions
  if (same(versions.at(-1)?.draft,project)) return false
  versions.push({at:Date.now(), draft:structuredClone(project), runs:[]})
  persist()
  return true
}
function latestTake() {
  const button = $('#latest-take')
  const versions = entry().versions
  const takes = listTakes(entry())
  const latest = takes[0]
  const pinned = revisions.approved()
  $('#approved-take').hidden = !pinned
  button.hidden = !latest || latest.run === pinned?.run
  if (!latest) return
  const {version,run} = latest
  const current = same(project,version.draft)
  button.innerHTML = icon(run.status === 'complete' ? 'play' : 'script')
  button.append(' ' + (run.status === 'complete' ? 'Latest take' : 'Last failure') +
    (current ? '' : ' · v' + (versions.indexOf(version)+1)))
  button.title = current ? 'Open the latest local result' : 'Open an earlier version. Your draft has changed.'
  button.onclick = () => recorder.showTake(version,run.take)
}
const recorder = setupRecorder({
  draft:()=>project, entries:()=>library.entries, save:persist, download,
  onFinish() {
    latestTake()
    if ($('#history').open) showHistory()
  },
  snapshot() {
    checkpoint()
    return entry().versions.at(-1)
  },
  review(version,report,file,take) {
    if ($('#assembly').open) $('#assembly').close()
    const index = library.entries.findIndex(meta => meta?.versions.includes(version))
    if (index >= 0 && index !== library.active) openProject(index)
    openReview(report,file,version,take)
  }
})
const restoreAssembly=setupAssembly({entry,projectDraft:()=>project,save:persist,recorder,listTakes})
const revisions = setupHistory({
  entry,project:()=>project,save:persist,refresh:latestTake,recorder,
  restoreAssembly,
  restore:draft=>openProject(library.projects.push(draft)-1)
})
const showHistory = revisions.show
$('#versions').onclick = () => showHistory()
$('#checkpoint').onclick = () => showHistory(checkpoint() ? 'Version added.' : 'This version is already saved.')
$('#run').onclick = () => $('#run-file').click()
$('#run-file').onchange = async event => {
  const current = project
  try {
    const report = await readFile(event.target)
    if (report?.kind==='imported') throw Error('Open the imported MP4 in Review. Importing footage does not run a script.')
    if (report?.kind==='assembly') throw Error('Open assemblies in Review to inspect their chapters.')
    if (report?.kind === 'masked') throw Error('Open masked copies in Review. No script ran during this edit.')
    if (report?.kind === 'supervised') throw Error('Open supervised footage in Review. A manual capture has no script to match.')
    const match = await findVersion(report,entry().versions)
    if (current !== project || !$('#history').open) return
    if (!match) throw Error('No saved version matches the exact script bytes in this report.')
    remember(match.version,report)
    if (!persist()) throw Error('Browser storage changed or is full. Export your project before reloading.')
    showHistory('Matched the exported script. Open Review to check the video.')
  } catch (error) { $('#info').textContent = error.message }
}

$('#export').onclick = () => {
  if ($('#json').classList.contains('invalid')) {
    mode(true)
    $('#json').focus()
    return
  }
  $('#voice-note').hidden = !project.voice
  $('#single-help').hidden = $('#save').hidden = $('#copy').hidden = !!project.brand
  $('#zip-help').hidden = $('#bundle').hidden = !project.brand
  $('#export-error').hidden = true
  $('#copy').innerHTML = icon('copy') + 'Copy script'
  $('#handoff').showModal()
}
function download(name, content) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(content instanceof Blob ? content : new Blob([content], { type: 'application/json' }))
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}
$('#project-file').onclick = async () => {
  try {
    download('demo.itsademo.json',encode(await portable(project)))
  } catch (error) {
    mode(true)
    $('#json').textContent = error.message
    $('#json').classList.add('invalid')
    $('#json').focus()
  }
}
$('#bundle').onclick = async () => {
  const snapshot = structuredClone(project)
  $('#bundle').disabled = true
  try {
    const zip = await bundle(snapshot)
    if (!$('#handoff').open || !same(snapshot,project)) return
    checkpoint()
    download('demo.zip',zip)
  } catch (error) {
    $('#export-error').textContent = error.message
    $('#export-error').hidden = false
  } finally { $('#bundle').disabled = false }
}
$('#save').onclick = () => {
  checkpoint()
  download('demo.json',encode(toScenario(project)))
}
$('#copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText(encode(toScenario(project)))
    checkpoint()
    $('#copy').textContent = 'Copied'
  } catch { $('#copy').textContent = 'Use download' }
}
openProject(library.active)
route()
