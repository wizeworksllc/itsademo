import {esc,ic,btn,tag,ask,notify,options} from './desk-ui.mjs'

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
   <small>${request?esc(find(request.project)?.name):names.join('  /  ')||(available?'Pair this browser to receive requests from your other devices.':'Record on a paired browser or bring a screen recording from this device.')}</small></div>
   ${request?btn('device:open','Review request','play','primary'):''}
   ${btn('nav:Devices','Devices','arrow')}</section>`
 }
 function view(){
  return `<section class="panel"><div class="cap"><h3>Paired browsers</h3>${available&&!here()?btn('device:pair','Pair this browser','plus','primary'):''}</div>
    <p class="deviceNote">${available?'Choose a device when you run a scenario. Requests expire after 10 minutes and require approval in the selected browser.':'Pair a browser to receive requests. You can send requests or upload screen recordings from this device.'}</p>
    ${available?'':`<details class="deviceInstall"><summary>Set up Chrome or Edge on a computer</summary>
      <p>${location.hostname==='studio.itsademo.app'?'<a href="/recorder.zip" download>Download the extension</a> and extract the ZIP.':'Use the extension folder in your local checkout.'} On the Extensions page, enable Developer mode, choose Load unpacked and select the folder with manifest.json. To update, replace the files in the same folder and choose Reload. Refresh this page, then select Pair this browser.</p></details>`}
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
    }).join('')||'<div class="empty">No browsers paired yet.</div>'}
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
  await refresh()
  const online=devices.filter(d=>d.online&&!d.request&&d!==here())
  const choices=[...(installed?[['local','This browser · extension']]:[]),...online.map(d=>[d.id,d.name+' · request approval']),
   ['cloud','Cloud browser'],['file','Screen recording from this device'],['setup','Paired CLI or advanced setup']]
  const decision=await ask('Where should this run?',`<p>${esc(item.name)} · v${item.version}</p>
    <label>Recording device<select name="destination">${options(choices,choices[0][0])}</select></label>
    <small>Paired browsers ask for approval on that device. You can also upload a video made with your phone or tablet’s screen recorder.</small>`,'Continue')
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
