import { $,esc,btn,ic,options,when,tag,tabs,mark,flatten,nameOf,notify,ask } from './desk-ui.mjs'
import { blank,readEditable } from './model.mjs'
import { scenarioEditor } from './scenario-editor.mjs'
import { scenarioVideos } from './scenario-videos.mjs'
import { reviewRecording } from './desk-review.mjs'
import { recordingDevices } from './desk-devices.mjs'
import { workspaceSetup } from './desk-setup.mjs'

const preview=false
let space=sessionStorage.getItem('space'),current=sessionStorage.getItem('project')
async function api(path,body={},project=current) {
 const res=await fetch('/v1/'+path,{method:'POST',keepalive:path.endsWith('/cancel'),headers:{'Content-Type':'application/json','X-Itsademo':'preview',
  ...(space?{'X-Workspace':space}:{}),...(project?{'X-Project':project}:{})},body:JSON.stringify(body),signal:AbortSignal.timeout(20000)})
 if(res.status===401)location.replace('/')
 const result=await res.json()
 if(!res.ok)throw Object.assign(Error(result.error),{status:res.status})
 return result
}
const routes={Home:'home',Applications:'layers',Scenarios:'list',Recordings:'recordings',Submissions:'upload',Devices:'screen',Settings:'settings'}
let devices
const envs=['Production','Staging','Local development']
const terminal=['completed','saved','failed','interrupted','declined','cancelled']
let ws,items=[],runs=[],sites=[],apps=[],page='Home',activeId,activeApp,detail='Overview',editor,epoch=0,working=false
let filter={},grid=false
const batch=new Set()
const find=id=>items.find(x=>x.id===id)
const open=id=>api('projects/open',{},id)
const loadVersions=id=>api('catalog/versions',{},id)
const label=state=>state?terminal.includes(state)?state[0].toUpperCase()+state.slice(1):state==='queued'?'Queued':'Running':'Draft'
const heading=(title,sub)=>`<div class="title"><h2>${esc(title)}</h2><p>${esc(sub)}</p></div>`
const panel=(title,body,tool='')=>`<section class="panel"><div class="cap"><h3>${esc(title)}</h3>${tool}</div>${body}</section>`
const media=(job,action)=>'/v1/media/'+encodeURIComponent(space)+'/'+encodeURIComponent(job.project)+'/'+encodeURIComponent(job.id)+'/'+encodeURIComponent(action)
const host=o=>o==='forma'?'Forma sample':URL.parse(o)?.host||'No website'
const config=o=>sites.find(s=>s.origin===o)??{name:host(o),environment:o==='forma'||/^http:/.test(o)?'Local development':o?'Production':'Unassigned',origin:o}
const duration=s=>Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0')
const showError=e=>notify(e.message||'Unable to load workspace.')
async function refreshSetup(){
 ws=await api('workspace')
 await sync()
 if(editor)await go('Editor',activeId)
 else render()
}
const changes=preview?null:new BroadcastChannel('itsademo-platform')
const setup=preview?null:workspaceSetup({api,present,workspace:()=>ws,changes,refresh:refreshSetup,go:async(next,id)=>{
 await sync()
 if(next==='Devices'){ws=await api('workspace');await devices.refresh()}
 return go(next,id)
},find})
async function sync(){
 const data=await api('catalog/list')
 sites=data.sites
 runs=data.runs
 items=data.items.map(x=>{
  const site=config(x.origin),history=runs.filter(j=>j.project===x.id)
  return {...x,app:site.name,env:site.environment,history,status:label(history.find(j=>!j.assembled)?.state)}
 })
 apps=[...new Set([...items.map(x=>x.app),...sites.map(x=>x.name)])].map(name=>{
  const rows=items.filter(x=>x.app===name)
  const origins=[...new Set([...sites.filter(s=>s.name===name).map(s=>s.origin),...rows.map(x=>x.origin)])]
  return {name,rows,sites:origins.map(config),videos:rows.flatMap(x=>x.history).filter(j=>j.state==='completed').length}
 })
 if(!find(activeId))activeId=items[0]?.id
 if(!apps.some(a=>a.name===activeApp))activeApp=apps[0]?.name
}
const compact=matchMedia('(max-width:900px)')
const menu=()=>`<button type="button" class="plain mobile" data-act="collapse" aria-label="Toggle navigation" aria-expanded="false" aria-controls="side">${ic('menu')}</button>`
function setDrawer(open){
 document.body.classList.toggle('drawer',open)
 $('#work').inert=open
 for(const b of document.querySelectorAll('.mobile[data-act=collapse]')){
  b.setAttribute('aria-expanded',String(open))
 }
 if(open)$('#side nav .on')?.focus()
}
function dismissDrawer(){
 setDrawer(false)
 if(compact.matches)(currentView()||$('#bar')).querySelector('.mobile')?.focus()
}
const currentView=()=>$('#masks[open]')||$('.workspace-view[open]')
// Keep the current page mounted while a tool uses the content column. The
// shared rail and the mobile drawer stay outside the tool's scroll area.
function present(panel){
 if(!panel.closest('#work'))$('#work').append(panel)
 const header=panel.firstElementChild
 if(!header.querySelector('.mobile'))header.insertAdjacentHTML('afterbegin',menu())
 const token=epoch,scroll=window.scrollY,previous=document.activeElement
 panel.classList.add('workspace-view')
 panel.show()
 panel.scrollTop=0
 sidebar()
 document.title=panel.querySelector('h2').textContent+' · ItsaDemo!'
 panel.addEventListener('close',()=>{
  if(panel.open||token!==epoch)return
  const remaining=currentView()
  sidebar()
  document.title=(remaining||$('#bar')).querySelector('h1,h2').textContent+' · ItsaDemo!'
  if(!remaining)window.scrollTo(0,scroll)
  if(previous?.isConnected)previous.focus({preventScroll:true})
 },{once:true})
}
async function leaveTools(){
 if(brandTools?.busy()){notify('Wait for the current action to finish.');return false}
 if(videoEditor&&!await videoEditor.close()){
  dismissDrawer()
  notify('Finish saving the video before leaving.')
  return false
 }
 const guarded=$('#brands[open],#storage-panel[open]')
 if(guarded){
  guarded.querySelector('.close').click()
  if(guarded.open){dismissDrawer();return false}
 }
 $('#masks[open]')?.close()
 const review=$('#project-review[open]')
 if(review){
  history.replaceState(null,'',location.pathname)
  review.close()
 }
 return true
}
compact.addEventListener('change',()=>setDrawer(false))
$('#dismiss-nav').onclick=dismissDrawer
document.addEventListener('keydown',e=>{
 if(e.key!=='Escape'||e.defaultPrevented||$('dialog:modal'))return
 if(document.body.classList.contains('drawer'))dismissDrawer()
 else if(currentView())currentView().querySelector('.close,[aria-label="Close review"]').click()
 else return
 e.preventDefault()
})
function section(){
 if($('#assembly[open],#project-review[open],#masks[open]'))return editor?'Scenarios':'Recordings'
 return {Editor:'Scenarios',Tools:'Scenarios',Queue:'Home'}[page]||page
}
function sidebar(){
 const online=devices?.online||0
 $('#side').innerHTML=`<div class="brand"><button data-act="nav:Home"><img src="/logo.png" alt="ItsaDemo!"></button>${btn('collapse','','panel','plain','Toggle navigation')}</div>
 <nav aria-label="Workspace">${Object.entries(routes).map(([p,k])=>btn('nav:'+p,p,k,p===section()?'on':'',p)).join('')}</nav>
 <div class="foot"><label>Workspace<select id="space">${options(ws.spaces.map(s=>[s.id,s.name]),space)}</select></label>
 ${btn('nav:Devices',online?online+' browser'+(online===1?'':'s')+' online':'Recording devices','',online?'online':'offline')}
 <div class="account"><b>${esc(ws.account.name.slice(0,2).toUpperCase())}</b><div><strong>${esc(ws.account.name)}</strong><small>${esc(ws.account.email)}</small></div></div></div>`
 $('#side nav .on')?.setAttribute('aria-current','page')
}
function frame(){
 const title=page==='Tools'?'Brand and export':page==='Editor'?'Scenarios':page==='Queue'?'Production queue':page==='Devices'?'Recording devices':page
 const tools={Home:btn('new','New demo','plus','primary'),Scenarios:btn('new','New scenario','plus','primary'),Applications:btn('add','Add application','plus','primary'),Recordings:btn('new','New demo','plus','primary'),Queue:btn('refresh','Refresh','repeat')}
 sidebar()
 $('#bar').innerHTML=`${menu()}<h1>${title}</h1>
 <div class="crumb">${btn('nav:Home','','home','plain','Home')}${ic('right')}${section()==='Scenarios'&&page!=='Scenarios'?btn('nav:Scenarios','Scenarios','','plain')+ic('right')+esc(find(activeId)?.name):esc(ws.active.name)}</div>
 ${preview?'<small class="demoNote">Offline preview</small>':page==='Scenarios'?btn('import','Import','upload','','Import scenario'):''}${tools[page]||''}`
 document.title=(currentView()?.querySelector('h2').textContent||title)+' · ItsaDemo!'
 document.body.classList.toggle('editing',page==='Editor')
}
const table=(titles,rows)=>`<div class="tableWrap"><table><thead><tr>${titles.map(t=>'<th>'+t+'</th>').join('')}</tr></thead><tbody>${rows.join('')||`<tr><td colspan="${titles.length}">No matches. Try a different filter.</td></tr>`}</tbody></table></div>`
function queueNote(j){
 if(j.state==='awaiting')return 'Approve in the terminal'
 if(j.assembled)return j.state==='queued'?'Waiting for renderer':'Rendering video'
 if(j.state==='preparing'&&j.interactive)return 'Private sign-in'
 if(j.sceneCount)return (j.target==='device'?'Paired computer · ':'')+'Scene '+(j.scene+1)+' of '+j.sceneCount
 if(j.target==='device')return 'Paired computer'
 return j.state==='queued'?'Waiting for a cloud browser':'Recording scenario'
}
function queue(){
 const active=runs.filter(j=>!terminal.includes(j.state))
 return active.map(j=>`<div class="queueRow">${ic('recordings')}<div><strong>${esc(find(j.project)?.name)}</strong><small>${queueNote(j)}</small></div>
 ${j.progress?`<progress value="${j.progress}" max="100"></progress>${j.progress}%`:''}${tag(j.state[0].toUpperCase()+j.state.slice(1))}${page==='Queue'?btn('cancel:'+j.id,'Cancel'):''}</div>`).join('')||'<p class="empty">No recordings in progress.</p>'
}
function production(){
 const q=ws.recordingQueue,next=find(q?.nextProject)
 const capacity=q?`<div class="deviceRow"><strong>Cloud recordings</strong><small>${q.running} running · ${q.waiting} waiting · ${q.limit} places total${next?' · Up next: '+esc(next.name):''}</small></div>`:''
 const past=runs.filter(j=>terminal.includes(j.state)&&find(j.project)).slice(0,12)
 return panel('Production queue',capacity+'<div id="queue">'+queue()+'</div>')+
  (past.length?panel('Recent activity',past.map(j=>{
   const message=j.mediaFull?'Storage is full. Open Storage and trash in Recordings.':
    j.blocked?'A site connection was blocked. Check the scenario’s run history.':
    j.state==='saved'?'Saved on the paired computer.':
    j.assembled&&j.state==='interrupted'?'Open Assemble to create a new export.':
    j.state==='interrupted'||j.state==='failed'?(Number.isInteger(j.scene)?'Last reported scene '+(j.scene+1)+'. ':'')+'Check the application for changes before trying again.':
    j.state==='completed'?(j.shared?'Public · Link only':'Private'):''
   return `<div class="queueRow">${ic('recordings')}<div><strong>${esc(find(j.project).name)}</strong><small>${when(j.time)}${message?' · '+message:''}</small></div>
    ${tag(label(j.state))}${j.state==='completed'?btn('play:'+j.id,'Play','play'):btn('runs:'+j.project,'Runs','clock')}</div>`
  }).join('')):'')
}
const thumb=j=>preview?`<img src="${j?.image||'/frame-1.png'}" alt="">`:j?`<video muted playsinline preload="metadata" src="${media(j,'movie')}#t=0.1"></video>`:'<img src="/frame-1.png" alt="Forma">'
const recent=()=>runs.filter(j=>j.state==='completed'&&find(j.project))
function recordings(limit){
 const all=recent()
 const videos=limit?all.slice(0,limit):all.filter(j=>matches({...find(j.project),status:j.shared?'Public':'Private'}))
 const empty=all.length?'No matching recordings. Try a different filter.':'Your completed recordings will appear here.'
 return `<div class="films">${videos.map(j=>`<article><button class="poster" data-act="play:${j.id}" aria-label="Play ${esc(j.title||find(j.project).name)}">${thumb(j)}<time>▶ ${duration(j.seconds)}</time></button>
 <div><strong>${esc(j.title||find(j.project).name)}</strong><small>${when(j.time)}</small><small>${j.shared?'Public · Link only':'Private'}${j.assembled?' · Assembly':''}</small>
 <div class="row">${btn('play:'+j.id,'Play','play')}${preview?btn('play:'+j.id,'Review','recordings'):`<a class="button" href="${media(j,'download')}" download>${ic('download')} MP4</a>${!j.assembled&&ws.active.role==='owner'?btn('cut:'+j.id,'Edit video','film'):''}`}</div></div></article>`).join('')||'<p class="empty">'+empty+'</p>'}</div>`
}
function search(){return `<label class="search">${ic('search')}<input type="search" placeholder="Search ${page==='Home'?'scenarios':page.toLowerCase()}…" aria-label="Search" id="query" value="${esc(filter.query)}"></label>`}
function filt(k,name,arr){return `<select aria-label="${name}" data-filter="${k}">${options([['',name],...new Set(arr)],filter[k])}</select>`}
const statuses=()=>filt('status','All statuses',items.map(x=>x.status))
function home(){
 const x=items[0],film=x.history.find(j=>j.state==='completed')
 const cover=film||x.sample||preview?thumb(film):`<div class="cover">${mark(x.app)}${esc(x.app)}</div>`
 return (devices?.strip()||'')+`<div class="homeGrid">${panel('Continue where you left off',`<div class="resume"><div class="poster">${cover}</div>
 <div><h3>${esc(x.name)}</h3><div class="row">${mark(x.app)}${esc(x.app)}</div>${tag(x.status)}
 <div class="row muted">${ic('list')} ${x.steps} steps ${ic('clock')} v${x.version}</div>
 ${btn('edit:'+x.id,'Continue editing','annotate','primary')}${btn('run:'+x.id,preview?'Run rehearsal':'Record video',preview?'play':'circle')}</div></div>`)}
 ${panel('Production queue','<div id="queue">'+queue()+'</div>',btn('nav:Queue','View queue','arrow'))}</div>
 ${panel('Your scenarios','<div id="results"></div>','<div class="row">'+search()+statuses()+'</div>')}
 ${panel('Recent recordings',recordings(3),btn('nav:Recordings','View all recordings','arrow'))}`
}
function library(){
 const scenarios=page==='Scenarios'
 return heading(page,scenarios?'Manage and run reusable walkthroughs across your applications.':'Manage the applications and environments used in your demos.')+
 `<div class="library"><section><div class="filters">${search()}${scenarios?filt('app','All applications',apps.map(a=>a.name))+statuses():''}
 ${filt('env','All environments',envs)}<div class="switch">${btn('grid','Grid','grid',grid?'on':'')}${btn('list','List','list',grid?'':'on')}</div></div>
 ${scenarios?'<div class="row" id="batch"></div>':''}<div id="results"></div></section><aside id="detail" class="panel"></aside></div>`
}
const matches=x=>(x.name+' '+(x.app||'')).toLowerCase().includes((filter.query||'').trim().toLowerCase()) && (!filter.app||x.app===filter.app)&&(!filter.status||filter.status===x.status)&&(!filter.env||x.env===filter.env||x.sites?.some(s=>s.environment===filter.env))
function results(){
 const el=$('#results')
 if(!el)return
 if(page==='Recordings'){el.innerHTML=recordings();return}
 const scenarios=page==='Scenarios',applications=page==='Applications'
 const rows=(applications?apps:items).filter(matches)
 if(scenarios){
  for(const id of batch)if(!rows.some(x=>x.id===id))batch.delete(id)
  $('#batch').innerHTML=btn('batch',(preview?'Rehearse':'Record')+' selected ('+batch.size+')',preview?'play':'circle','accent')+(batch.size?btn('uncheck','Clear selection','close','plain'):'')
  $('#batch button').disabled=!batch.size
 }
 if(applications&&!rows.some(a=>a.name===activeApp))activeApp=rows[0]?.name
 if(scenarios&&!rows.some(x=>x.id===activeId))activeId=rows[0]?.id
 const titles=applications?['Application','Environments','Scenarios','Recordings','Last activity']:scenarios?
 ['<input type="checkbox" id="all" aria-label="Select visible scenarios" '+(rows.length&&batch.size===rows.length?'checked':'')+'>','Scenario','Application','Environment','Steps','Last run','Status']:['Name','Application','Last run','Status','Action']
 const entries=rows.slice(0,scenarios||applications?undefined:4).map(x=>{
  const selected=applications?x.name===activeApp:x.id===activeId
  const action=applications?'app:'+apps.indexOf(x):scenarios?'select:'+x.id:'edit:'+x.id
  const name=`<button class="plain name" data-act="${action}">${applications||scenarios?mark(x.name):ic('list')}<span><strong>${esc(x.name)}</strong><small>${esc(applications?host(x.sites[0].origin):x.desc||host(x.origin))}</small></span></button>`
  const check=scenarios?`<input type="checkbox" data-pick="${x.id}" aria-label="Select ${esc(x.name)}" ${batch.has(x.id)?'checked':''}>`:''
  if(grid&&page!=='Home')return `<div class="tile ${selected?'chosen':''}">${check}${name}${applications?x.rows.length+' scenarios':tag(x.status)+' '+tag(x.env)}</div>`
  const cells=applications?[name,x.sites.length,x.rows.length,x.videos,when(Math.max(0,...x.rows.map(s=>s.history[0]?.time||0)))]:scenarios?[check,name,esc(x.app),tag(x.env),x.steps,when(x.history[0]?.time),tag(x.status)]:[name,'<div class="row">'+mark(x.app)+esc(x.app)+'</div>',when(x.history[0]?.time),tag(x.status),btn(action,'Open')]
  return `<tr data-row="${action}" class="${page!=='Home'&&selected?'chosen':''}">${cells.map(v=>'<td>'+v+'</td>').join('')}</tr>`
 })
 el.innerHTML=grid&&page!=='Home'&&entries.length?'<div class="tiles">'+entries.join('')+'</div>':table(titles,entries)
 if($('#detail'))inspect()
}
function records(x,details=[]){
 return x.history.map(j=>{
  const job=details.find(d=>d.id===j.id)
  const note=job?.mediaFull?'Storage is full. Free up space before recording again.':
   job?.blocked?'The browser blocked part of this site. Review the allowed connections or use a paired computer.':
   job?.storage==='local'&&j.state==='saved'?'Saved on the paired computer.':
   j.state==='interrupted'?'No video was saved. Check the app for changes before retrying.':''
  return `<div class="history">${tag(label(j.state))}<small>${when(j.time)}</small>${j.state==='completed'?btn('play:'+j.id,'Review','play'):''}</div>
   ${note?'<p class="muted">'+note+'</p>':''}${job?.blockedSites?btn('hints:'+j.id,'Review blocked sites ('+job.blockedSites+')','settings'):''}`
 }).join('')||'<p>No runs yet.</p>'
}
// Detail reads can finish after the user opens the editor or switches tabs.
// Keep the action lock for writes and navigation, never for this background read.
function inspect(){
 const seq=++epoch
 loadDetail(seq).catch(e=>{if(seq===epoch)showError(e)})
}
async function loadDetail(seq){
 const side=$('#detail')
 const app=page==='Applications',x=app?apps.find(a=>a.name===activeApp):find(activeId)
 if(!x){side.innerHTML='<p>Select a result to see details.</p>';return}
 const info=app?host(x.sites[0].origin):x.app
 side.innerHTML=`<div class="row identity">${mark(x.name)}<div><h3>${esc(x.name)}</h3><small>${esc(info)}</small></div>${app?'':btn('edit:'+x.id,'Open scenario','northeast')}</div>
 ${tabs('tab',app?['Overview','Environments','Settings']:['Overview','Runs','Versions'],detail)}
 <div id="info"></div><footer>${app?btn('create','Create scenario','play','primary'):btn('edit:'+x.id,'Edit scenario','annotate','primary')+btn('run:'+x.id,preview?'Run rehearsal':'Record video',preview?'play':'circle')}</footer>`
 const infoEl=$('#info')
 if(app){
  const names=`<h3>Environments</h3>${x.sites.map((s,j)=>`<div class="history">${tag(s.environment)}<span>${esc(host(s.origin))}</span>${s.origin&&s.origin!=='forma'?btn('site:'+j,'','annotate','','Edit environment'):''}</div>`).join('')}`
  infoEl.innerHTML=detail==='Settings'?'<p>Manage recording devices across this workspace. Each scenario has its own cloud connections.</p>'+btn('nav:Devices','Recording devices','screen')+
   (preview?'':x.rows.filter(p=>!p.sample).map(p=>`<div class="history"><strong>${esc(p.name)}</strong>${btn('options:'+p.id,'Recording options','settings')}</div>`).join('')):
  names+(detail==='Overview'?`<div class="between"><h3>Recent scenarios</h3>${btn('byApp','View all','arrow','plain')}</div>
  ${x.rows.slice(0,4).map(p=>`<div class="history">${btn('edit:'+p.id,p.name,'list','plain')}${tag(p.status)}</div>`).join('')}`:btn('addEnv','Add environment','plus'))
  return
 }
 if(detail==='Runs'){
  infoEl.innerHTML=records(x)
  if(!preview&&x.history.length){
   const w=await api('workspace',{},x.id)
   if(seq===epoch)infoEl.innerHTML=records(x,w.jobs)
  }
  return
 }
 if(detail==='Versions'){
  const versions=await loadVersions(x.id)
  if(seq!==epoch)return
  infoEl.innerHTML=`<h3>Current version · ${x.version}</h3>${versions.map(v=>`<div class="history">v${v.version}<small>${when(v.date)}</small>${btn('restore:'+v.version,'Open as draft')}</div>`).join('')||'<p>No earlier checkpoints. Save a change in the scenario editor to keep the previous version.</p>'}`
  return
 }
 infoEl.innerHTML=`<dl>${Object.entries({Application:esc(x.app),Environment:tag(x.env),Steps:x.steps,'Last run':when(x.history[0]?.time),Status:tag(x.status)}).map(([k,v])=>`<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl><h3>Scenario steps</h3><ol></ol>`
 const {draft}=await open(x.id)
 if(seq===epoch)infoEl.querySelector('ol').innerHTML=flatten(draft).map(({item},n)=>`<li><b>${n+1}</b><span>${esc(nameOf(item))}</span></li>`).join('')
}
function render(){
 frame()
 $('#main').innerHTML=page==='Home'?home():['Applications','Scenarios'].includes(page)?library():
 page==='Recordings'?`<div class="filters">${search()}${filt('app','All applications',apps.map(x=>x.name))}${filt('status','All visibility',['Private','Public'])}</div>`+
  panel('Recordings','<div id="results"></div>',preview?'':'<div class="row">'+btn('screen','Upload screen recording','upload')+(ws.active.role==='owner'?btn('storage','Storage and trash','settings')+btn('assemble','Assemble','film'):'')+'</div>'):
 page==='Queue'?production():
 page==='Devices'?(devices?.view()||'')+(setup?.runners()||'')+panel('Other recording options',
  (preview?'':`<div class="deviceRow row">${ic('recordings')}<div><strong>This phone, tablet or computer</strong><small>Use your screen recorder, then choose a video to save privately.</small></div>${btn('screen','Upload screen recording','upload')}</div>`)+
  ws.runners.filter(r=>preview||r.target==='managed').map(r=>`<div class="deviceRow row">${ic('server')}<div><strong>${r.target==='managed'?'Cloud browser':esc(r.name||r.id)}</strong></div>${tag(r.online?'Online':'Offline')}</div>`).join('')):
 page==='Submissions'?panel('Submissions','<p class="empty">Submission tracking is planned. Download review videos from Recordings.</p>',btn('nav:Recordings','Recordings','recordings')):
 setup?.settings()||panel('Workspace settings','<p class="empty">Settings are unavailable in this offline preview.</p>')
 results()
}
function tools(id=current){
 if(preview)return notify('Sign in to Workspace to use recording tools.')
 return go('Tools',id)
}
let brandTools
async function go(next,id,restore,extra={}){
 if(editor?.saving())return notify('Finishing your save. Try again in a moment.')
 if(editor?.dirty()&&!confirm('Leave without saving changes to this scenario?'))return
 if(!await leaveTools())return
 const token=++epoch
 let data,toolsPage
 if(next==='Editor'||next==='Tools'){
  if(page==='Tools')await sync()
  if(next==='Tools')toolsPage=await import('./desk-tools.mjs')
  data=await open(id)
  if(extra.request&&extra.request.version!==data.version)throw Error('The scenario changed. Request a new recording.')
 }
 if(next==='Queue'&&!preview)ws=await api('workspace')
 if(token!==epoch)return
 editor?.dispose()
 editor=null
 brandTools=null
 filter=extra;batch.clear();detail='Overview'
 page=next
 if(!preview&&!reviewRoute())history.replaceState(null,'',data?'#'+space+'/'+id+(next==='Tools'?'/tools':'/edit'):location.pathname)
 if(id)activeId=id
 setDrawer(false)
 if(next==='Tools'){
  frame()
  brandTools=toolsPage.mountTools({data,post:(path,body)=>api(path,body,id),project:id,present})
 }else if(next==='Editor'){
  frame()
  const x=find(id)
  editor=scenarioEditor({data,restore,item:x,space,preview,sites:apps.flatMap(x=>x.sites),records:()=>records(x),
   videos:preview?null:context=>scenarioVideos({...context,media,edit:ws.active.role==='owner'?editVideo:null,review:reviewTake}),
   api:(path,body)=>api(path,body,id),
   tools:()=>tools(id),setup:method=>preview?tools(id):setup.recording(id,method),recordVideo:()=>execute([id]),history:()=>go('Scenarios',id).then(()=>{if(!editor){detail='Versions';results()}}),
   save:async(draft,version,checkpoint)=>{
    const result=await api('projects/update',{draft,version,checkpoint},id)
    // A failed catalog refresh must not turn a successful write into a conflict.
    await sync().catch(showError)
    if(token===epoch)frame()
    return result.version
   }})
  if(extra.connect)editor.connect()
 }else render()
 window.scrollTo(0,0)
}
async function addSite(previous){
 const v=await ask(previous?'Edit environment':'Add application',`<label>Application name<input name="name" required maxlength="60" value="${esc(previous?.name)}"></label>
 <label>Website origin<input name="url" type="url" required placeholder="https://app.example.com" value="${esc(previous?.origin)}" ${previous?.origin?'readonly':''}></label>
 <label>Environment<select name="environment">${options(envs,previous?.environment)}</select></label>`,'Save',v=>{
  const url=URL.parse(v.url)
  if(!v.name.trim()||!url||url.username||url.password||url.pathname!=='/'||url.search||url.hash||!['https:','http:'].includes(url.protocol))throw Error('Enter a name and website origin without a path or credentials.')
  if(!previous?.origin&&sites.some(s=>s.origin===url.origin))throw Error('This address already has an environment.')
 })
 if(!v)return
 await api('catalog/site',v)
 activeApp=v.name.trim()
 await sync();await go('Applications')
}
async function create(app){
 const choices=app?app.sites:apps.flatMap(x=>x.sites)
 const v=await ask('New scenario',`<label>Scenario name<input required name="title" maxlength="60"></label><label>Starting point<select name="origin">${options([...choices.filter(s=>s.origin).map(s=>[s.origin,s.name+' · '+host(s.origin)]),['','Blank scenario']])}</select></label>`,'Create',v=>{if(!v.title.trim())throw Error('Enter a name.')})
 if(!v)return
 const name=v.title.trim()
 const {project}=await api('projects/create',v.origin==='forma'?{name,example:'Brand refresh'}:{draft:{...blank(),name,url:v.origin}})
 await sync()
 await go('Editor',project)
}
async function importScenario(){
 const value=await ask('Import scenario',`<label>Scenario file<input type="file" name="file" accept=".json" required></label>
  <p>Choose a .itsademo.json file. Any included brand artwork will also be saved. Only use test data. Remove any passwords, private links and tokens before importing.</p>
  <p>This saves a new scenario in ${esc(ws.active.name)} for review. No steps will run.</p>`,'Import and open',({file})=>{
    if(!file.size||file.size>11000000)throw Error('Choose a non-empty scenario under 11 MB including artwork.')
  })
 if(!value)return
 let input
 try{input=JSON.parse(await value.file.text())}catch{throw Error('Choose a valid scenario JSON file.')}
 const branded=input?.format==='itsademo.project.v2'
 if(branded&&!input.brand)throw Error('This file is missing its brand kit.')
 const draft=readEditable(branded?input.project:input)
 const url=URL.parse(draft.url)
 if(url?.username||url?.password)throw Error('Remove credentials from the starting URL before importing.')
 const {project}=await api('projects/create',{draft,...(branded?{kit:input.brand}:{})})
 await sync()
 await go('Editor',project)
}
async function screenRecording(item){
 const {uploadScreen}=await import('./desk-screen.mjs')
 if(await uploadScreen({space,items,item})){await sync();await go('Queue')}
}
async function execute(ids){
 if(!ids.length)return
 if(devices&&ids.length===1&&!find(ids[0]).sample){
  const item=find(ids[0]),target=await devices.choose(item)
  if(!target)return
  if(target==='local'){
   if(editor&&activeId===item.id)return editor.connect()
   return go('Editor',item.id,null,{connect:true})
  }
  if(target==='sent')return go('Devices')
  if(target==='file')return screenRecording(item)
  return setup.recording(item.id,target==='setup'?'cli':'cloud')
 }
 const plans=[]
 for(const id of ids){
  const w=await api('workspace',{},id)
  if(w.selected.version!==find(id).version)throw Error('A scenario changed. Refresh before running.')
  if(w.requiresTab){
   const ok=await ask('Sign in privately',`<p>Open ${esc(w.selected.name)} and use the browser extension to run this scenario. No jobs have started.</p>`,'Open scenario')
   if(ok)await go('Editor',id)
   return
  }
  if(!w.revision||(!preview&&((w.selected.custom&&!w.live&&!w.siteCopy)||!w.runners.some(r=>r.target==='managed'&&r.online)))){
   const ok=await ask('Recording setup needed',`<p>${esc(w.issue||'Cloud recording is unavailable for this scenario. Choose a paired computer or check the site settings. No runs have started.')}</p>`,'Recording options')
   if(ok)await setup?.recording(id)
   return
  }
  plans.push({id,w,body:{request:crypto.randomUUID(),revision:w.revision,target:'managed',visibility:'private',...(w.live?{live:w.live.id}:w.siteCopy?{snapshot:w.siteCopy.sha256}:{})}})
 }
 const risk=plans.some(({w})=>w.selected.custom&&!w.siteCopy)
 const ok=await ask(preview?'Run rehearsal?':ids.length===1?'Record video?':'Record '+ids.length+' videos?',`<p>${preview?'Offline rehearsal only. No websites will be contacted.':'Record privately in the cloud, signed out. Each run uses one cloud start. For sign-in or device recording, use Recording options in the scenario editor.'}</p>
 ${plans.map(({w})=>`<p><strong>${esc(w.selected.name)}</strong><br>${esc(w.plan?.site||'Forma sample')} · ${w.plan?.inputs||0} inputs</p>`).join('')}
 ${risk?'<label class="check"><input required type="checkbox">I reviewed these actions and approve changes, including any publishing, submissions or account updates.</label>':''}`,preview?'Run rehearsal':'Confirm and record')
 if(!ok)return
 let n=0
 try{
  for(const plan of plans){await api('jobs',plan.body,plan.id);n++}
 }catch(e){throw Error(n+' runs confirmed. Check the queue before retrying. '+e.message)}
 finally{await sync();await go('Queue')}
}
const reviewRoute=()=>/^#([a-f0-9-]{36})\/([a-f0-9-]{36})\/review\/([a-f0-9-]{36})$/.exec(location.hash)
let videoEditor
async function videoAction(job,mask){
 try{
  const token=epoch
  const {workspaceCuts}=await import('./workspace-cuts.mjs')
  const data=await open(job.project)
  if(token!==epoch)return
  videoEditor??=workspaceCuts({space,present,closed:()=>document.body.hidden,leave:()=>location.replace('/'),
   afterExport:()=>{
    $('#assembly').close()
    notify('Export queued. The new video will appear when ready.')
    if(!editor)sync().then(()=>go('Queue')).catch(showError)
   }})
  if(mask)return videoEditor.mask(job,...mask)
  await videoEditor.edit(job,data.draft,()=>token===epoch)
 }catch(error){showError(error)}
}
const editVideo=job=>videoAction(job)
function reviewTake(job){
 history.pushState({review:true},'','#'+space+'/'+job.project+'/review/'+job.id)
 return openReview()
}
async function openReview(){
 const route=reviewRoute()
 const hash=location.hash
 let job=route&&route[1]===space&&recent().find(j=>j.project===route[2]&&j.id===route[3])
 // Old email links can point outside the most recent 500 catalog entries.
 if(!job&&route&&route[1]===space&&find(route[2])){
  const take=await api('jobs/'+route[3]+'/status',{},route[2]).catch(()=>null)
  if(location.hash!==hash)return
  if(take?.state==='completed')job={...take,project:route[2],time:take.updated,shared:take.visibility==='public'}
 }
 if(!job){
  history.replaceState(null,'',location.pathname)
  return notify('This recording is unavailable in this workspace.')
 }
 let updated=false
 reviewRecording({job,media,present,edit:ws.active.role==='owner'?editVideo:null,mask:ws.active.role==='owner'?(job,...args)=>videoAction(job,args):null,title:job.title||find(job.project).name,
  post:(path,body)=>api(path,body,job.project),
  changed:(_,shared)=>{job.shared=shared;updated=true},
  onClose:()=>{
   if(location.hash===hash){
    if(history.state?.review)history.back()
    else history.replaceState(null,'',location.pathname)
   }
   if(updated&&!editor){
    if(page==='Recordings')results()
    else if(page==='Home')render()
   }
  }
 })
}
async function act(action){
 const [a,id]=action.split(':')
 const app=apps.find(x=>x.name===activeApp)
 switch(a){
  case 'collapse':
   if(!compact.matches)document.body.classList.toggle('collapsed')
   else if(document.body.classList.contains('drawer'))dismissDrawer()
   else setDrawer(true)
   return
  case 'nav':await sync();if(!preview&&['Devices','Settings'].includes(id))ws=await api('workspace');if(id==='Devices')await devices?.refresh();return go(id)
  case 'screen':return screenRecording()
  case 'device':{
   const request=await devices.action(id,action.split(':')[2])
   if(request)return go('Editor',request.project,null,{connect:true,request})
   render();return
  }
  case 'new':return create()
  case 'import':return importScenario()
  case 'add':return addSite()
  case 'site':return addSite(app.sites[id])
  case 'addEnv':return addSite({name:app.name})
  case 'byApp':return go('Scenarios',null,null,{app:activeApp})
  case 'create':return create(app)
  case 'app':activeApp=apps[id].name;detail='Overview';results();return
  case 'select':activeId=id;detail='Overview';results();return
  case 'tab':detail=id;return inspect()
  case 'edit':return go('Editor',id)
  case 'runs':await go('Scenarios',id);detail='Runs';return inspect()
  case 'restore':return go('Editor',activeId,(await api('catalog/version',{version:Number(id)},activeId)).draft)
  case 'run':return execute([id])
  case 'batch':return execute([...batch])
  case 'uncheck':batch.clear();results();return
  case 'grid':case 'list':grid=a==='grid';render();return
  case 'refresh':await sync();if(!preview)ws=await api('workspace');render();return
  case 'cancel':{
   const j=runs.find(r=>r.id===id)
   if(j&&await ask('Cancel this run?','<p>The current recording will stop.</p>','Stop recording')){
    await api('jobs/'+id+'/cancel',{},j.project)
    await sync();render()
   }
   return
  }
  case 'cut':return editVideo(runs.find(j=>j.id===id))
  case 'play':{
   const j=runs.find(j=>j.id===id)
   if(!j)return
   if(preview)return ask(j.title||find(j.project).name,thumb(j)+'<p>This is a sample still. Workspace recordings play the actual MP4.</p>','Close')
   history.pushState({review:true},'','#'+space+'/'+j.project+'/review/'+id)
   return openReview()
  }
  case 'options':return setup.recording(id)
  case 'hints':{
   const job=runs.find(j=>j.id===id)
   if(job)await setup.site(job.project,job.id)
   return
  }
  case 'newSpace':return setup.create()
  case 'logout':return setup.logout()
  case 'pair':return setup.pair()
  case 'revoke':return setup.revoke(id)
  case 'storage':return setup.storage()
  case 'assemble':{
   const videos=recent()
   if(!videos.length)return notify('Record a scenario to start assembling a video.')
   const v=await ask('Assemble video',`<label>Scenario<select name="id">${options(items.filter(x=>videos.some(j=>j.project===x.id)).map(x=>[x.id,x.name]),videos[0].project)}</select></label>`,'Open assembly')
   if(v)return editVideo({project:v.id})
   return
  }
 }
}
document.addEventListener('click',async e=>{
 if(e.target.closest('input,select,textarea,a')||e.target.closest('dialog')&&!e.target.closest('.mobile[data-act=collapse]'))return
 const control=e.target.closest('[data-act]'),row=e.target.closest('[data-row]')
 const a=control?.dataset.act||row?.dataset.row
 if(working||!a)return
 working=true
 try{await act(a)}catch(err){showError(err)}finally{working=false}
})
document.addEventListener('input',e=>{
 if(e.target.id==='query'){filter.query=e.target.value;results()}
})
document.addEventListener('change',async e=>{
 const t=e.target
 if(t.id==='space'){
  const target=t.value
  t.value=space
  if(working||editor?.dirty()&&!confirm('Discard changes and switch workspaces?'))return
  if(!await leaveTools())return
  sessionStorage.setItem('space',target);sessionStorage.removeItem('project');location.replace('/workspace');return
 }
 if(t.dataset.filter){filter[t.dataset.filter]=t.value;results()}
 if(t.dataset.pick||t.id==='all'){
  for(const id of t.dataset.pick?[t.dataset.pick]:items.filter(matches).map(x=>x.id))t.checked?batch.add(id):batch.delete(id)
  results()
 }
})
async function boot(){
 const proposal=!preview&&location.hash.startsWith('#prepare/')?location.hash.slice(9):null
 if(proposal!==null)history.replaceState(null,'',location.pathname)
 const route=!preview&&reviewRoute()
 const section=!preview&&/^#([a-f0-9-]{36})\/([a-f0-9-]{36})(?:\/(?:(edit|queue|recordings|tools)|(assemble)(?:\/([a-f0-9-]{36}))?))?$/.exec(location.hash)
 if(section){space=section[1];current=section[2]}
 const inbox=!preview&&/^#devices\/([a-f0-9-]{36})$/.exec(location.hash)
 if(inbox){space=inbox[1];current=null;history.replaceState(null,'',location.pathname)}
 if(route){space=route[1];current=route[2]}
 try{ws=await api('workspace')}catch(e){
  if(e.status!==404)throw e
  space=current=null;ws=await api('workspace')
 }
 space=ws.active.id;current=ws.selected.id
 let incoming
 if(proposal!==null){
  const {reviewProposal}=await import('./desk-handoff.mjs')
  incoming=await reviewProposal(proposal,ws).catch(showError)
  if(incoming&&incoming.space!==space){
   space=incoming.space
   current=null
   ws=await api('workspace')
   current=ws.selected.id
   sessionStorage.setItem('space',space)
   sessionStorage.setItem('project',current)
  }
 }
 if(route&&space===route[1]||inbox&&space===inbox[1]||section&&space===section[1]){
  sessionStorage.setItem('space',space)
  sessionStorage.setItem('project',current)
 }
 if(!preview)devices=recordingDevices({api,space,project:current,find})
 await Promise.all([sync(),devices?.refresh().catch(showError)])
 activeId=items[0]?.id
 if(section&&space===section[1]&&current===section[2]){
  history.replaceState(null,'',location.pathname)
  await go({edit:'Editor',tools:'Tools',queue:'Queue',recordings:'Recordings',assemble:'Recordings'}[section[3]||section[4]||'edit'],current)
  if(section[4]==='assemble'&&ws.active.role==='owner')await editVideo({project:current,id:section[5]})
 }else{
  const destination=location.hash
  await go(route||destination==='#assemble'?'Recordings':inbox?'Devices':destination==='#projects'?'Scenarios':'Home')
  if(destination==='#assemble'&&!preview&&ws.active.role==='owner')await act('assemble')
 }
 if(route)openReview()
 if(incoming&&incoming.space===space){
  working=true
  try{
   const {project}=await api('projects/create',{draft:incoming.draft})
   await sync()
   await go('Editor',project)
   if(incoming.choose)await execute([project])
  }catch(e){showError(e)}
  finally{working=false}
 }
 if(!preview)window.addEventListener('popstate',()=>{
  $('#masks[open]')?.close()
  $('#project-review')?.close()
  const route=reviewRoute()
  if(route&&route[1]===space)openReview()
  else if(location.hash&&(!editor||location.hash!=='#'+space+'/'+activeId+'/edit'))location.reload()
 })
 setInterval(async()=>{
  if(working||editor||document.hidden||$('dialog[open]')||$('#query:focus')||!['Home','Queue','Recordings','Devices'].includes(page))return
  const before=JSON.stringify([runs,ws.runners,ws.recordingQueue])
  try{
   const [,changed,latest]=await Promise.all([sync(),['Home','Devices'].includes(page)&&devices?.refresh(),
    ['Devices','Queue'].includes(page)&&!preview?api('workspace'):null])
   if(latest&&['Devices','Queue'].includes(page)&&!working)ws=latest
   if(!editor&&!working&&!$('dialog[open]')&&(changed||before!==JSON.stringify([runs,ws.runners,ws.recordingQueue])))render()
  }catch(e){showError(e)}
 },5000)
}
if(changes)changes.onmessage=()=>{editor?.dispose();editor=null;document.body.hidden=true;location.replace('/') }
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
window.addEventListener('beforeunload',e=>{if(editor?.dirty()){e.preventDefault();e.returnValue=true}})
boot().catch(e=>{$('#main').textContent=e.message})
