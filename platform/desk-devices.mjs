import {esc,ic,btn,tag,ask,notify} from './desk-ui.mjs'

export function recordingDevices({api,space,project,find}){
 let available=false,installed=false,local={},devices=[],seq=0
 const pending=new Map()
 const post=data=>window.postMessage({source:'itsademo-studio',...data},location.origin)
 window.addEventListener('message',e=>{
  const m=e.data
  if(e.source!==window||e.origin!==location.origin||m?.source!=='itsademo-recorder')return
  if(m.op==='available'){installed=!!m.video;available=!!m.devices}
  if(m.op!=='browser-reply'||typeof m.ticket!=='string')return
  const request=pending.get(m.ticket)
  if(!request)return
  pending.delete(m.ticket)
  clearTimeout(request.timer)
  if(m.error)request.reject(Error(m.error))
  else request.resolve(m.data)
 })
 post({op:'hello'})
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
  const info=available?await bridge('info').catch(()=>({})):{}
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
   <small>${request?esc(find(request.project)?.name):names.join('  /  ')||(available?'Pair this browser to receive requests from your other devices.':'Connect a browser or upload a screen recording from this device.')}</small></div>
   ${request?btn('device:open','Review request','play','primary'):''}
   ${btn('nav:Devices','Devices','arrow')}</section>`
 }
 function installation(){
  return `<details class="deviceInstall"><summary>Set up Chrome or Edge on a computer</summary>
   <p>${location.hostname==='studio.itsademo.app'?'<a href="/recorder.zip" download>Download the extension</a> and extract the ZIP.':'Use the extension folder in your local checkout.'} On the Extensions page, enable Developer mode, choose Load unpacked and select the folder with manifest.json. To update, replace the files in the same folder and choose Reload. Refresh Workspace to record in this browser. To receive requests from other devices, choose Devices → Pair this browser.</p></details>`
 }
 function view(){
  return `<section class="panel"><div class="cap"><h3>Paired browsers</h3>${available&&!here()?btn('device:pair','Pair this browser','plus','primary'):''}</div>
    <p class="deviceNote">${available?'Choose a browser when recording a video. Approve the request in that browser within 10 minutes.':'Install the extension on a computer to record in your signed-in browser. You can send requests from any device.'}</p>
    ${available?'':installation()}
    ${devices.map(d=>{
     const r=d.request,self=d===here()
     const current=r&&find(r.project)?.version===r.version
     return `<div class="deviceRow row">${ic('screen')}<div><strong>${esc(d.name)}${self?' · This browser':''}</strong>
      <small>${r?(current?'Requested · '+esc(find(r.project).name):'The scenario changed. Cancel and resend.')+' · expires '+esc(new Date(r.expires).toLocaleTimeString()):self?(local.automatic?'Automatic private upload selected':'Review before uploading'):'Last seen '+esc(new Date(d.seen).toLocaleString())}</small></div>
      ${tag(d.online?'Online':'Offline')}
      ${self&&local.automatic?btn('device:manual','Turn off automatic upload'):''}
      ${r&&self&&current?btn('device:open','Review request','play','primary'):''}
      ${r?btn('device:cancel:'+d.id,self?'Decline':'Cancel request'):''}
      ${btn('device:revoke:'+d.id,'Unpair','','plain')}</div>`
    }).join('')|| (available?'<div class="empty">Pair this browser to make it available on your other devices.</div>':'')}
   </section>`
 }
 async function action(command,id){
  const device=devices.find(d=>d.id===id)
  if(command==='pair'){
   const data=await ask('Pair this browser',`<p>Receive requests from this workspace while the browser is running. You approve each recording here, even when another device requests it.</p>
    <label>Browser name<input name="name" required maxlength="40" placeholder="Office laptop"></label>`,'Pair browser')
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
  }else if(command==='revoke'&&device){
   if(!await ask('Unpair '+device.name+'?','<p>Remove this browser and cancel its pending request. This will not stop an active recording.</p>','Unpair'))return
   await api('browsers/revoke',{id})
   if(device===here())await bridge('forget',{device:id})
  }else if(command==='cancel'&&device?.request)await api('browsers/cancel',{id,request:device.request.id})
  await refresh()
 }
 async function choose(item){
  const [w]=await Promise.all([api('workspace',{},item.id),refresh()])
  if(w.selected.version!==item.version)throw Error('The scenario changed. Refresh before recording.')
  const online=devices.filter(d=>d.online&&!d.request&&d!==here())
  const runnable=w.revision&&!w.requiresTab
  const managed=runnable&&(!w.selected.custom||w.live||w.siteCopy)&&w.runners.some(r=>r.target==='managed'&&r.online)
  const computer=runnable&&w.runners.some(r=>r.target==='device'&&r.online)
  const choices=[
   ...(installed?[['local','screen','This browser','Use your existing sign-in. Choose the tab in the extension.','Link browser']]:[]),
   ...online.map(d=>[d.id,'screen',d.name,'Approve the recording in the extension on that device.','Send request']),
   ...(managed?[['cloud','server','Cloud browser',w.live?'Start signed out or sign in privately before recording.':'Record a private copy of the site without signing in.','Choose settings']]:[]),
   ...(computer?[['setup','screen','Paired computer','Choose a CLI computer and where to save the video.','Choose computer']]:[]),
   ['file','upload','Upload a screen recording','Add a video from this device to edit privately in Workspace.','Choose file'],
   ...(!managed&&runnable?[['options','settings','Recording setup','Check cloud availability or pair a computer.','View options']]:[])
  ]
  const selection=ask('Record video',`<strong>${esc(item.name)} · v${item.version}</strong>
   ${!runnable?'<small>'+esc(w.requiresTab?'This scenario needs the browser extension for private sign-in.':w.issue||'Finish the scenario before running it in the cloud.')+'</small>':''}
   <div class="recordChoices" role="radiogroup" aria-label="Recording device">${choices.map(([id,icon,title,note],index)=>`
     <label><input type="radio" name="destination" value="${esc(id)}" ${index?'':'checked'}>${ic(icon)}
     <span><strong>${esc(title)}</strong><small>${esc(note)}</small></span></label>`).join('')}</div>
   ${installed?'':installation()}`,choices[0][4])
  const form=document.querySelector('#prompt form')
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
 return {refresh,strip,view,action,choose,get online(){return devices.filter(d=>d.online).length}}
}
