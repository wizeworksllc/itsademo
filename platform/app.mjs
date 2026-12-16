import '/ui.mjs'
import { access,authenticate } from '/access.mjs'
import { blank,readEditable } from '/model.mjs'

const $=id=>document.getElementById(id)
const form=$('recording'),dialog=$('review'),player=document.querySelector('video')
const status={queued:'Queued',preparing:'Starting',recording:'Recording',rendering:'Rendering',uploading:'Checking video',
  completed:'Ready',failed:'Failed',interrupted:'Interrupted',cancelling:'Stopping',cancelled:'Cancelled'}
const finished=['completed','failed','interrupted','cancelled']
let workspace,busy=false,refreshId=0,previous,signedIn=false
let space=sessionStorage.getItem('space'),project=sessionStorage.getItem('project')
const changes=new BroadcastChannel('itsademo-platform')
changes.onmessage=()=>location.reload()
function select(spaceId,projectId) {
  space=spaceId
  project=projectId
  for (const [key,value] of Object.entries({space,project}))
    if (value) sessionStorage.setItem(key,value)
    else sessionStorage.removeItem(key)
}
function signIn() {
  ++refreshId
  select(null,null)
  signedIn=false
  workspace=previous=null
  dialog.close()
  $('editor').close()
  $('list').replaceChildren()
  $('dashboard').hidden=$('account').hidden=true
  $('access').hidden=$('visitor').hidden=false
  $('password').value=''
}
$('logout').onclick=async()=>{
  try {
    await authenticate('sign-out')
    changes.postMessage('session')
    location.reload()
  } catch {error('Sign out failed. Check the connection and try again.')}
}
async function post(path,body={},file=false) {
  const res=await fetch('/v1/'+path,{method:'POST',headers:{'Content-Type':'application/json','X-Itsademo':'preview',
    ...(space?{'X-Workspace':space}:{}),...(project?{'X-Project':project}:{})},body:JSON.stringify(body)})
  if (res.status===401) signIn()
  if (!res.ok) throw Object.assign(Error((await res.json()).error || 'Request failed.'),{status:res.status})
  return file?res.blob():res.json()
}
function error(text='') {
  $('error').textContent=text
  $('error').hidden=!text
}
function el(tag,text) {
  const node=document.createElement(tag)
  node.textContent=text
  return node
}
function enable() {
  const target=form.elements.target.value
  const available=workspace?.runners.some(r=>r.target===target && r.online)
  $('record').disabled=busy || !available || !workspace.revision || workspace.jobs.some(j=>j.target===target && !finished.includes(j.state))
}
function row(job) {
  const article=el('article',''),title=el('div','')
  article.dataset.state=job.state
  const time=new Date(job.created).toLocaleTimeString([],{hour:'numeric',minute:'2-digit',second:'2-digit'})
  title.append(el('b',job.target==='device'?'Studio PC':'Cloud runner'),el('small',time+(job.seconds?' · '+job.seconds.toFixed(1)+'s':'')))
  const state=el('span',job.state==='recording' && job.scene!==null?'Scene '+(job.scene+1)+' of '+workspace.scenes.length:status[job.state])
  if (job.state==='uploading' && job.percent<100) state.textContent='Uploading '+(job.percent??0)+'%'
  state.className=job.state
  article.append(title,state)
  const path='jobs/'+job.id+'/'
  const ready=job.state==='completed'
  if (ready || !finished.includes(job.state)) {
    const action=el('button',ready?'Review':'Cancel')
    action.className='btn secondary'
    action.disabled=job.state==='cancelling'
    action.onclick=async()=>{
      action.disabled=true
      try {
        if (!ready) {
          await post(path+'cancel')
          return await refresh()
        }
        const media='/v1/media/'+space+'/'+project+'/'+job.id+'/'
        const stem='forma-'+job.id.slice(0,8)
        $('heading').textContent=title.querySelector('b').textContent+' · '+time
        $('download').download=stem+'.mp4'
        $('download').href=media+'download'
        player.src=media+'movie'
        $('report').onclick=async()=>{
          try {
            const link=el('a','')
            link.href=URL.createObjectURL(await post(path+'report',{},true))
            link.download=stem+'.run.json'
            link.click()
            setTimeout(()=>URL.revokeObjectURL(link.href),30000)
          } catch { dialog.close();error('Could not load this report. Try again.') }
        }
        dialog.showModal()
      } catch (e) {error(e.message)}
      finally {action.disabled=job.state==='cancelling'}
    }
    article.append(action)
  }
  return article
}
player.onerror=()=>{
  if (!dialog.open || !player.hasAttribute('src')) return
  dialog.close()
  error('Could not play this recording. Check your connection and try again.')
}
dialog.onclose=()=>{
  player.pause()
  player.removeAttribute('src')
  player.load()
  $('download').removeAttribute('href')
}
function showProjects(next) {
  $('access').hidden=$('visitor').hidden=true
  $('dashboard').hidden=$('account').hidden=false
  signedIn=true
  select(next.active.id,next.selected.id)
  $('identity').textContent=next.account.name
  $('identity').title=next.account.email
  $('project').textContent=next.selected.name
  const custom=!next.revision
  $('kind').textContent=custom?'Studio project':'Forma sample'
  $('edit').hidden=$('cover').hidden=form.hidden=custom
  $('custom').hidden=$('outline').hidden=!custom
  $('example').textContent=custom?next.scenes.length+(next.scenes.length===1?' scene':' scenes')+' · Version '+next.selected.version:
    'Creates “'+next.selected.example+'” in Forma.'
  $('studio').disabled=false
  for (const [id,selected] of [['spaces',space],['projects',project]]) {
    const menu=$(id)
    if (menu.dataset.version!==JSON.stringify(next[id])) {
      menu.dataset.version=JSON.stringify(next[id])
      menu.replaceChildren(...next[id].map(item=>new Option(item.name,item.id)))
    }
    menu.value=selected
  }
}
async function refresh() {
  const id=++refreshId
  try {
    const next=await post('workspace')
    if (id!==refreshId) return
    showProjects(next)
    if (!workspace || workspace.selected.id!==next.selected.id || workspace.selected.version!==next.selected.version)
      $('scenes').replaceChildren(...next.scenes.map(s=>el('li',s || 'Untitled scene')))
    workspace=next
    for (const runner of next.runners) {
      $(runner.target).textContent=runner.online?'Online':'Offline'
      $(runner.target).classList.toggle('online',runner.online)
    }
    const key=next.jobs.map(j=>[j.id,j.state,j.scene,j.percent].join('/')).join(',')
    if (key!==previous) {
      $('empty').hidden=!!next.jobs.length
      $('list').replaceChildren(...next.jobs.map(row))
      previous=key
    }
    if ($('error').textContent.startsWith('Reconnecting')) error()
    enable()
  } catch (e) {
    if (id!==refreshId) return
    if (e.status===404 && space) {
      select(null,null)
      return refresh()
    }
    if (!signedIn) {
      signIn()
      $('login-error').hidden=false
      $('login-error').textContent='Could not open the workspace. Reload and try again.'
      return
    }
    $('record').disabled=true
    error('Reconnecting to the preview. Existing recordings will stay in the queue.')
  }
}
async function switchTo(spaceId,projectId) {
  select(spaceId,projectId)
  workspace=previous=null
  $('list').replaceChildren()
  $('studio').disabled=$('record').disabled=true
  $('edit').disabled=$('new-space').disabled=$('new-project').disabled=true
  await refresh()
  $('edit').disabled=$('new-space').disabled=$('new-project').disabled=false
}
$('studio').onclick=()=>{if (workspace) location.assign('/studio')}
$('spaces').onchange=()=>switchTo($('spaces').value,null)
$('projects').onchange=()=>switchTo(space,$('projects').value)
function editor(kind) {
  if (!workspace) return
  const group=kind==='space',edit=kind==='edit'
  const current=workspace.selected
  $('edit-title').textContent=group?'New workspace':edit?'Edit project':'New project'
  $('template-row').hidden=group || edit
  $('template').value='forma'
  $('file').value=''
  $('title-label').textContent=group?'Workspace name':'Walkthrough title'
  $('title').value=edit?current.name:''
  $('template').onchange=()=>{
    const importing=$('template').value==='import',forma=$('template').value==='forma'
    $('file-row').hidden=!importing
    $('file').required=importing
    $('title-row').hidden=importing
    $('title').required=!importing
    $('example-row').hidden=group || !forma
    $('value').required=!group && forma
    $('edit-error').hidden=true
  }
  $('template').onchange()
  $('value').value=edit?current.example:'Brand refresh'
  $('edit-error').hidden=true
  $('editor').showModal()
  $('title').focus()
  $('details').onsubmit=async event=>{
    event.preventDefault()
    $('save').disabled=$('cancel-edit').disabled=true
    try {
      const name=$('title').value.trim()
      if ($('template').value!=='forma') {
        let draft={...blank(),name}
        if ($('template').value==='import') {
          const file=$('file').files[0]
          if (!file || file.size>2_000_000) throw Error('Choose a Studio project under 2 MB.')
          const input=JSON.parse(await file.text())
          if (input?.format==='itsademo.project.v2') throw Error('Remove the brand from a local copy before importing.')
          draft=readEditable(input)
          const url=URL.parse(draft.url)
          if (url?.username || url?.password) throw Error('Remove credentials from the starting URL before importing.')
        }
        const result=await post('projects/create',{draft})
        select(space,result.project)
        location.assign('/studio')
        return
      }
      const result=group?await post('workspaces/create',{name}):await post(edit?'projects/update':'projects/create',
        {name,example:$('value').value.trim(),version:current.version})
      $('editor').close()
      await switchTo(result.workspace || space,result.project)
    } catch (e) {
      $('edit-error').hidden=false
      $('edit-error').textContent=e instanceof SyntaxError?'Choose a valid Studio JSON file.':e.message
    } finally {$('save').disabled=$('cancel-edit').disabled=false}
  }
}
$('new-space').onclick=()=>editor('space')
$('new-project').onclick=()=>editor('new')
$('edit').onclick=()=>editor('edit')
$('cancel-edit').onclick=()=>$('editor').close()
$('editor').oncancel=e=>{if ($('save').disabled) e.preventDefault()}
form.onchange=enable
form.onsubmit=async event=>{
  event.preventDefault()
  if (busy || !workspace || $('record').disabled) return
  busy=true
  enable()
  error()
  const target=form.elements.target.value
  const body={revision:workspace.revision,request:crypto.randomUUID(),target}
  if (target==='device') body.device=workspace.runners.find(r=>r.target===target).id
  try {
    await post('jobs',body)
    await refresh()
    $('takes').scrollIntoView({block:'nearest'})
  } catch {error('Recording request unconfirmed. Check recent recordings before trying again.')}
  finally {busy=false;enable()}
}
const accountLink=await access(async()=>{
  changes.postMessage('session')
  await refresh()
})
if (accountLink) signIn()
else await refresh()
setInterval(()=>{if (signedIn) refresh()},1600)
