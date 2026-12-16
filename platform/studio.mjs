import { setupEditor,download } from './editor.mjs'
import { setupBrands } from './brands.mjs'
import { useWorkspaceBrands,loadKit,bundle } from './brand-kit.mjs'
import { readEditable } from './model.mjs'
import { icon } from './ui.mjs'

const $=selector=>document.querySelector(selector)
const link=/^#([a-f0-9-]{36})\/([a-f0-9-]{36})(?:\/(assemble|review)(?:\/([a-f0-9-]{36}))?)?$/.exec(location.hash)
const space=link?.[1] || sessionStorage.getItem('space')
const project=link?.[2] || sessionStorage.getItem('project')
const status=$('#status'),save=$('#record'),warning=$('#sync-warning')
const changes=new BroadcastChannel('itsademo-platform')
let saved,current,version,timer,pending,conflict=false,closed=false
const dirty=()=>current!==saved || !!pending

// Keep the scope fixed for this page, even if the account cookie changes.
function leave() {
  closed=true
  clearTimeout(timer)
  document.body.hidden=true
  location.replace('/')
}
changes.onmessage=leave
window.addEventListener('pageshow',event=>{if (event.persisted) location.reload()})
window.addEventListener('beforeunload',event=>{
  if (!closed && dirty()) {event.preventDefault();event.returnValue=true}
})
async function request(action,body={},group='projects') {
  const response=await fetch('/v1/'+group+'/'+action,{method:'POST',headers:{
    'Content-Type':'application/json','X-Itsademo':'preview','X-Workspace':space,'X-Project':project
  },body:JSON.stringify(body),signal:AbortSignal.timeout(group==='brands'?60000:15000)})
  if (response.status===401 || (group==='projects' && response.status===404)) leave()
  const data=await response.json()
  if (!response.ok) throw Object.assign(Error(data.error),{status:response.status})
  return data
}

function warn(text,stale=false) {
  conflict=stale
  warning.hidden=false
  $('#sync-warning span').textContent=text
  $('#keep-copy').hidden=!stale || !dirty()
  $('#reload-draft').hidden=!stale
  status.textContent=stale?'Newer version available':'Unsaved changes'
  save.disabled=stale
}
function ready() {
  warning.hidden=true
  save.textContent='Done'
  save.disabled=false
  status.textContent='Saved in workspace · v'+version
}
function persist(draft) {
  const json=JSON.stringify(draft)
  if (current===json) return
  current=json
  clearTimeout(timer)
  if (conflict) {
    $('#keep-copy').hidden=!dirty()
    return
  }
  if (pending) return
  if (!dirty()) return ready()
  status.textContent='Unsaved changes'
  save.textContent='Save now'
  save.disabled=false
  timer=setTimeout(flush,450)
}

