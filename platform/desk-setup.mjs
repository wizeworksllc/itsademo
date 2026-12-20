import { $,ask,btn,esc,ic,notify,options,tag,when } from './desk-ui.mjs'
import { authenticate } from './access.mjs'
import { storagePanel } from './storage-panel.mjs'
import { connections } from './connections.mjs'
import { privatePanel } from './private-panel.mjs'
import { endpoint } from './private-channel.mjs'
import {manualWebsite} from './desk-website.mjs'

const row=(icon,title,note,tools)=>`<div class="deviceRow row">${ic(icon)}<div><strong>${esc(title)}</strong><small>${esc(note)}</small></div>${tools}</div>`
const panel=(title,content,tools='')=>`<section class="panel"><div class="cap"><h3>${esc(title)}</h3>${tools}</div>${content}</section>`
const computers=w=>w.runners.filter(r=>r.target==='device')
const online=w=>computers(w).filter(r=>r.online)
const usage=w=>{
 const u=w.cloudUsage
 if(!u)return 'Use a fresh browser or sign in before recording.'
 return u.available+' of '+u.limit+' starts available'+(u.reserved?' · '+u.reserved+' reserved':'')+
  (!u.available&&u.availableAt?' · Next start '+when(u.availableAt):'')
}

function websiteBlock(w,full){
 const host=URL.parse(w.plan?.site)?.hostname
 if(['localhost','127.0.0.1','[::1]'].includes(host))return 'This address only works on your computer. Open it there to record.'
 if(!w.revision||!w.live)return 'Cloud recording isn’t available for this page. You can still record it here.'
 if(!w.runners.some(r=>r.target==='managed'&&r.online))return 'The cloud browser is offline. You can still record here or check again.'
 if(w.cloudUsage&&!w.cloudUsage.available)return w.cloudUsage.availableAt?
  'Your next cloud recording is available '+when(w.cloudUsage.availableAt)+'.':'You’ve used the available cloud starts. You can still record here.'
 if(full)return 'The cloud recording queue is full. Record here or check again when a video finishes.'
}

