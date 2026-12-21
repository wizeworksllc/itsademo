import {esc,ic,btn,tag,ask,notify,recorderInstallGuide} from './desk-ui.mjs'
import {monitorRecorder,validDeviceName,deviceNameHint} from './recorder-status.mjs'

function recorderMessage({kind,version,release,maintenance}){
 const latest=release?' '+release:''
 switch(kind){
  case 'ready':return ['Recorder '+version+' is ready','This browser is running the current extension.']
  case 'unknown':return ['Recorder '+version+' is connected','Workspace couldn’t check for updates. Try again when you’re online.']
  case 'absent':return ['No recorder detected in this tab','If you installed the extension, make sure it’s enabled in this browser profile, then refresh Workspace.']
  case 'missing':return ['Recorder didn’t reconnect','Open Manage extensions and check that ItsaDemo! is enabled in this profile. ZIP installs also need Developer mode. Then refresh Workspace.']
  case 'legacy':return ['Check your recorder version','This extension can’t report its version.'+(release?' Compare the version on your Extensions page with '+release+'.':'')]
  case 'update':return ['Recorder update available','This browser has '+version+'. '+(maintenance==='store'
    ?'Ask your browser to install '+release+' and restart the recorder.'
    :location.hostname==='studio.itsademo.app'?'Extract '+release+' into your existing recorder folder, then reload the recorder.':'Use the updated extension folder for '+release+', then reload the recorder.')]
  case 'reload':return ['Reload the recorder extension','The background recorder isn’t running the expected version. Reload it'+(maintenance?' here':' in Chrome or Edge')+', then refresh Workspace.']
  case 'refresh':return ['Refresh Workspace','This tab lost contact with the recorder. Finish recordings and uploads, then save your work before refreshing.']
  default:return ['Checking recorder'+latest+'…','']
 }
}
const needsAttention=kind=>['legacy','update','reload','refresh','missing'].includes(kind)
function recorderActions({kind,maintenance,release}){
 if(kind==='refresh'||kind==='missing')return '<button type="button" data-refresh-workspace>Refresh Workspace</button>'
 const update=kind==='update'
 const store=maintenance==='store'&&update
 const download=(update||kind==='legacy')&&!store&&location.hostname==='studio.itsademo.app'&&release
 if(!download&&!maintenance)return ''
 return `<div class="recorderActions">
  ${download?`<a class="button" href="/recorder.zip" download>Download ${esc(release)}</a>`:''}
  ${maintenance?`<button type="button" data-recorder-action="${store?'update':'reload'}">${store?'Update and reload':'Reload recorder'}</button>`:''}
  <output></output></div>`
}
function recorderHelp(state){
 const update=['legacy','update'].includes(state.kind)
 if(!update&&state.kind!=='reload')return ''
 const download=location.hostname==='studio.itsademo.app'
  ?'Extract the ZIP into the same extension folder. Keep Developer mode on.'
  :'Use the latest extension folder in your local checkout.'
 const store=update&&state.maintenance==='store'
 let reload='Open <b>Manage extensions</b> in Chrome or Edge. With Developer mode on, find <b>ItsaDemo! Scenario Recorder</b> and choose <b>Reload</b>.'
 if(store)reload='Choose <b>Update and reload</b>. Your browser checks its store for an update.'
 else if(state.maintenance)reload='Choose <b>Reload recorder</b> here in Workspace.'
 return `<details class="recorderHelp"><summary>${update?'How to update':'How to reload'}</summary>
  <p>Finish recordings and uploads first. Save your changes in Workspace.</p>
  <ol>${update&&!store?`<li>${state.kind==='legacy'?'If your version is older, install the update. ':''}${download}</li>`:''}
   <li>${reload}</li>
   <li>Refresh this Workspace tab, then look under <b>Devices</b> to confirm the version.</li></ol></details>`
}

