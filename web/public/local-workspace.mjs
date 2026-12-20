import { icon } from './ui.mjs'
import { setupReview } from './review.mjs'
import { setupAssembly } from './assembly.mjs'
import { setupBackup } from './backup.mjs'
import { setupRecorder } from './record.mjs'
import { setupHistory,listTakes } from './history.mjs'
import { setupBrands } from './brands.mjs'
import { bundle, importProject, portable } from './brand-kit.mjs'
import { findVersion, remember } from './evidence.mjs'
import { blank, sample, toScenario } from './model.mjs'
import { setupEditor,button,download } from './editor.mjs'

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
let project
library.entries ??= []
const entry = (i = library.active) => library.entries[i] ??= { versions:[] }
const same = (a,b) => JSON.stringify(a) === JSON.stringify(b)
const date = at => new Date(at).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'})
let previous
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

const {openDraft,mode,update,choose} = setupEditor({persist:editorChanged,checkpoint,portable,bundle})
function editorChanged() {
  latestTake()
  $('#attached-name').textContent = project.brand?.name || 'Choose brand'
  $('#detach').hidden = !project.brand
  if (!same(previous,project)) {
    if (previous || !entry().updated) entry().updated = Date.now()
    previous = structuredClone(project)
  }
  persist()
}
function openProject(i) {
  library.active = i
  project = library.projects[i]
  previous = null
  $('#projects').close()
  openDraft(project)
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
if(location.origin==='http://127.0.0.1:4174')$('#account-desk').href='http://127.0.0.1:4175/workspace'
$('#move-export').onclick=()=>$('#project-file').click()
$('#share-current').onclick=()=>$('#share-links').click()
$('#reset-find').onclick=()=>{$('#find').value='';renderLibrary();$('#find').focus()}
function renderLibrary() {
  $('#list').replaceChildren(...library.projects.map((p, i) => {
    const row = document.createElement('div')
    const meta = entry(i)
    const last = meta.versions.at(-1)
    const current = last && same(last.draft,p)
    const run = current && last.runs.at(-1)
    const query=$('#find').value.toLowerCase().trim()
    row.hidden = ![p.name,p.brand?.name,p.url].some(value=>value?.toLowerCase().includes(query))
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
      toScenario(p) // Validate without counting generated navigation and narration.
      const count = p.scenes.reduce((n,s) => n + s.steps.length,0)
      description.textContent += '  ·  ' + count + (count === 1 ? ' step' : ' steps')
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
  const found=document.querySelectorAll('#list>div:not([hidden])').length
  $('#matches-local').textContent=found+' of '+library.projects.length+(library.projects.length===1?' project':' projects')
  $('#empty').hidden = found>0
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

openProject(library.active)
route()