// Serialize writes and drain edits made while a previous save was in flight.
function flush() {
  clearTimeout(timer)
  if (pending) return pending
  if (closed || conflict) return Promise.resolve(false)
  if (!dirty()) return Promise.resolve(true)
  save.disabled=true
  warning.hidden=true
  status.textContent='Saving…'
  pending=(async()=>{
    try {
      while (!closed && current!==saved) {
        const snapshot=current
        const draft=JSON.parse(snapshot)
        const url=URL.parse(draft.url)
        if (url?.username || url?.password) throw Error('Remove credentials from the starting URL.')
        const result=await request('update',{draft,version})
        version=result.version
        saved=snapshot
        output(result.recordable,result.custom)
      }
      ready()
      return !closed
    } catch (error) {
      if (error.status===409) warn('Another tab or device saved a newer version. Keep your edits in a new project or reload the saved version.',true)
      else warn(error.name==='TypeError' || error.name==='TimeoutError'?
        'Save failed. Check your connection and choose Save now, or download a project file.':error.message)
      return false
    }
  })().finally(()=>{pending=null})
  return pending
}
function output(recordable,custom) {
  $('.output dd:last-child').textContent=recordable?(custom?'Paired device or CLI':'Workspace or CLI'):'Draft'
  $('.output .hint').textContent=(!recordable?'Check the starting URL and finish your steps to record. ':
    custom?'Choose Done to request a recording on a paired computer. ':'Return to the workspace to record Forma. ')+
    'Edits save to this workspace. Keep passwords and private links out of your draft.'
}
async function checkVersion() {
  if (closed || pending || conflict || !version || document.hidden) return
  const before=version
  try {
    const result=await request('version')
    if (!pending && before===version && result.version!==version) {
      clearTimeout(timer)
      warn('Another tab or device saved a newer version. Reload it before continuing, or save your edits as a new project.',true)
    }
  } catch { /* A failed read must never overwrite an unsaved draft. */ }
}
async function mount() {
  if (!space || !project) return leave()
  document.body.classList.add('workspace-editor')
  $('main').inert=true
  for (const el of document.querySelectorAll('.review-link,#assemble,#versions,.learn'))
    el.hidden=true
  $('#library').innerHTML=icon('back')+'<span>Workspace</span>'
  save.textContent='Save now'
  save.disabled=true
  $('#export').disabled=true
  status.textContent='Opening project…'
  const data=await request('open')
  sessionStorage.setItem('space',space)
  sessionStorage.setItem('project',project)
  history.replaceState(null,'','#'+space+'/'+project)
  version=data.version
  saved=current=JSON.stringify(data.draft)
  $('#library span').textContent=data.workspace
  $('#library').title='Return to '+data.workspace
  $('#library').onclick=async()=>{
    if (!dirty() || await flush()) location.assign('/')
  }
  $('header a').onclick=event=>{
    event.preventDefault()
    $('#library').click()
  }
  save.onclick=()=>dirty()?flush():location.assign('/')
  $('#reload-draft').onclick=()=>location.reload()
  $('#keep-copy').onclick=async()=>{
    $('#keep-copy').disabled=true
    $('main').inert=true
    try {
      const draft=JSON.parse(current)
      draft.name=(draft.name.trim() || 'Untitled demo').slice(0,83)+' (copy)'
      const copy=await request('create',{draft})
      sessionStorage.setItem('project',copy.project)
      history.replaceState(null,'','#'+space+'/'+copy.project)
      closed=true
      location.reload()
    } catch (error) {
      warn('Could not save a copy. '+error.message,true)
      $('#keep-copy').disabled=false
      $('main').inert=false
    }
  }
  const brandRequest=(action,body)=>request(action,body,'brands')
  useWorkspaceBrands(id=>brandRequest('open',{id}))
  async function portable({brand,...fields}) {
    const project=readEditable(fields)
    return brand?{format:'itsademo.project.v2',project,brand:await loadKit(brand)}:project
  }
  const editor=setupEditor({persist,checkpoint:flush,portable,bundle})
  const library={}
  function showBrand() {
    $('#attached-name').textContent=data.draft.brand?.name || 'Choose brand'
    $('#detach').hidden=!data.draft.brand
  }
  const openBrands=setupBrands({library,active:()=>data.draft,download,
    async publish(selected,kit) {
      const previous=library.brands.some(ref=>ref.id===selected)?selected:null
      const next=await brandRequest(kit?'save':'remove',{version:library.version,previous,kit})
      Object.assign(library,next)
    },
    apply(brand,defaults) {
      Object.assign(data.draft,defaults,{brand})
      for (const [key,value] of Object.entries(defaults)) $('#switch-'+key).checked=value
      showBrand()
      editor.mode(true)
      flush()
    }
  })
  $('#brand-link').onclick=$('#attached-name').onclick=async event=>{
    event.preventDefault()
    try {
      Object.assign(library,await brandRequest('library'))
      if (!closed) openBrands()
    } catch (error) {status.textContent=error.message}
  }
  $('#detach').onclick=()=>{
    delete data.draft.brand
    showBrand()
    editor.update()
  }
  showBrand()
  editor.openDraft(data.draft)
  output(data.recordable,data.custom)
  $('main').inert=false
  $('#export').disabled=false
  ready()
  try {
    const {workspaceCuts}=await import('./workspace-cuts.mjs')
    await workspaceCuts({space,project,flush,leave,route:link?.[3],jobId:link?.[4],
      projectDraft:()=>JSON.parse(current),closed:()=>closed})
  } catch {
    status.textContent='Recording tools unavailable. Reload to retry.'
  }
  document.addEventListener('visibilitychange',()=>{
    if (document.hidden) flush()
    else checkVersion()
  })
  setInterval(checkVersion,15000)
}
mount().catch(()=>{
  status.textContent='Could not open this project. Reload to try again.'
  $('#library').onclick=()=>location.assign('/')
})
