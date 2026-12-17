import '/ui.mjs'
import { endpoint } from '/private-channel.mjs'
import { privatePanel } from '/private-panel.mjs'
import { connections } from '/connections.mjs'
import { storagePanel } from '/storage-panel.mjs'
import { access,authenticate } from '/access.mjs'
import { blank,readEditable } from '/model.mjs'

const $=id=>document.getElementById(id)
const form=$('recording'),dialog=$('review'),player=document.querySelector('video')
const status={queued:'Queued',preparing:'Starting',recording:'Recording',rendering:'Rendering',uploading:'Checking video',
  completed:'Ready',failed:'Failed',interrupted:'Interrupted',cancelling:'Stopping',cancelled:'Cancelled'}
Object.assign(status,{awaiting:'Approve in the CLI',declined:'Declined',saved:'Saved on device'})
const finished=['completed','failed','interrupted','cancelled','declined','saved']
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
  $('private-panel').close()
  $('resource-panel').close()
  $('storage-confirm').close()
  $('storage-panel').close()
  $('editor').close()
  $('device-panel').close()
  $('computers').replaceChildren()
  delete $('computers').dataset.key
  $('device-list').replaceChildren()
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
  const res=await fetch('/v1/'+path,{method:'POST',signal:path.endsWith('/control')?AbortSignal.timeout(12000):undefined,
    headers:{'Content-Type':'application/json','X-Itsademo':'preview',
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
const panel=$('device-panel')
const selectedDevice=()=>form.querySelector('input[name=target]:checked')?.dataset.device
function showUsage(usage) {
  $('cloud-usage').hidden=!usage
  if (!usage) return false
  const {available,limit,started,reserved,availableAt}=usage
  const title='Cloud starts · '+available+' of '+limit+' available'
  if ($('starts-left').textContent!==title) $('starts-left').textContent=title
  const lines=[]
  if (!available && availableAt) {
    const time=new Date(availableAt).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit',second:'2-digit'})
    lines.push('Your next start is available on '+time+' (local time).')
  }
  if (reserved) lines.push(reserved===1?'One start is reserved for a waiting take.':reserved+' starts are reserved for waiting takes.')
  if (!available && reserved && started<limit) {
    const needed=started+reserved-limit+1
    lines.push('Cancel '+(needed===1?'a waiting take':needed+' waiting takes')+' to free a start.')
  }
  const help=$('starts-help')
  help.hidden=!lines.length
  if (help.textContent!==lines.join(' ')) help.textContent=lines.join(' ')
  return !available
}
function waitingProject() {
  const own=workspace?.cloudUsage?.waiting
  if (own) return own
  return {workspace:space,project:workspace?.recordingQueue?.nextProject}
}
function enable() {
  const target=form.elements.target.value,device=selectedDevice()
  const copied=target==='managed' && workspace?.siteCopy
  const live=target==='managed' && workspace?.live
  const managedCustom=!!(live || copied)
  $('private-option').hidden=!live
  $('connection-links').hidden=!live
  $('connections').hidden=!live || !workspace.manageResources
  const interactive=live && $('private-start').checked
  $('audience').hidden=target!=='managed'
  if (target!=='managed') $('visibility').value='private'
  $('visibility').disabled=busy
  $('audience-help').textContent=$('visibility').value==='public'?
    'Anyone with the link can watch without signing in. The video won’t be listed.':
    'Only people signed in to this workspace can watch. You can share it after review.'
  $('provider-option').hidden=!interactive || !workspace.microsoft
  const microsoft=interactive && workspace.microsoft && $('private-provider').value==='microsoft'
  $('record-label').textContent=interactive?'Open private browser':live?'Record live site':workspace?.selected.custom?'Request recording':'Start recording'
  if (workspace?.plan) $('plan').textContent=workspace.plan.steps+' steps · Revision '+workspace.revision.slice(0,12)+
    (!copied && workspace.plan.inputs?' · Includes clicks or inputs that may change live data.':'')
  for (const control of $('permissions').querySelectorAll('label,select')) control.hidden=managedCustom
  $('dependencies').hidden=!live || live.origins.length<2
  $('dependencies').textContent=live?'Also connects to '+live.origins.slice(1).join(', '):''
  const available=workspace?.runners.some(r=>r.target===target && (!device || r.id===device) && r.online)
  $('destination').textContent=device?(available?'Keep the CLI running. The MP4 and report will be saved in this workspace.':
    'Start itsademo device run on this computer to record.'):'You can close this tab after recording starts.'
  if (workspace?.plan && (!device || available)) {
    $('destination').textContent=microsoft?'Choose Microsoft in the app. You can type only at login.microsoftonline.com. Keep this tab open until recording starts.':
      interactive?'Sign in on this site and keep the tab open until recording starts. For Google or a trusted browser, use a paired computer.':
      live?'Runs signed out on the live site. The MP4 and report will be saved in this workspace.':
      copied?'Runs offline in a fresh browser. The MP4 and report will be saved in this workspace.':
      !device?'Choose a computer for this recording.':
      'Approve this take in the CLI within two minutes. '+($('storage').value==='local'?
        'Only job status returns to the workspace.':'Anyone with workspace access can review the recording.')
  }
  if (target==='managed' && workspace?.runners.some(r=>r.onDemand)) {
    if (available) $('destination').textContent='Starting a cloud browser can take a moment. '+$('destination').textContent
    else $('destination').textContent=live?'Cloud recording is temporarily offline. This page will update when it’s ready.':
      'Choose a supported public HTTPS project or use a paired computer.'
  } else if (target==='managed' && !available) $('destination').textContent='The cloud runner is offline. This page will update when it’s ready.'
  const noSpace=workspace?.storageFull && !(device && workspace.plan && $('storage').value==='local')
  if (noSpace) $('destination').textContent='Video storage is full. Open Storage & trash to free space.'
  const exhausted=showUsage(target==='managed' && workspace?.cloudUsage)
  const {running,waiting,limit}=workspace?.recordingQueue??{}
  const full=target==='managed' && running+waiting>=limit
  const queue=$('cloud-queue')
  queue.hidden=target!=='managed' || !(running || waiting)
  const message=queue.hidden?'':'In this workspace · '+running+' active · '+waiting+' waiting. '+
    (full?'The queue is full.'+(exhausted?'':' Wait for a take to finish or cancel a waiting take.'):'Cloud recordings run one at a time.')
  if (queue.textContent!==message) queue.textContent=message
  const next=waitingProject()
  $('view-queue').hidden=target!=='managed' || !next.project || next.project===project || busy
  $('record').disabled=busy || full || exhausted || noSpace || !available || !workspace.revision || (workspace.selected.custom && !device && !managedCustom) ||
    workspace.jobs.some(j=>!j.assembled && j.target===target && (!device || j.device===device) && !finished.includes(j.state))
  $('resource-inspect').disabled=!live || $('record').disabled
}
function renderRunners(runners) {
  const managed=runners.find(r=>r.target==='managed')
  $('managed').textContent=managed.onDemand?(managed.online?'On demand':'Unavailable'):managed.online?'Online':'Offline'
  $('managed').classList.toggle('online',managed.online)
  const computers=runners.filter(r=>r.target==='device')
  const key=JSON.stringify(computers)
  if ($('computers').dataset.key===key) return
  const selected=selectedDevice()
  $('computers').dataset.key=key
  $('computers').replaceChildren()
  $('device-list').replaceChildren()
  for (const computer of computers) {
    const label=el('label',''),input=el('input',''),info=el('span','')
    input.type='radio'
    input.name='target'
    input.value='device'
    input.dataset.device=computer.id
    input.checked=selected===computer.id
    const caption='CLI · '+computer.id.slice(0,8)
    info.append(el('b',computer.name),el('small',caption))
    const status=el('span',computer.online?'Online':'Offline')
    status.classList.toggle('online',computer.online)
    label.append(input,info,status)
    $('computers').append(label)
    const item=el('div',''),remove=el('button','Revoke'),description=el('div','')
    description.append(el('b',computer.name),el('small',caption+' · '+status.textContent))
    remove.onclick=()=>reviewDevice(computer,true)
    item.append(description,remove)
    $('device-list').append(item)
  }
}
let decision
function resetDevice(note='') {
  decision=null
  $('pair-code').value=''
  $('pair-form').hidden=$('device-list').hidden=false
  $('device-confirm').hidden=true
  $('device-note').textContent=note
}
$('devices').onclick=$('pair-link').onclick=$('pair-custom').onclick=()=>{
  if (!workspace) return
  resetDevice()
  panel.querySelector('code').textContent=(location.hostname==='127.0.0.1'?
    'Set ITSADEMO_PREVIEW_ORIGIN to '+location.origin+' in your terminal first.\n':'')+'itsademo device pair "My computer"'
  $('device-workspace').textContent=workspace.active.name+' · '+space.slice(0,8)
  panel.showModal()
  $('pair-code').focus()
}
panel.querySelector('.close').onclick=()=>panel.close()
panel.onclose=()=>resetDevice()
function reviewDevice(computer,revoke=false) {
  decision={id:computer.id,revoke,space}
  $('pair-form').hidden=$('device-list').hidden=true
  $('device-confirm').hidden=false
  $('device-note').textContent=''
  $('device-question').textContent=(revoke?'Revoke access for ':'Pair ')+computer.name+'?'
  $('device-scope').textContent=revoke?'This stops active recordings on this computer and cancels its queued jobs. Saved videos stay in the workspace.':
    'While the CLI is running, this workspace can record Forma automatically. Custom projects require approval in the terminal for each site, browser and storage choice.'
  $('decline').textContent=revoke?'Keep device':'Decline'
  $('approve').textContent=revoke?'Revoke access':'Approve pairing'
  $('decline').focus()
}
$('pair-form').onsubmit=async event=>{
  event.preventDefault()
  const current=space
  $('lookup').disabled=true
  try {
    const computer=await post('devices/review',{code:$('pair-code').value})
    if (panel.open && current===space) reviewDevice(computer)
  } catch (e) {$('device-note').textContent=e.message}
  finally {$('lookup').disabled=false}
}
async function decide(approve) {
  if (!decision || decision.space!==space) return
  const {id,revoke}=decision
  if (revoke && !approve) return resetDevice()
  $('approve').disabled=$('decline').disabled=true
  try {
    await post(revoke?'devices/revoke':'devices/decide',{id,approve})
    resetDevice(revoke?'Access revoked.':approve?'Confirm in your terminal, then run itsademo device run.':'Pairing declined.')
    await refresh()
  } catch (e) {resetDevice(e.message)}
  finally {$('approve').disabled=$('decline').disabled=false}
}
$('approve').onclick=()=>decide(true)
$('decline').onclick=()=>decide(false)
let reviewing
async function sharing(id,visibility) {
  const request=reviewing={id}
  const toggle=$('change-access'),copy=$('copy-link'),note=$('audience-note'),url=$('share-url')
  const controls=$('sharing')
  controls.hidden=workspace.active.role!=='owner'
  if (controls.hidden) return
  toggle.hidden=copy.hidden=url.hidden=true
  url.value=''
  $('audience-label').textContent='Checking access…'
  note.textContent=''
  try {
    const data=await post('jobs/'+id+'/visibility',{visibility})
    if (reviewing!==request) return
    const shared=data.visibility==='public'
    $('audience-label').textContent=shared?'Public · Anyone with the link':'Private · Workspace only'
    note.textContent=shared?'Anyone with the link can watch. The video is unlisted.':'Only members of this workspace can watch.'
    toggle.hidden=false
    toggle.textContent=shared?'Make private':'Create public link'
    toggle.onclick=()=>sharing(id,shared?'private':'public')
    copy.hidden=!shared
    copy.onclick=async()=>{
      try {
        await navigator.clipboard.writeText(data.url)
        if (reviewing===request) note.textContent='Public watch link copied.'
      } catch {
        if (reviewing!==request) return
        url.hidden=false
        url.value=data.url
        url.select()
        note.textContent='Copy the selected link.'
      }
    }
    if (visibility) await refresh()
  } catch {
    if (reviewing!==request) return
    $('audience-label').textContent='Access unconfirmed'
    toggle.hidden=false
    toggle.textContent='Check access'
    toggle.onclick=()=>sharing(id)
  }
}
function row(job) {
  const article=el('article',''),title=el('div','')
  article.dataset.job=job.id
  article.dataset.state=job.state
  const time=new Date(job.created).toLocaleTimeString([],{hour:'numeric',minute:'2-digit',second:'2-digit'})
  const computer=workspace.runners.find(r=>r.id===job.device)
  const source=job.device==='studio-pc'?'Studio PC':computer?.name??'Device '+job.device?.slice(0,8)
  title.append(el('b',job.assembled?'Assembled video':job.target==='device'?source:'Cloud runner'),el('small',time+(job.seconds?' · '+job.seconds.toFixed(1)+'s':'')))
  if (job.storage) title.append(el('small',job.id.slice(0,8)+' · '+(job.profile?'Site profile':'Fresh browser')+
    ' · '+(job.storage==='local'?'Device only':'Workspace')))
  if (job.snapshot) title.append(el('small','Offline copy · '+job.snapshot.slice(0,12)))
  if (job.storage!=='local' && (job.state==='completed' || !finished.includes(job.state))) {
    const badge=el('small',job.visibility==='public'?'Public · Link only':'Private')
    badge.className='audience-badge '+job.visibility
    title.append(badge)
  }
  if (job.mediaFull) title.append(el('small',job.assembled?'Not enough storage for the export. Free space before exporting again.':
    'Not enough storage to save this take. Check what the recording changed before repeating it.'))
  if (job.live) title.append(el('small',job.interactive?'Live site · Private sign-in':'Live site · Signed out'))
  if (job.blocked) title.append(el('small',job.live?'A page, window or download was blocked. For Google or a trusted browser, use a paired computer.':
    'The page requested something outside the approved copy. Check the included files or use a paired computer.'))
  const state=el('span',job.state==='recording' && job.scene!==null?'Scene '+(job.scene+1)+' of '+workspace.scenes.length:status[job.state])
  if (job.state==='uploading' && job.percent<100) state.textContent='Uploading '+(job.percent??0)+'%'
  if (job.interactive && job.state==='preparing') state.textContent='Private sign-in'
  if (job.assembled && job.state==='queued') state.textContent='Waiting for renderer'
  if (!job.assembled && job.target==='managed' && job.state==='queued') state.textContent='Waiting for a cloud browser'
  if (job.assembled && job.state==='interrupted') title.append(el('small','Open Assemble to create a new export.'))
  state.className=job.state
  article.append(title,state)
  if (job.state==='interrupted' && job.target==='managed' && !job.assembled) {
    const current=workspace.revision===job.revision
    const note=el('div','')
    note.className='interruption'
    if (Number.isInteger(job.scene)) {
      const label=current && workspace.scenes[job.scene]
      note.append(el('b','Last reported scene '+(job.scene+1)+(label?' · '+label:'')))
    }
    note.append(el('p',job.live?
      'No video was saved. Some actions may have finished. Check the app for changes before recording again.':
      'No video was saved. Start a new recording when the cloud runner is online.'))
    if (job.interactive) note.append(el('p','Open a new private browser if you need to sign in again.'))
    if (workspace.selected.custom) {
      const link=el('a',current?'Review steps in Studio':'Open current draft in Studio')
      link.href='/studio#'+encodeURIComponent(workspace.active.id)+'/'+encodeURIComponent(workspace.selected.id)
      note.append(link)
    }
    article.append(note)
  }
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
        const stem='recording-'+job.id.slice(0,8)
        $('heading').textContent=title.querySelector('b').textContent+' · '+time
        $('download').download=stem+'.mp4'
        $('download').href=media+'download'
        player.src=media+'movie'
        $('edit-take').onclick=()=>location.assign('/studio#'+space+'/'+project+'/review/'+job.id)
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
        sharing(job.id)
      } catch (e) {error(e.message)}
      finally {action.disabled=job.state==='cancelling'}
    }
    article.append(action)
  }
  if (job.blockedSites) {
    const note=el('div',''),review=el('button','Review blocked sites ('+job.blockedSites+')')
    note.className='connection-note'
    note.append(el('span',ready?'Something missing in the video?':'Missing data or images?'),review)
    review.onclick=async()=>{
      const opened=workspace
      review.disabled=true
      try {
        const {sites}=await post(path+'suggestions')
        if (review.isConnected && opened.selected.id===workspace?.selected.id &&
            opened.selected.version===workspace.selected.version && opened.live.id===workspace.live?.id)
          manage(sites,true)
      } catch (e) {if (review.isConnected) error(e.message)}
      finally {review.disabled=false}
    }
    article.append(note)
  }
  return article
}
player.onerror=()=>{
  if (!dialog.open || !player.hasAttribute('src')) return
  dialog.close()
  error('Could not play this recording. Check your connection and try again.')
}
dialog.onclose=()=>{
  reviewing=null
  $('share-url').value=''
  $('copy-link').onclick=$('change-access').onclick=null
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
  $('manage-storage').hidden=next.active.role!=='owner'
  $('identity').title=next.account.email
  $('project').textContent=next.selected.name
  const custom=next.selected.custom
  const cloud=!custom || !!next.siteCopy || !!next.live
  const setup=!cloud && (!next.plan || !next.runners.some(r=>r.target==='device'))
  $('kind').textContent=custom?'Studio project':'Forma sample'
  $('edit').hidden=$('cover').hidden=custom
  $('cloud').hidden=!cloud
  $('cloud-detail').textContent=next.live?'Live site · Fresh browser':
    next.siteCopy?'Offline copy · '+new Date(next.siteCopy.captured).toLocaleDateString():'Forma test · Local simulation'
  $('outline').hidden=!custom
  $('custom').hidden=!setup
  form.hidden=setup
  $('permissions').hidden=!custom
  if (setup) {
    $('custom-title').textContent=next.issue?'Finish your draft':'Record on a computer'
    $('custom-help').textContent=next.issue?next.issue+' Open Studio to continue.':
      'Pair the computer that will run this walkthrough. You’ll approve the site, browser and storage choice in its terminal.'
    $('pair-custom').hidden=!!next.issue
  }
  if (!workspace || workspace.selected.id!==next.selected.id || workspace.revision!==next.revision ||
      workspace.siteCopy?.sha256!==next.siteCopy?.sha256 || workspace.live?.id!==next.live?.id ||
      workspace.microsoft?.id!==next.microsoft?.id) {
    $('session-mode').value='fresh'
    $('visibility').value='private'
    $('private-start').checked=false
    $('private-provider').value='site'
    $('storage').value='local'
    for (const radio of form.querySelectorAll('[name=target]')) radio.checked=cloud && radio.value==='managed'
  }
  if (next.plan) {
    $('site').textContent=next.plan.site
    $('session-mode').options[1].disabled=!next.plan.site.startsWith('https://')
  }
  $('example').textContent=custom?next.scenes.length+(next.scenes.length===1?' scene':' scenes')+' · Version '+next.selected.version:
    'Creates “'+next.selected.example+'” in Forma.'
  if (next.brand) $('example').textContent+=' · Brand · '+next.brand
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
    renderRunners(next.runners)
    const key=next.revision+'|'+next.jobs.map(j=>[j.id,j.state,j.scene,j.percent,j.blockedSites,j.visibility].join('/')).join(',')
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
$('manage-storage').onclick=()=>{if (workspace) storagePanel(workspace.active,post,refresh,()=>space)}
$('assemble').onclick=()=>{if (workspace) location.assign('/studio#'+space+'/'+project+'/assemble')}
$('spaces').onchange=()=>switchTo($('spaces').value,null)
$('projects').onchange=()=>switchTo(space,$('projects').value)
$('view-queue').onclick=async()=>{
  const next=waitingProject()
  if (!next.project || busy) return
  await switchTo(next.workspace,next.project)
  if (workspace?.selected.id===next.project) $('takes').focus()
}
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
        let draft={...blank(),name},kit
        if ($('template').value==='import') {
          const file=$('file').files[0]
          if (!file || file.size>11_000_000) throw Error('Choose a Studio project under 11 MB including artwork.')
          const input=JSON.parse(await file.text())
          const branded=input?.format==='itsademo.project.v2'
          if (branded) {
            if (!input.brand) throw Error('This file is missing its brand kit.')
            kit=input.brand
          }
          draft=readEditable(branded?input.project:input)
          const url=URL.parse(draft.url)
          if (url?.username || url?.password) throw Error('Remove credentials from the starting URL before importing.')
        }
        const result=await post('projects/create',{draft,kit})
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
function manage(suggestions=[],fromTake=false) {
  const opened=workspace
  if (!opened?.manageResources) return
  const current=()=>opened.selected.id===workspace?.selected.id && opened.active.id===workspace.active.id &&
    opened.selected.version===workspace.selected.version && opened.live.id===workspace.live?.id && workspace.manageResources
  connections(opened.live.origins,suggestions,async origins=>{
    if (!current()) throw Error('The project changed. Reopen site connections.')
    await post('projects/resources',{version:opened.selected.version,site:opened.plan.site,origins})
    await refresh()
  },()=>{
    if (!current()) throw Error('The project changed. Reopen site connections.')
    if (form.elements.target.value!=='managed') throw Error('Select Cloud runner to check this site.')
    $('private-start').checked=true
    $('visibility').value='private'
    enable()
    form.requestSubmit()
  },fromTake)
}
$('connections').onclick=()=>manage()
form.onchange=enable
form.onsubmit=async event=>{
  event.preventDefault()
  if (busy || !workspace || $('record').disabled) return
  busy=true
  enable()
  error()
  const target=form.elements.target.value
  const body={revision:workspace.revision,request:crypto.randomUUID(),target}
  if (target==='managed') body.visibility=$('visibility').value
  if (target==='device') body.device=selectedDevice()
  if (target==='managed' && workspace.siteCopy) body.snapshot=workspace.siteCopy.sha256
  if (target==='managed' && workspace.live) body.live=workspace.live.id
  if (workspace.plan && target==='device') {
    body.profile=$('session-mode').value==='profile'
    body.storage=$('storage').value
  }
  try {
    const opened=workspace
    const site=workspace.plan?.site
    const provider=body.live && $('private-start').checked && $('private-provider').value==='microsoft'?workspace.microsoft:null
    if (provider) body.live=provider.id
    const session=body.live && $('private-start').checked?await endpoint():null
    if (session) body.controller=session.publicKey
    const job=await post('jobs',body)
    $('visibility').value='private'
    let review
    if (session) {
      try {review=await privatePanel(post,job,session,site,provider?.signin[0],opened.manageResources)}
      catch {error('The private browser disconnected or timed out. Check recent recordings before starting another take.')}
    }
    await refresh()
    if (review && opened.selected.id===workspace?.selected.id && opened.live.id===workspace.live?.id) {
      manage(review)
      return
    }
    $('takes').scrollIntoView({block:'nearest'})
  } catch (e) {error(e.status && e.status<500?e.message:'Recording request unconfirmed. Check recent recordings before trying again.')}
  finally {busy=false;if (workspace) enable()}
}
const accountLink=await access(async()=>{
  changes.postMessage('session')
  await refresh()
})
if (accountLink) signIn()
else await refresh()
setInterval(()=>{if (signedIn) refresh()},1600)