export function recordingDevices({api,space,project,find,canRefresh}){
 let available=false,installed=false,local={},devices=[],seq=0
 const pending=new Map()
 const post=data=>window.postMessage({source:'itsademo-studio',...data},location.origin)
 window.addEventListener('message',e=>{
  const m=e.data
  if(e.source!==window||e.origin!==location.origin||m?.source!=='itsademo-recorder')return
  if(m.op==='available'){installed=!!m.video;available=!!m.devices}
  if(m.op==='recorder-reloading'){
   document.querySelector('#prompt[open] .recorderHint')?.closest('dialog').close()
   hidden=null
   setTimeout(()=>check(true),1200)
   return
  }
  if(m.op!=='browser-reply'||typeof m.ticket!=='string')return
  const request=pending.get(m.ticket)
  if(!request)return
  pending.delete(m.ticket)
  clearTimeout(request.timer)
  if(m.error)request.reject(Error(m.error))
  else request.resolve(m.data)
 })
 const notice=document.querySelector('#recorder-notice')
 let state={kind:'checking'},page,hidden
 const reconnect=sessionStorage.getItem('recorderReconnect')===space
 sessionStorage.removeItem('recorderReconnect')
 const check=monitorRecorder(next=>{
  state=reconnect&&next.kind==='absent'?{...next,kind:'missing'}:next
  status()
 })
 function refreshWorkspace(){
  if(!canRefresh())return notify('Finish your current work and save changes before refreshing Workspace.')
  sessionStorage.setItem('recorderReconnect',space)
  if(page==='Devices')sessionStorage.setItem('recorderReturn',space)
  location.reload()
 }
 function status(next=page){
  page=next
  const {kind,release}=state,details=page==='Devices'
  const issue=needsAttention(kind)
  const key=kind+':'+release
  const visible=details||issue&&hidden!==key
  notice.hidden=!visible
  if(!visible){notice.replaceChildren();return}
  const [title,note]=recorderMessage(state)
  const content=`<div class="recorderSummary">${ic(kind==='ready'?'check':'screen')}
    <div><strong>${esc(title)}</strong><small>${esc(note)}</small></div>
    ${recorderActions(state)}
    ${kind==='checking'?'':'<button type="button" data-check>Check again</button>'}
    ${details?'':'<button type="button" class="plain" data-dismiss aria-label="Dismiss extension notice">×</button>'}</div>${recorderHelp(state)}`
  if(notice.lastMarkup!==content||!notice.firstChild){
   notice.innerHTML=content
   notice.lastMarkup=content
  }
  notice.dataset.state=kind
  notice.classList.toggle('attention',issue)
 }
 notice.onclick=async event=>{
  if(event.target.closest('[data-refresh-workspace]'))return refreshWorkspace()
  if(event.target.closest('[data-dismiss]')){
   hidden=state.kind+':'+state.release
   status()
  }
  const button=event.target.closest('[data-check]')
  if(!button)return
  button.disabled=true
  button.textContent='Checking…'
  await check(true)
  button.disabled=false
  button.textContent='Check again'
  notify(recorderMessage(state)[0])
 }
 function bridge(op,data={}){
  return new Promise((resolve,reject)=>{
   const ticket=crypto.randomUUID()
   const timer=setTimeout(()=>{pending.delete(ticket);reject(Error('Reload Workspace to reconnect your extension.'))},12000)
   pending.set(ticket,{timer,resolve,reject})
   post({op:'browser-'+op,workspace:space,project,ticket,...data})
  })
 }
 async function refresh(){
  const ticket=++seq
  const list=await api('browsers/list')
  const info=available&&state.kind!=='refresh'?await bridge('info').catch(()=>({})):local
  if(ticket!==seq)return false
  const snapshot=()=>JSON.stringify([devices.map(({seen,...d})=>d),local,installed,available])
  const before=snapshot()
  devices=list
  local=info
  return snapshot()!==before
 }
 const here=()=>devices.find(d=>d.id===local.id)
 function strip(){
  const names=devices.filter(d=>d.online).map(d=>esc(d.name)+(d===here()?' · this browser':''))
  const request=here()?.request
  return `<section class="panel deviceStrip row">${ic('screen')}<div><strong>${request?'Recording requested':names.length?'Available to record':'Recording devices'}</strong>
   <small>${request?esc(find(request.project)?.name):names.join('  /  ')||(available?'Pair this browser to receive requests from your other devices.':'Pairing is optional. You can start a website demo from this device.')}</small></div>
   ${request?btn('device:open','Review request','play','primary'):''}
   ${btn('nav:Devices','Devices','arrow')}</section>`
 }
 function installation(){
  return `<details class="deviceInstall"><summary>Set up Chrome or Edge on a computer</summary>
   ${recorderInstallGuide()}<p>To receive requests from other devices, choose Devices → Pair this browser.</p></details>`
 }
 function view(){
  return `<section class="panel"><div class="cap"><h3>Paired browsers</h3>${available&&!here()&&state.kind!=='refresh'?btn('device:pair','Pair this browser','plus','primary'):''}</div>
    <p class="deviceNote">${available?'Choose a browser when recording a video. Review ordinary requests within 10 minutes. For recurring MCP access, link a tab in Record video and choose Preapprove private MCP recordings.':'Install the extension on a computer to record in your signed-in browser. You can send requests from any device.'}</p>
    ${available?'':installation()}
    ${devices.map(d=>{
     const r=d.request,self=d===here(),trust=d.trust
     const current=r&&find(r.project)?.version===r.version
     return `<div class="deviceRow row">${ic('screen')}<div><strong>${esc(d.name)}${self?' · This browser':''}</strong>
      <small>${d.approval?(d.approval.reserved?'MCP recording requested':d.approval.trust?'Ready for private MCP recordings':'Preapproved for one private take')+' · '+esc(d.approval.origin||find(d.approval.scenarioId)?.name||'Saved scenario')+' · expires '+esc(new Date(d.approval.expires).toLocaleString()):r?(current?'Requested · '+esc(find(r.project).name):'The scenario changed. Cancel and resend.')+' · expires '+esc(new Date(r.expires).toLocaleTimeString()):self?(local.automatic?'Automatic private upload selected':'Review before uploading'):'Last seen '+esc(new Date(d.seen).toLocaleString())}</small>
      ${trust?`<small>Trusted · ${trust.scope==='device'?'All eligible scenarios on the linked site':esc(find(trust.scenarioId)?.name||'Scenario')+' · v'+trust.version} · ${esc(trust.name)} · ${trust.keepConnected?'expires if unused by':'until'} ${esc(new Date(trust.expires).toLocaleString())}${d.approval?.trust?'':' · Paused'}</small>`:''}</div>
      ${tag(d.online?'Online':'Offline')}
      ${self&&local.automatic?btn('device:manual','Turn off automatic upload'):''}
      ${r&&self&&current?btn('device:open','Review request','play','primary'):''}
      ${r?btn('device:cancel:'+d.id,self?'Decline':'Cancel request'):''}
      ${trust?btn('device:untrust:'+d.id,'Remove trust'):''}
      ${btn('device:revoke:'+d.id,'Unpair','','plain')}</div>`
    }).join('')|| (available?'<div class="empty">Pair this browser to make it available on your other devices.</div>':'')}
   </section>`
 }
 async function action(command,id){
  if(state.kind==='refresh'&&['open','manual','pair'].includes(command))throw Error('Refresh Workspace to reconnect the recorder first.')
  const device=devices.find(d=>d.id===id)
  if(command==='pair'){
   const data=await ask('Pair this browser',`<p>Receive requests from this workspace while the browser is running. Pairing alone never permits unattended recording. You can enable MCP trust separately.</p>
    <label>Browser name<input name="name" required maxlength="40" placeholder="Office laptop" aria-describedby="device-name-hint"></label>
    <small id="device-name-hint">${esc(deviceNameHint)}</small>`,'Pair browser',v=>{
     if(!validDeviceName(v.name.trim()))throw Error(deviceNameHint)
    })
   if(!data)return
   await bridge('pair',{name:data.name.trim()})
  }else if(command==='manual'){
   await bridge('manual',{device:local.id})
  }else if(command==='open'){
   const d=here(),r=d?.request
   if(!r||find(r.project)?.version!==r.version)throw Error('Request expired or changed. Refresh devices.')
   await bridge('open',{device:d.id,project:r.project,request:r.id})
   await refresh()
   return r
  }else if(command==='untrust'&&device?.trust){
   await api('browsers/untrust',{id,trust:device.trust.id})
   notify('MCP trust removed. Any take already in progress can finish.')
  }else if(command==='revoke'&&device){
   if(!await ask('Unpair '+device.name+'?','<p>Remove this browser and cancel its pending request. This will not stop an active recording.</p>','Unpair'))return
   await api('browsers/revoke',{id})
   if(device===here())await bridge('forget',{device:id})
  }else if(command==='cancel'&&device?.request)await api('browsers/cancel',{id,request:device.request.id})
  await refresh()
 }
 async function choose(item){
  const [w]=await Promise.all([api('workspace',{},item.id),refresh(),...(installed?[check()]:[])])
  if(w.selected.version!==item.version)throw Error('The scenario changed. Refresh before recording.')
  const online=devices.filter(d=>d.online&&!d.request&&!d.approval&&d!==here())
  const runnable=w.revision&&!w.requiresTab
  const managed=runnable&&(!w.selected.custom||w.live||w.siteCopy)&&w.runners.some(r=>r.target==='managed'&&r.online)
  const computer=runnable&&w.runners.some(r=>r.target==='device'&&r.online)
  // Keep the same path after cancel, refresh or a retake. A manual recording
  // cannot stand in for a scripted sequence or a sign-in checkpoint.
  if(!installed&&!online.length&&!computer&&!needsAttention(state.kind)&&!w.siteCopy&&
    item.steps===1&&/^https?:\/\//.test(item.origin)){
   const {draft,version}=await api('projects/open',{},item.id)
   if(version!==item.version)throw Error('The scenario changed. Refresh before recording.')
   const scene=draft.scenes[0],step=scene.steps[0]
   const seconds=step?.duration/1000
   if(draft.scenes.length===1&&!scene.line&&step?.action==='pause'&&Number.isInteger(seconds)&&seconds>=1&&seconds<=60)
    return {website:{url:draft.url,seconds}}
  }
  const choices=[
   ...(installed&&state.kind!=='refresh'?[['local','screen','This browser','Use your existing sign-in. Choose the tab in the extension.','Link browser']]:[]),
   ...online.map(d=>[d.id,'screen',d.name,'Approve the recording in the extension on that device.','Send request']),
   ...(managed?[['cloud','server','Cloud browser',w.live?'Start signed out or sign in privately before recording.':'Record a private copy of the site without signing in.','Choose settings']]:[]),
   ...(computer?[['setup','screen','Paired computer','Choose a CLI computer and where to save the video.','Choose computer']]:[]),
   ['file','upload','Upload a screen recording','Add a video from this device to edit privately in Workspace.','Choose file'],
   ...(!managed&&runnable?[['options','settings','Recording setup','Check cloud availability or pair a computer.','View options']]:[])
  ]
  const [first]=choices[0]
  const suggestion=first==='local'?'Use this browser to keep your current sign-in.':
   first==='cloud'?'The cloud browser is ready. No installation is needed.':
   first==='setup'?'Your paired computer is online and can run this scenario.':
   first==='file'?'No compatible recorder is online. Use your device’s screen recorder and upload the video here.':
   'A paired browser is online. You’ll approve the request there.'
  const selection=ask('Record video',`<strong>${esc(item.name)} · v${item.version}</strong>
   <small class="recordSuggestion">${esc(suggestion)}</small>
   ${choices.length>2?'<button type="button" class="plain" data-jump-file>Use an existing video ↓</button>':''}
   ${needsAttention(state.kind)?`<div class="recorderHint"><strong>${esc(recorderMessage(state)[0])}</strong><small>${esc(recorderMessage(state)[1])}</small>${recorderActions(state)}${recorderHelp(state)}</div>`:''}
   ${!runnable?'<small>'+esc(w.requiresTab?'This scenario needs the browser extension for private sign-in.':w.issue||'Finish the scenario before running it in the cloud.')+'</small>':''}
   <div class="recordChoices" role="radiogroup" aria-label="Recording device">${choices.map(([id,icon,title,note],index)=>`
     <label><input type="radio" name="destination" value="${esc(id)}" ${index?'':'checked'}>${ic(icon)}
     <span><strong>${esc(title)}</strong>${index===0&&first!=='file'&&!needsAttention(state.kind)?'<small class="suggested">Recommended</small>':''}<small>${esc(note)}</small></span></label>`).join('')}</div>
   ${installed?'':installation()}`,choices[0][4])
  const form=document.querySelector('#prompt form')
  const jump=form.querySelector('[data-jump-file]')
  if(jump)jump.onclick=()=>{
    const file=form.querySelector('[value="file"]')
    file.click()
    file.focus()
    file.closest('label').scrollIntoView({block:'center'})
  }
  const reconnect=form.querySelector('[data-refresh-workspace]')
  if(reconnect)reconnect.onclick=()=>{form.closest('dialog').close();refreshWorkspace()}
  form.onchange=()=>{form.querySelector('.primary').textContent=choices.find(c=>c[0]===form.elements.destination.value)[4]}
  const decision=await selection
  if(!decision)return
  const target=online.find(d=>d.id===decision.destination)
  if(!target)return decision.destination
  await api('browsers/send',{id:target.id,version:item.version},item.id)
  await refresh()
  notify('Request sent. Open the ItsaDemo extension on '+target.name+' to approve.')
  return 'sent'
 }
 return {refresh,strip,view,action,choose,status,get online(){return devices.filter(d=>d.online).length}}
}
