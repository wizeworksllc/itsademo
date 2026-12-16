import '/ui.mjs'

const $=id=>document.getElementById(id)
const form=$('recording'),dialog=$('review'),player=document.querySelector('video')
const status={queued:'Queued',preparing:'Starting',recording:'Recording',rendering:'Rendering',uploading:'Checking video',
  completed:'Ready',failed:'Failed',interrupted:'Interrupted',cancelling:'Stopping',cancelled:'Cancelled'}
const finished=['completed','failed','interrupted','cancelled']
let workspace,busy=false,refreshId=0,previous,signup=false,signedIn=false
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
async function authenticate(path,body={}) {
  const res=await fetch('/api/auth/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
  if (!res.ok) {
    const message=(await res.json().catch(()=>null))?.message
    throw Error(res.status===429?'Too many attempts. Please wait a minute.':message || 'Unable to sign in. Check your details.')
  }
}
$('toggle').onclick=()=>{
  signup=!signup
  $('access-title').textContent=signup?'Create your account':'Welcome back'
  $('intro').textContent=signup?'Start with a private workspace on this computer.':'Sign in to your ItsaDemo! workspace.'
  $('prompt').textContent=signup?'Already a member?':'New to ItsaDemo?'
  $('toggle').textContent=signup?'Sign in':'Create account'
  $('enter').textContent=signup?'Create account':'Sign in'
  $('minimum').hidden=$('name-row').hidden=!signup
  $('person').required=signup
  $('password').autocomplete=signup?'new-password':'current-password'
  $('password').minLength=signup?12:1
  $('login-error').hidden=true
}
$('login').onsubmit=async event=>{
  event.preventDefault()
  $('enter').disabled=$('toggle').disabled=true
  $('login-error').hidden=true
  try {
    const payload={email:$('email').value.trim(),password:$('password').value}
    if (signup) {
      payload.name=$('person').value.trim()
      if (!payload.name) throw Error('Enter your name.')
    }
    await authenticate(signup?'sign-up/email':'sign-in/email',payload)
    $('login').reset()
    changes.postMessage('session')
    await refresh()
  } catch (e) {
    $('login-error').hidden=false
    $('login-error').textContent=e.message
  } finally {$('enter').disabled=$('toggle').disabled=false}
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
  $('record').disabled=busy || !available || workspace.jobs.some(j=>j.target===target && !finished.includes(j.state))
}
function row(job) {
  const article=el('article',''),title=el('div','')
  article.dataset.state=job.state
  const time=new Date(job.created).toLocaleTimeString([],{hour:'numeric',minute:'2-digit',second:'2-digit'})
  title.append(el('b',job.target==='device'?'Studio PC':'Cloud runner'),el('small',time+(job.seconds?' · '+job.seconds.toFixed(1)+'s':'')))
  const state=el('span',job.state==='recording' && job.scene!==null?'Scene '+(job.scene+1)+' of '+workspace.scenes.length:status[job.state])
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
        const blob=await post(path+'movie',{},true)
        const stem='forma-'+job.id.slice(0,8)
        $('heading').textContent=title.querySelector('b').textContent+' · '+time
        $('download').download=stem+'.mp4'
        $('download').href=player.src=URL.createObjectURL(blob)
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
dialog.onclose=()=>{
  player.pause()
  URL.revokeObjectURL(player.src)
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
  $('example').textContent='Creates “'+next.selected.example+'” in Forma.'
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
    if (!workspace || workspace.revision!==next.revision)
      $('scenes').replaceChildren(...next.scenes.map(s=>el('li',s)))
    workspace=next
    for (const runner of next.runners) {
      $(runner.target).textContent=runner.online?'Online':'Offline'
      $(runner.target).classList.toggle('online',runner.online)
    }
    const key=next.jobs.map(j=>[j.id,j.state,j.scene].join('/')).join(',')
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
  $('record').disabled=true
  $('edit').disabled=$('new-space').disabled=$('new-project').disabled=true
  await refresh()
  $('edit').disabled=$('new-space').disabled=$('new-project').disabled=false
}
$('spaces').onchange=()=>switchTo($('spaces').value,null)
$('projects').onchange=()=>switchTo(space,$('projects').value)
function editor(kind) {
  if (!workspace) return
  const group=kind==='space',edit=kind==='edit'
  const current=workspace.selected
  $('edit-title').textContent=group?'New workspace':edit?'Edit project':'New Forma project'
  $('title-label').textContent=group?'Workspace name':'Walkthrough title'
  $('title').value=edit?current.name:''
  $('example-row').hidden=group
  $('value').required=!group
  $('value').value=edit?current.example:'Brand refresh'
  $('edit-error').hidden=true
  $('editor').showModal()
  $('title').focus()
  $('details').onsubmit=async event=>{
    event.preventDefault()
    $('save').disabled=$('cancel-edit').disabled=true
    try {
      const name=$('title').value.trim()
      const result=group?await post('workspaces/create',{name}):await post(edit?'projects/update':'projects/create',
        {name,example:$('value').value.trim(),version:current.version})
      $('editor').close()
      await switchTo(result.workspace || space,result.project)
    } catch (e) {
      $('edit-error').hidden=false
      $('edit-error').textContent=e.message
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
await refresh()
setInterval(()=>{if (signedIn) refresh()},1600)