export function workspaceSetup({api,workspace,changes,refresh,go,find,present,track}){
 const settings=()=>{
  const w=workspace()
  const waiting=w.cloudUsage?.waiting
  const other=waiting&&waiting.workspace!==w.active.id&&w.spaces.find(s=>s.id===waiting.workspace)
  return panel('Workspace',
   row('layers',w.active.name,'Switch workspaces in the navigation menu.',btn('newSpace','New workspace','plus'))+
   (w.active.role==='owner'?row('frame','Brand library','Manage logos, colors and recording defaults. Choose a brand in a scenario’s Style tab.',btn('brands','Manage brands')):'')+
   row('screen','Recording devices','Pair a browser or connect a computer running the CLI.',btn('nav:Devices','Devices','arrow'))+
   row('server','Cloud browser',usage(w),btn('nav:Queue','View queue','arrow'))+
   (other?row('clock','Waiting in '+other.name,'A queued recording has reserved a cloud start.',
    `<a class="button" href="/workspace#${esc(other.id)}/${esc(waiting.project)}/queue">View waiting recording</a>`):'')+
   (w.active.role==='owner'?row('recordings','Storage and trash',w.storageFull?'Storage is full. Free up space before saving more videos.':'Review storage usage, restore videos or set a recovery period.',btn('storage','Manage storage')):''))+
   panel('Account',row('lock',w.account.name,w.account.email,btn('logout','Sign out')))
 }
 const runners=()=>{
  const w=workspace()
  return panel('Paired computers',
   computers(w).map(c=>row('server',c.name,'CLI · '+c.id.slice(0,8)+(c.dispatch?' · Can request browser recordings':'')+
     (c.online?'':' · Start itsademo device run to record.'),tag(c.online?'Online':'Offline')+
      (w.active.role==='owner'?btn('revoke:'+c.id,'Revoke access','','plain'):''))).join('')||
   '<p class="deviceNote">Pair a computer running the CLI to record internal websites and apps on your network.</p>',
   w.active.role==='owner'?btn('pair','Pair computer','plus'):'')
 }
 async function pair(){
  const w=workspace()
  const v=await ask('Pair a computer',`<p>Run this command in the terminal on the computer you want to pair.</p>
   ${location.hostname==='127.0.0.1'?'<small>Set ITSADEMO_PREVIEW_ORIGIN to '+esc(location.origin)+' first.</small>':''}
   <code>itsademo device pair "My computer"</code>
   <label>Pairing code<input name="code" required maxlength="16" placeholder="XXXXX-XXXXX" autocomplete="off" autocapitalize="characters" spellcheck="false"></label>`,'Review computer')
  if(!v)return
  const c=await api('devices/review',{code:v.code})
  const choice=ask('Pair '+c.name+'?',`<p>Approve only if you started pairing this computer. It will connect to <strong>${esc(w.active.name)}</strong> · ${esc(w.active.id.slice(0,8))}.</p>
    <p>Forma samples can run automatically. For your own sites you’ll approve the browser and storage choice in the terminal for each take.</p>
    <label class="check"><input type="checkbox" name="dispatch">Allow this CLI to list my browsers and saved scenario names and request recordings. I still approve each take in the browser.</label>`,'Approve pairing')
  let declined=false
  const cancel=$('#prompt [data-act=dismiss]')
  cancel.textContent='Decline'
  cancel.addEventListener('click',()=>{declined=true},{once:true})
  cancel.focus()
  const approval=await choice
  if(!approval&&!declined)return
  await api('devices/decide',{id:c.id,approve:!!approval,...(approval?.dispatch?{dispatch:true}:{})})
  if(!approval)return notify('Pairing declined.')
  await ask('Finish in the terminal',`<p>Confirm ${esc(w.active.name)} in the terminal on ${esc(c.name)}. To receive recording jobs, run</p><code>itsademo device run</code>`,'Done')
  await refresh()
 }
 async function revoke(id){
  const c=computers(workspace()).find(r=>r.id===id)
  if(!c||!await ask('Revoke access for '+c.name+'?','<p>This stops active recordings and cancels queued jobs on this computer. Local files stay on the computer. Uploaded videos stay in the workspace.</p>','Revoke access'))return
  await api('devices/revoke',{id})
  await refresh()
  notify('Computer access revoked.')
 }
 async function create(){
  const v=await ask('New workspace','<label>Workspace name<input name="name" required maxlength="60"></label>','Create workspace',v=>{if(!v.name.trim())throw Error('Enter a name.')})
  if(!v)return
  const result=await api('workspaces/create',{name:v.name.trim()})
  sessionStorage.setItem('space',result.workspace)
  sessionStorage.removeItem('project')
  location.replace('/workspace')
 }
 async function logout(){
  await authenticate('sign-out')
  for(const k of ['space','project','pendingReview','pendingWorkspace'])sessionStorage.removeItem(k)
  changes.postMessage('session')
  location.replace('/')
 }
 function storage(){
  storagePanel(workspace().active,api,refresh,()=>workspace().active.id,present)
 }
 async function load(id){
  const w=await api('workspace',{},id)
  if(w.selected.version!==find(id)?.version)throw Error('This scenario changed. Refresh before recording.')
  return w
 }
 async function cli(id,w){
  const list=online(w)
  if(!list.length){
   const ok=await ask('No computer online','<p>Pair a computer or start the CLI on one you already paired.</p><code>itsademo device run</code>','Open devices')
   if(ok)await go('Devices')
   return
  }
  const p=w.plan
  const form=await ask('Record on a computer',`<p><strong>${esc(w.selected.name)}</strong> · ${esc(p?.site||'Forma sample')}</p>
    <p>The browser runs on the selected computer. Follow progress here in Workspace.</p>
    <label>Computer<select name="device">${options(list.map(r=>[r.id,r.name+' · '+r.id.slice(0,8)]))}</select></label>
    ${p?`<label>Browser<select name="session"><option value="fresh">Fresh browser</option>${p.site.startsWith('https://')?'<option value="profile">Dedicated Chrome profile for this site</option>':''}</select></label>
    <label>Save video and report<select name="storage"><option value="local">On the paired computer only</option><option value="workspace" ${w.storageFull?'disabled':''}>Privately in this workspace</option></select></label>
    <small>Approve the take in the terminal within two minutes. Only job status returns here for a local recording.</small>
    ${p.inputs?approval(p):''}`:'<p>The sample will run automatically and save a private video in this workspace.</p>'}`,'Request recording')
  if(!form)return
  const body={target:'device',device:form.device,request:crypto.randomUUID(),revision:w.revision}
  if(p)Object.assign(body,{profile:form.session==='profile',storage:form.storage})
  const job=await api('jobs',body,id)
  track(id,job.id,'computer')
  await go('Queue',id)
  if(p)notify('Approve the recording in the terminal within two minutes.')
 }
 const actionCount=p=>p.inputs===1?'1 click or input':p.inputs+' clicks or inputs'
 const approval=p=>`<label class="check"><input type="checkbox" required> I approve ${actionCount(p)} on ${esc(p.site)}, including any account changes, submissions or publishing.</label>`
 async function connect(id,w,sites=[],fromTake=false){
  if(!w.manageResources)throw Error('No editable site connections are available for this scenario.')
  let inspect=false,changed=false
  const closed=new Promise(resolve=>$('#resource-panel').addEventListener('close',resolve,{once:true}))
  connections(w.live.origins,sites,async origins=>{
   await api('projects/resources',{version:w.selected.version,site:w.plan.site,origins},id)
   changed=true
  },()=>{inspect=true},fromTake)
  await closed
  if(changed){await refresh();notify('Site connections saved.')}
  if(inspect)await recording(id,'private')
 }
 async function site(id,job){
  const w=await load(id)
  const sites=job?(await api('jobs/'+job+'/suggestions',{},id)).sites:[]
  return connect(id,w,sites,!!job)
 }
 async function recording(id,mode='setup',website){
  const w=await load(id)
  const queue=w.recordingQueue
  const full=queue&&queue.running+queue.waiting>=queue.limit
  if(website){
   if(w.storageFull){
    if(await ask('Workspace storage is full','<p>Your scenario is saved. Free up space before recording or uploading a video.</p>','Manage storage'))storage()
    return
   }
   const reason=websiteBlock(w,full)
   if(reason)return manualWebsite(website,reason)
  }
  if(w.requiresTab||!w.revision){
   if(await ask('Open scenario',`<p>${esc(w.requiresTab?'Use the browser extension for private sign-in steps.':w.issue||'Finish the scenario before recording.')}</p>`,'Open scenario'))await go('Editor',id)
   return
  }
  const cloud=(!w.selected.custom||w.live||w.siteCopy)&&w.runners.some(r=>r.target==='managed'&&r.online)
  if(mode==='setup'||mode==='cloud'&&!cloud){
   const actions=[...(cloud?[['cloud','Cloud browser']]:[]),['cli','Paired CLI computer'],...(w.manageResources?[['connections','Manage site connections']]:[])]
   const form=await ask('Recording options',`<p>${esc(w.selected.name)} · ${esc(w.plan?.site||'Forma sample')}</p>
    ${cloud?'':'<small>The cloud browser is unavailable for this scenario.</small>'}
    <label>Choose an option<select name="method">${options(actions)}</select></label>`,'Continue')
   if(!form)return
   mode=form.method
  }
  if(mode==='connections')return connect(id,w)
  if(mode==='cli')return cli(id,w)
  if(!cloud)throw Error('The cloud browser is unavailable. Check your recording devices.')
  if(w.storageFull)throw Error('Storage is full. Open Settings to manage storage.')
  if(w.cloudUsage&&!w.cloudUsage.available)throw Error(usage(w)+(w.cloudUsage.reserved?'. Cancel a waiting recording in the queue to free up a start.':''))
  if(full)throw Error('The cloud queue is full. Wait for a recording to finish or cancel a waiting recording.')
  const live=w.live,p=w.plan,copy=w.siteCopy
  // The execution plan also counts navigation and generated caption actions.
  // Only quote the editor count for the exact revision being approved.
  const item=find(id)
  const count=item?.version===w.selected.version?item.steps:undefined
  const form=ask('Record in the cloud',`${website?
   `<div class="websiteSummary">${ic('server')}<div><strong>${esc(p.site)}</strong><small>${website.seconds} ${website.seconds===1?'second':'seconds'} · No installation needed</small></div></div>
   <p>ItsaDemo will open this page in a separate browser and save the video to your workspace.</p>`:
   `<p><strong>${esc(w.selected.name)}</strong> · ${esc(p?.site||'Forma sample')}${copy?' · Offline copy':''}</p>`}
   <small>${w.cloudUsage?esc(usage(w))+'. ':''}This uses one cloud start.${queue?.running?' The cloud browser will start after the current recording finishes.':''}</small>
   ${p&&!website?`<small>${Number.isInteger(count)?count+(count===1?' step':' steps')+' · ':''}Version ${w.selected.version}</small>`:''}
   ${live?`<label>Sign-in<select name="start">${options([['fresh','Record signed out'],['private','Sign in before recording'],...(w.microsoft?[['microsoft','Microsoft work or school']]:[])],mode==='private'?'private':'fresh')}</select></label>
    ${live.origins.length>1?'<small>Also connects to '+esc(live.origins.slice(1).join(', '))+'</small>':''}
    ${w.manageResources?'<button type="button" id="manage-sites">Manage site connections</button>':''}`:''}
   <label>Who can watch?<select name="visibility"><option value="private">Private · Workspace only</option><option value="public">Public · Anyone with the link</option></select></label>
   <small data-audience></small><div data-approval></div>
   ${website?'<button type="button" class="plain" id="use-device">Record on this device instead</button>':''}`,'Confirm and run')
  const dialog=$('#prompt')
  const update=()=>{
   const interactive=live&&dialog.querySelector('[name=start]').value!=='fresh'
   dialog.querySelector('[data-audience]').textContent=dialog.querySelector('[name=visibility]').value==='public'?'Anyone with the link can watch without signing in. The video won’t be listed.':'Only people signed in to this workspace can watch.'
   const microsoft=interactive&&dialog.querySelector('[name=start]').value==='microsoft'
   dialog.querySelector('[data-approval]').innerHTML=interactive?'<small>Capture stays off until you approve the starting screen. Keep this tab open.'+(microsoft?' Choose Microsoft on the site. You can type only at login.microsoftonline.com.':'')+'</small>':live&&p.inputs?approval(p):''
   dialog.querySelector('.primary').textContent=interactive?'Open private browser':website?'Start recording':'Confirm and run'
  }
  let manual=false
  if(website)$('#use-device').onclick=()=>{manual=true;dialog.close()}
  let manage=false
  if(w.manageResources)$('#manage-sites').onclick=()=>{manage=true;dialog.close()}
  for(const input of dialog.querySelectorAll('select'))input.onchange=update
  update()
  const v=await form
  if(manual)return manualWebsite(website,'')
  if(manage)return connect(id,w)
  if(!v)return
  const provider=v.start==='microsoft'?w.microsoft:null
  const session=live&&v.start!=='fresh'?await endpoint():null
  const body={request:crypto.randomUUID(),target:'managed',revision:w.revision,visibility:v.visibility,
    ...(copy?{snapshot:copy.sha256}:{}),...(live?{live:provider?.id||live.id}:{}),...(session?{controller:session.publicKey}:{})}
  const post=(path,data)=>api(path,data,id)
  const job=await post('jobs',body)
  track(id,job.id,'cloud')
  if(session){
   const approve=()=>!p.inputs||confirm('Run '+actionCount(p)+' on '+p.site+'? These actions may change accounts, publish content or submit forms.')
   let sites
   try{sites=await privatePanel(post,job,session,p.site,provider?.signin[0],w.manageResources,approve)}
   catch{notify('Private browser disconnected. Check the queue before retrying.')}
   if(sites)return connect(id,w,sites)
  }
  await go('Queue',id)
 }
 return {settings,runners,pair,revoke,create,logout,storage,recording,site}
}
