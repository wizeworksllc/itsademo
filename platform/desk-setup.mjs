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
  return panel('Account',row('lock',w.account.name,w.account.email,btn('logout','Sign out')))+panel('Workspace',
   row('layers',w.active.name,'Switch workspaces in the navigation menu.',btn('newSpace','New workspace','plus'))+
   (w.active.role==='owner'?row('frame','Brand library','Manage logos, colors and recording defaults. Choose a brand in a scenario’s Style tab.',btn('brands','Manage brands')):'')+
   row('screen','Recording devices','Pair a browser or connect a computer running the CLI.',btn('nav:Devices','Devices','arrow'))+
   (w.active.role==='owner'?row('terminal','AI assistant connections','Connect your assistant to this workspace through MCP. You choose its permissions.',btn('mcp','Manage connections')):'')+
   row('server','Cloud browser',usage(w),btn('nav:Queue','View queue','arrow'))+

   (other?row('clock','Waiting in '+other.name,'A queued recording has reserved a cloud start.',
    `<a class="button" href="/workspace#${esc(other.id)}/${esc(waiting.project)}/queue">View waiting recording</a>`):'')+
   (w.active.role==='owner'?row('recordings','Storage and trash',w.storageFull?'Storage is full. Free up space before saving more videos.':'Review storage usage, restore videos or set a recovery period.',btn('storage','Manage storage')):''))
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
 const command=text=>`<div class="pairCommand"><code>${esc(text)}</code><button type="button">Copy command</button></div>`
 function copyCommand(form){
  const button=form.querySelector('.pairCommand button')
  button.onclick=async()=>{
   const code=button.previousElementSibling
   try{await navigator.clipboard.writeText(code.textContent);button.textContent='Copied'}
   catch{getSelection().selectAllChildren(code);button.textContent='Copy selected text'}
  }
 }
 async function connectionsMcp(){
  const name=esc(workspace().active.name)
  const list=await api('mcp/list')
  const {mcp:endpoint}=await (await fetch('/auth-settings')).json()
  const permissions={read:'Read scenarios',edit:'Create and edit scenarios',record:'See my devices and request recordings',videos:'View and download workspace videos'}
  let revoke
  const add=await ask('AI assistant connections',`<p>Add this server URL to your assistant. Assistants that support OAuth, such as Claude and ChatGPT, open a sign-in page and ask you to approve. For other assistants, create a key. Each connection works only in <strong>${name}</strong>.</p>
   <label>Server URL<input readonly value="${esc(endpoint)}" data-mcp-url></label>
   ${list.map(item=>`<div><div class="row"><strong>${esc(item.name)}</strong><button type="button" data-remove="${item.id}">Revoke</button></div>
    <small>${esc(item.permissions.map(p=>permissions[p]).join(' · '))}</small>
    <small>${item.oauth?"Signed in with OAuth · ":"Access key · "}${item.keepConnected?'Keep connected · Expires if unused by':'Expires'} ${when(item.expires)} · ${item.lastUsed?'Last used '+when(item.lastUsed):'Never used'}</small></div>`).join('')||'<small>No active connections.</small>'}`,
   'New connection',undefined,form=>{
    for(const b of form.querySelectorAll('[data-remove]'))b.onclick=()=>{
     revoke=list.find(item=>item.id===b.dataset.remove)
     form.closest('dialog').close()
    }
   })
  if(revoke){
   if(await ask('Revoke connection?',`<p><strong>${esc(revoke.name)}</strong> will lose access to ${name}. Recordings already approved or queued on a computer may still finish.</p>`,'Revoke access'))
    await api('mcp/revoke',{id:revoke.id})
   return connectionsMcp()
  }
  if(!add)return
  const form=await ask('New assistant connection',`<p>This assistant can read all scenarios in <strong>${name}</strong>, including URLs and sample text. Only grant access to a service you trust.</p>
   <label>Connection name<input name="name" maxlength="60" required placeholder="My assistant" autocomplete="off"></label>
   <label>Key expires in<select name="days"><option value="7">7 days</option><option selected value="30">30 days</option><option value="90">90 days</option></select></label>
   <strong>Additional permissions</strong>
   ${['edit','record','videos'].map(p=>`<label class="row"><input type="checkbox" name="${p}"> ${permissions[p]}</label>`).join('')}
   <small>Edits save immediately. Recordings need device approval unless you enable repeat access for this connection in Record video. Manage browser trust in Devices. Video access includes private recordings.</small>`,'Create key',v=>{
    if(!v.name.trim())throw Error('Name this connection.')
   })
  if(!form)return
  const grant=await api('mcp/create',{name:form.name.trim(),days:Number(form.days),permissions:['edit','record','videos'].filter(p=>form[p])})
  await ask('Connect '+grant.name,`<p>Add this server in your assistant’s MCP settings. Choose <strong>Bearer token</strong> and paste the key into the secret field. Never paste it into a conversation.</p>
   <label>Server URL<input readonly value="${esc(endpoint)}"></label>
   <label>Access key<input data-key type="password" autocomplete="off" readonly></label>
   <button type="button" data-copy>Copy key</button>
   <small>This is the only time you can copy the key. It expires ${when(grant.expires)}. Revoke it in Settings if you lose it.</small>`,'Done',undefined,el=>{
    el.querySelector('[data-act=dismiss]').hidden=true
    const field=el.querySelector('[data-key]'),copy=el.querySelector('[data-copy]')
    field.value=grant.key
    copy.onclick=async()=>{
     try{await navigator.clipboard.writeText(field.value);copy.textContent='Copied'}
     catch{field.type='text';field.select();copy.textContent='Copy the selected key'}
    }
   })
 }
 async function pair(){
  const w=workspace()
  const v=await ask('Pair a computer',`<p>Run this command in the terminal on the computer you want to pair.</p>
   ${location.hostname==='127.0.0.1'?`<label>Local preview · terminal<select name="shell"><option value="ps">PowerShell</option><option value="sh">macOS or Linux</option></select></label>`:''}
   ${command('itsademo device pair "My computer"')}
   <label>Pairing code<input name="code" required maxlength="16" placeholder="XXXXX-XXXXX" autocomplete="off" autocapitalize="characters" spellcheck="false"></label>`,'Review computer',undefined,form=>{
    copyCommand(form)
    const shell=form.elements.shell
    if(shell){
     shell.onchange=()=>{
      const prefix=shell.value==='ps'?"$env:ITSADEMO_PREVIEW_ORIGIN='"+location.origin+"'; ":"export ITSADEMO_PREVIEW_ORIGIN='"+location.origin+"' && "
      form.querySelector('.pairCommand code').textContent=prefix+'itsademo device pair "My computer"'
      form.querySelector('.pairCommand button').textContent='Copy command'
     }
     shell.onchange()
    }
   })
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
  await ask('Finish in the terminal',`<p>On <strong>${esc(c.name)}</strong>, confirm <strong>${esc(w.active.name)}</strong> in the terminal. Then run this command and leave it open to receive jobs.</p>${command('itsademo device run')}`,'Done',undefined,copyCommand)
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
  const v=await ask('New workspace','<label>Workspace name<input name="name" required maxlength="60" aria-describedby="space-hint"></label><small id="space-hint">Use up to 60 characters. Your existing scenarios and videos stay in their current workspace.</small>','Create workspace',v=>{if(!v.name.trim())throw Error('Enter a name.')})
  if(!v)return
  const result=await api('workspaces/create',{name:v.name.trim()})
  sessionStorage.setItem('space',result.workspace)
  sessionStorage.removeItem('project')
  location.replace('/workspace')
 }
 async function logout(){
  await authenticate('sign-out')
  for(const k of ['space','project','pendingReview','pendingWorkspace','assistantRequest'])sessionStorage.removeItem(k)
  changes.postMessage('session')
  location.replace('/')
 }
 function storage(project){
  const space=workspace().active.id
  storagePanel(workspace().active,api,refresh,()=>workspace().active.id,present,project?()=>{
   if(workspace().active.id!==space)return
   if(!find(project))return notify('The saved scenario is no longer in this workspace.')
   return go('Editor',project).catch(()=>notify('Could not reopen the saved scenario. Try again from Scenarios.'))
  }:null)
 }
 async function load(id){
  const w=await api('workspace',{},id)
  if(w.selected.version!==find(id)?.version)throw Error('This scenario changed. Refresh before recording.')
  return w
 }
 async function cli(id,w){
  const list=online(w)
  if(!list.length){
   if(!computers(w).length&&w.active.role!=='owner'){
    notify('Ask the workspace owner to pair a computer in Recording devices.')
    return
   }
   const paired=computers(w).length>0
   const help=paired?
    `<p><strong>Paired computer offline</strong></p><p>Run this command on a paired computer and leave the terminal open while recording.</p>${command('itsademo device run')}`:
    '<p><strong>No paired computers yet</strong></p><p>Choose Pair a computer to see the setup command. Run it on the computer that will record your scenario.</p>'
   const ok=await ask('No computer online',help,paired?'Open devices':'Pair a computer',undefined,paired?copyCommand:undefined)
   if(ok)return paired?go('Devices'):pair()
   return
  }
  const p=w.plan
  const form=await ask('Record on a computer',`<p><strong>${esc(w.selected.name)}</strong> · ${esc(p?.site||'Forma sample')}</p>
    <div class="runSummary">The browser runs on the selected computer. Follow progress here in Workspace.</div>
    <label>Computer<select name="device">${options(list.map(r=>[r.id,r.name+' · '+r.id.slice(0,8)]))}</select></label>
    ${p?`<label>Browser<select name="session"><option value="fresh">Fresh browser</option>${p.site.startsWith('https://')?'<option value="profile">Dedicated Chrome profile for this site</option>':''}</select></label>
    <label>Save video and report<select name="storage"><option value="local">On the paired computer only</option><option value="workspace" ${w.storageFull?'disabled':''}>Privately in this workspace</option></select></label>
    <strong class="approvalTime">Approve in the terminal within two minutes.</strong>
    <small role="status" data-save-hint>Only job status returns here for a local recording.</small>
    ${p.inputs?approval(p):''}`:'<p>The sample will run automatically and save a private video in this workspace.</p>'}`,'Request recording',undefined,form=>{
    const storage=form.elements.storage
    if(storage)storage.onchange=()=>{form.querySelector('[data-save-hint]').textContent=storage.value==='local'?'Only job status returns here for a local recording.':'Both the video and report will upload privately to this workspace.'}
  })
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
    if(await ask('Workspace storage is full',`<p>Your scenario is saved. Free up space before recording or uploading a video.</p><p>Return to <strong>${esc(w.selected.name)}</strong> from Storage &amp; trash.</p>`,'Manage storage'))storage(id)
    return
   }
   const reason=websiteBlock(w,full)
   if(reason)return manualWebsite(website,reason)
  }
  if(w.requiresTab||!w.revision){
   const note=w.requiresTab?'Use the browser extension for private sign-in steps.':w.issue||'Finish the scenario before recording.'
   if(document.querySelector('.editTop')){
    const target=document.querySelector('[data-ed="ext:start"]')
    const extension=w.requiresTab&&target?.offsetWidth&&getComputedStyle(target).visibility==='visible'
    const back=await ask('Recording requirements',`<p><strong>${esc(w.selected.name)}</strong></p><p>${esc(note)}</p><small>No recording started. Your current edits stay open.</small>`,extension?'Show extension controls':'Back to editor')
    if(back&&extension){
     const start=document.querySelector('[data-ed="ext:start"]')
     start?.focus({preventScroll:true})
     start?.scrollIntoView({block:'center'})
    }
   }else{
    await go('Editor',id)
    notify(note)
   }
   return
  }
  const cloud=(!w.selected.custom||w.live||w.siteCopy)&&w.runners.some(r=>r.target==='managed'&&r.online)
  if(mode==='setup'||mode==='cloud'&&!cloud){
   const actions=[...(cloud?[['cloud','Cloud browser']]:[]),['cli','Paired CLI computer']]
   let reviewSites=false
   const form=await ask('Recording options',`<p>${esc(w.selected.name)} · ${esc(w.plan?.site||'Forma sample')}</p>
    ${cloud?'':'<small>The cloud browser is unavailable for this scenario.</small>'}
    <label>Record with<select name="method">${options(actions)}</select></label>
    ${w.manageResources?'<button type="button" data-sites>Review sites for missing images or data</button>':''}`,'Continue',undefined,form=>{
     const sites=form.querySelector('[data-sites]')
     if(sites)sites.onclick=()=>{reviewSites=true;form.requestSubmit()}
    })
   if(!form)return
   mode=reviewSites?'connections':form.method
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
   <small class="runSummary">${w.cloudUsage?esc(usage(w))+'. ':''}This uses one cloud start.${queue?.running?' The cloud browser will start after the current recording finishes.':''}</small>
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
 return {settings,runners,connectionsMcp,pair,revoke,create,logout,storage,recording,site}
}
