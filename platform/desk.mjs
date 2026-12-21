import { $,esc,btn,ic,options,when,verbs,takeRef,takeStamp,tag,tabs,mark,flatten,nameOf,notify,ask,videoKind,videoAccess,editLabel,videoDuration as duration } from './desk-ui.mjs'
import { blank,effects,readEditable } from './model.mjs'
import { scenarioEditor } from './scenario-editor.mjs'
import { scenarioVideos } from './scenario-videos.mjs'
import { reviewRecording } from './desk-review.mjs'
import { recordingDevices } from './desk-devices.mjs'
import { workspaceSetup } from './desk-setup.mjs'
import { openBrands,demoBrand } from './desk-tools.mjs'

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
const routes={Home:'home',Applications:'layers',Scenarios:'list',Recordings:'recordings',Queue:'clock',Devices:'screen',Settings:'settings'}
let devices
const envs=['Production','Staging','Local development']
const terminal=['completed','saved','failed','interrupted','declined','cancelled']
let ws,items=[],runs=[],sites=[],apps=[],page='Home',activeId,activeApp,detail='Overview',editor,epoch=0,working=false
let filter={},grid=false
const batch=new Set()
const find=id=>items.find(x=>x.id===id)
let skipped=false
const welcomeKey=()=>`itsademo:welcome:${ws.account.id}:${space}`
function firstVisit(){
 if(preview||ws.active.role!=='owner'||skipped||items.length!==1||!items[0].sample||
    items[0].version!==1||sites.length||runs.length)return false
 try{return !localStorage.getItem(welcomeKey())}catch{return true}
}
const starting=()=>!preview&&page==='Home'&&(filter.start||firstVisit())
const open=id=>api('projects/open',{},id)
const loadVersions=id=>api('catalog/versions',{},id)
const label=state=>state?terminal.includes(state)?state[0].toUpperCase()+state.slice(1):state==='queued'?'Queued':'Running':'Draft'
const heading=(title,sub)=>`<div class="title"><h2>${esc(title)}</h2><p>${esc(sub)}</p></div>`
const panel=(title,body,tool='')=>`<section class="panel"><div class="cap"><h3>${esc(title)}</h3>${tool}</div>${body}</section>`
const media=(job,action)=>'/v1/media/'+encodeURIComponent(space)+'/'+encodeURIComponent(job.project)+'/'+encodeURIComponent(job.id)+'/'+encodeURIComponent(action)
const host=o=>o==='forma'?'Forma sample':URL.parse(o)?.host||'No website'
const config=o=>sites.find(s=>s.origin===o)??{name:host(o),environment:o==='forma'||/^http:/.test(o)?'Local development':o?'Production':'Unassigned',origin:o}
const showError=e=>notify(e.message||'Unable to load workspace.')
async function refreshSetup(){
 ws=await api('workspace')
 await sync()
 if(editor){frame();await refreshRuns()}
 else render()
}
const changes=preview?null:new BroadcastChannel('itsademo-platform')
const setup=preview?null:workspaceSetup({api,present,track,workspace:()=>ws,changes,refresh:refreshSetup,go:async(next,id)=>{
 await sync()
 if(next==='Queue'&&editor&&activeId===id)return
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
 if(loadingBrands){notify('Wait for the current action to finish.');return false}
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
 return page==='Editor'?'Scenarios':page
}
function sidebar(){
 const online=devices?.online||0
 $('#side').innerHTML=`<div class="brand"><button data-act="nav:Home"><img src="/logo.png" alt="ItsaDemo!"></button>${btn('collapse','','panel','plain','Toggle navigation')}</div>
 <nav aria-label="Workspace">${Object.entries(routes).map(([p,k])=>btn('nav:'+p,p==='Queue'?'Production queue':p,k,p===section()?'on':'',p==='Queue'?'Production queue':p)).join('')}</nav>
 <div class="foot"><label>Workspace<select id="space">${options(ws.spaces.map(s=>[s.id,s.name]),space)}</select></label>
 ${btn('nav:Devices',online?online+' browser'+(online===1?'':'s')+' online':'Recording devices','',online?'online':'offline')}
 <div class="account"><b>${esc(ws.account.name.slice(0,2).toUpperCase())}</b><div><strong>${esc(ws.account.name)}</strong><small>${esc(ws.account.email)}</small></div></div></div>`
 $('#side nav .on')?.setAttribute('aria-current','page')
}
function frame(){
 devices?.status(page)
 const title=page==='Editor'?'Scenarios':page==='Queue'?'Production queue':page==='Devices'?'Recording devices':page
 const tools={Home:btn('new','New demo','plus','primary'),Scenarios:btn('new','New scenario','plus','primary'),Applications:btn('add','Add application','plus','primary'),Recordings:btn('new','New demo','plus','primary'),Queue:btn('refresh','Refresh','repeat')}
 if(starting())tools.Home=btn('skip',filter.start?'Back':'Skip for now','close')
 sidebar()
 $('#bar').innerHTML=`${menu()}<div class="pageHeading"><h1></h1>${ws.spaces.length>1?'<select aria-label="Switch workspace" id="quick-space">'+options(ws.spaces.map(s=>[s.id,s.name]),space)+'</select>':`<small title="${esc(ws.active.name)}">${esc(ws.active.name)}</small>`}</div>
 <div class="crumb">${btn('nav:Home','','home','plain','Home')}${ic('right')}${section()==='Scenarios'&&page!=='Scenarios'?btn('nav:Scenarios','Scenarios','','plain')+ic('right')+esc(find(activeId)?.name):esc(ws.active.name)}</div>
 ${preview?'<small class="demoNote">Offline preview</small>':page==='Scenarios'?btn('import','Import','upload','','Import scenario'):''}${tools[page]||''}`
 $('#bar .pageHeading h1').textContent=title
 document.title=(currentView()?.querySelector('h2').textContent||title)+' · ItsaDemo!'
 document.body.classList.toggle('editing',page==='Editor')
 showTake()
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
function videoActions(j){
 const play=btn('play:'+j.id,'Play','play')
 if(preview)return play
 const edit=ws.active.role==='owner'&&editLabel(j)
 return play+`<a class="button" href="${media(j,'download')}" download aria-label="Download MP4">${ic('download')} MP4</a>`+
  (edit?btn('cut:'+j.id,edit,'film'):'')
}
// A private browser can end before the first scene. There is no footage
// to troubleshoot and the generic selector advice sends users the wrong way.
const privateStartEnded=j=>j?.interactive&&!Number.isInteger(j.scene)&&
 !j.blocked&&!j.mediaFull&&['failed','interrupted','cancelled'].includes(j.state)
function runInfo(j){
 if(privateStartEnded(j))return j.state==='cancelled'?'Private preview cancelled. No video saved.':
  'No video saved. If sign-in timed out, open a new private browser and sign in within three minutes.'
 if(j.mediaFull)return 'Storage is full. Free up space before recording again.'
 if(j.blocked)return 'A site connection was blocked. Check the allowed sites before trying again.'
 if(j.state==='saved')return 'Saved on the paired computer. Upload the video to edit or share it here.'
 if(j.target==='device'&&j.state==='failed'&&!Number.isInteger(j.scene))
  return 'Check the paired computer’s terminal, browser and access to the site before retrying.'
 if(j.assembled&&j.state==='interrupted')return 'Export interrupted. Open the saved edit to try again.'
 if(['interrupted','failed'].includes(j.state))return (Number.isInteger(j.scene)?'Last reported scene '+(j.scene+1)+'. ':'')+'Check the application for changes before trying again.'
 if(j.state==='completed')return videoAccess(j)+' · '+duration(j.seconds)
 return terminal.includes(j.state)?'':queueNote(j)
}
function runActions(j){
 if(j.state==='completed')return videoActions(j)
 if(preview)return ''
 if(j.mediaFull&&ws.active.role==='owner')return btn('storage','Manage storage','settings')
 if(j.state==='saved')return btn('screen:'+j.project,'Upload video','upload')
 if(j.blockedSites)return btn('hints:'+j.id,'Review blocked sites ('+j.blockedSites+')','settings')
 if(j.assembled&&j.state==='interrupted'&&ws.active.role==='owner')return btn('cut:'+j.id,'Open saved edit','film')
 if(page==='Queue')return btn('runs:'+j.project,'Runs','clock')
 return !terminal.includes(j.state)?btn('nav:Queue','View queue','clock'):''
}
function runRow(j,showName=false){
 const note=runInfo(j),actions=runActions(j)
 return `<div class="activityRow">
  <div><strong>${showName?esc(find(j.project).name):privateStartEnded(j)?'Private preview':videoKind(j)}</strong>
   <small>${showName?(privateStartEnded(j)?'Private preview':videoKind(j))+' · ':''}${takeStamp(j)}${note?' · '+note:''}</small></div>
  ${tag(label(j.state))}${actions?'<div class="row">'+actions+'</div>':''}</div>`
}
function production(){
 const q=ws.recordingQueue,next=find(q?.nextProject)
 const capacity=q?`<small>${q.running} running · ${q.waiting} waiting · ${q.limit} cloud slots${next?' · Up next '+esc(next.name):''}</small>`:''
 const pinned=take?.job?.state==='completed'?take.id:null
 const past=runs.filter(j=>j.id!==pinned&&terminal.includes(j.state)&&find(j.project)).slice(0,12)
 const empty=pinned?'Other completed recordings and exports will appear here.':'Finished recordings and exports will appear here.'
 return (pinned&&!runs.some(j=>!terminal.includes(j.state))?'':panel('In progress','<div id="queue">'+queue()+'</div>',capacity))+
  panel('Recent activity',past.map(j=>runRow(j,true)).join('')||'<p class="empty">'+empty+'</p>',btn('nav:Recordings','View recordings','arrow'))
}
const thumb=j=>preview?`<img src="${j?.image||'/frame-1.png'}" alt="">`:j?`<video muted playsinline preload="metadata" src="${media(j,'movie')}#t=0.1"></video>`:'<img src="/frame-1.png" alt="Forma">'
const recent=()=>runs.filter(j=>j.state==='completed'&&find(j.project))
function recordings(limit){
 const all=recent()
 const videos=limit?all.slice(0,limit):all.filter(j=>(!filter.kind||filter.kind===videoKind(j))&&matches({...find(j.project),name:[find(j.project).name,j.title,takeRef(j)].join(' '),status:j.shared?'Public':'Private'}))
 const empty=all.length?'No matching recordings. Try a different filter.':'Your completed recordings will appear here.'
 return `<div class="films">${videos.map(j=>`<article><button class="poster" data-act="play:${j.id}" aria-label="Play ${esc(j.title||find(j.project).name)}">${thumb(j)}<time>▶ ${duration(j.seconds)}</time></button>
 <div><strong>${esc(j.title||find(j.project).name)}</strong><small>${takeStamp(j)}</small><small>${videoKind(j)} · ${videoAccess(j)}</small>
 <div class="row">${videoActions(j)}</div></div></article>`).join('')||'<p class="empty">'+empty+'</p>'}</div>`
}
function search(){
 const label=page==='Recordings'?'Name or #':page==='Applications'?'Search apps':'Search scenarios'
 return `<label class="search">${ic('search')}<input type="search" placeholder="${label}…" aria-label="Search" id="query" value="${esc(filter.query)}"></label>`
}
function filt(k,name,arr){return `<select aria-label="${name}" data-filter="${k}">${options([['',name],...new Set(arr)],filter[k])}</select>`}
const statuses=()=>filt('status','All statuses',items.map(x=>x.status))
function startPanel(){
 const sample=items.find(x=>x.sample&&x.version===1)
 const choice=(action,icon,name,description)=>`<button class="startChoice" data-act="${action}">
  <span>${ic(icon)}</span><span><strong>${name}</strong><small>${description}</small></span>${ic('right')}</button>`
 return `<section class="startPanel" aria-labelledby="startTitle">
  <h2 id="startTitle">${filter.start?'New demo':'Welcome to ItsaDemo!'}</h2>
  <div class="startHead"><small class="startNote">${ic('lock')} Recordings start private. You choose what to share.</small>
    ${btn('seeExample','Try an example ↓','','plain')}</div>
  <div class="startGrid">
   <section class="panel">
    <div class="cap"><h3>Create your own demo</h3></div>
    ${choice('website','circle','Record my website','Enter a URL and choose where to record a short video.')}
    ${choice('capture','cursor','Capture my actions','Turn clicks and form interactions into reusable steps.')}
    ${choice('startUpload','upload','Upload a recording','Edit an MP4 or MOV from your phone or computer.')}
    ${choice('import','terminal','Import a scenario','Open an ItsaDemo JSON file from your CLI or assistant.')}
    <div class="startBlank">${btn('blank','Start with a blank scenario','plus','plain')}</div>
   </section>
   <section class="panel">
    <div class="cap"><h3 id="sample-title" tabindex="-1">Try an example</h3></div>
    <div class="resume example">
     <div class="poster">${thumb()}</div>
     <div><strong>Create a project in Forma</strong>
      <small>Explore a sample app with a ready-made walkthrough. No website or sign-in needed.</small>
      <div class="row">${btn(sample?'edit:'+sample.id:'example','Open example','play','primary')}
       ${sample?btn('run:'+sample.id,'Record example','circle'):''}</div>
     </div>
    </div>
   </section>
  </div>

 </section>`+(devices?.strip()||'')
}
// A new upload has a blank, one-step automation draft. Resume the video
// until the customer gives that draft a site or starts editing it.
function resumeVideo(x){
 if(preview||x.sample||x.origin||x.version!==1||x.steps!==1)return
 return x.history.find(j=>j.state==='completed'&&!j.assembled&&j.target==='managed')
}
const resumeAction=j=>(ws.active.role==='owner'?'cut:':'play:')+j.id
const resumeButton=j=>ws.active.role==='owner'?btn(resumeAction(j),'Edit video','film','primary'):btn(resumeAction(j),'Play','play','primary')
const recordable=x=>!resumeVideo(x)
function home(){
 if(starting())return startPanel()
 const x=items[0],film=x.history.find(j=>j.state==='completed')
 const cover=film||x.sample||preview?thumb(film):`<div class="cover">${mark(x.app)}${esc(x.app)}</div>`
 const example=x.sample&&x.version===1&&!x.history.length
 const source=resumeVideo(x)
 return (devices?.strip()||'')+`<div class="homeGrid">${panel(example?'Try an example':'Continue where you left off',`<div class="resume"><div class="poster">${cover}</div>
 <div><h3>${esc(x.name)}</h3>${source?`
 <div class="row">${ic('film')} ${videoKind(film)} · ${videoAccess(film)}</div>
 <div class="row muted">${ic('clock')} ${duration(film.seconds)}</div>
 ${ws.active.role==='owner'?resumeButton(source):''}${btn('play:'+film.id,'Play','play','')}`:`
 <div class="row">${mark(x.app)}${esc(x.app)}</div>${tag(x.status)}
 <div class="row muted">${ic('list')} ${x.steps} ${x.steps===1?'step':'steps'} ${ic('clock')} v${x.version}</div>
 ${btn('edit:'+x.id,example?'Open example':'Continue editing','annotate','primary')}${btn('run:'+x.id,preview?'Run rehearsal':'Record video',preview?'play':'circle')}`}</div></div>`)}
 ${panel('Production queue','<div id="queue">'+queue()+'</div>',btn('nav:Queue','View queue','arrow'))}</div>
 ${panel('Your scenarios','<div id="results"></div>','<div class="row">'+search()+statuses()+'</div>')}
 ${panel('Recent recordings','<div class="homeFilms">'+recordings(3)+'</div>',btn('nav:Recordings','View all recordings','arrow'))}`
}
function library(){
 const scenarios=page==='Scenarios'
 return heading(page,scenarios?'Manage and run reusable walkthroughs across your applications.':'Manage the applications and environments used in your demos.')+
 `<div class="library"><section><div class="filters">${search()}${scenarios?filt('app','All applications',apps.map(a=>a.name))+statuses():''}
 ${filt('env','All environments',envs)}<div class="switch">${btn('grid','Grid','grid',grid?'on':'')}${btn('list','List','list',grid?'':'on')}</div></div>
 ${scenarios?'<div class="row" id="batch"></div>':''}<div id="results"></div></section><aside id="detail" class="panel" aria-labelledby="detail-name"></aside></div>`
}
const matches=x=>(x.name+' '+(x.app||'')).toLowerCase().includes((filter.query||'').trim().toLowerCase()) && (!filter.app||x.app===filter.app)&&(!filter.status||filter.status===x.status)&&(!filter.env||x.env===filter.env||x.sites?.some(s=>s.environment===filter.env))
function results(){
 const el=$('#results')
 if(!el)return
 if(page==='Recordings'){el.innerHTML=recordings();return}
 const scenarios=page==='Scenarios',applications=page==='Applications'
 const rows=(applications?apps:items).filter(matches)
 const selectable=scenarios?rows.filter(recordable):[]
 if(scenarios){
  for(const id of batch)if(!selectable.some(x=>x.id===id))batch.delete(id)
  $('#batch').innerHTML=btn('batch',(preview?'Rehearse':'Record')+' selected ('+batch.size+')',preview?'play':'circle','accent')+(batch.size?btn('uncheck','Clear selection','close','plain'):'')
  $('#batch button').disabled=!batch.size
 }
 if(applications&&!rows.some(a=>a.name===activeApp))activeApp=rows[0]?.name
 if(scenarios&&!rows.some(x=>x.id===activeId))activeId=rows[0]?.id
 const titles=applications?['Application','Environments','Scenarios','Recordings','Last activity']:scenarios?
 ['<input type="checkbox" id="all" aria-label="Select visible scenarios" '+(!selectable.length?'disabled':batch.size===selectable.length?'checked':'')+'>','Scenario','Application','Environment','Steps','Last run','Status']:['Name','Application','Last run','Status','Action']
 const entries=rows.slice(0,scenarios||applications?undefined:4).map(x=>{
  const selected=applications?x.name===activeApp:x.id===activeId
  const source=!applications&&resumeVideo(x)
  const action=applications?'app:'+apps.indexOf(x):scenarios?'select:'+x.id:source?resumeAction(source):'edit:'+x.id
  const name=`<button class="plain name" data-act="${action}" ${(applications||scenarios)&&!source?'aria-controls="detail" aria-pressed="'+selected+'"':''}>${source?ic('film'):applications||scenarios?mark(x.name):ic('list')}<span><strong>${esc(x.name)}</strong><small>${source?'Video only':esc(applications?host(x.sites[0].origin):x.desc||host(x.origin))}</small></span></button>`
  const check=!scenarios||source?'':`<input type="checkbox" data-pick="${x.id}" aria-label="Select ${esc(x.name)}" ${batch.has(x.id)?'checked':''}>`
  if(grid&&page!=='Home')return `<div class="tile ${selected?'chosen':''}">${check}${name}${applications?x.rows.length+' scenarios':tag(x.status)+' '+tag(x.env)}</div>`
  const lastActivity=Math.max(0,...(applications?x.rows:[x]).map(s=>s.history[0]?.time||0))
  const activity=lastActivity?when(lastActivity):'No runs yet'
  const cells=applications?[name,x.sites.length,x.rows.length,x.videos,activity]:
   scenarios?[check,name,esc(x.app),tag(x.env),source?'—':x.steps+'<span class="mobileStat"> '+(x.steps===1?'step':'steps')+'</span>',activity,tag(x.status)]:
   [name,source?'—':'<div class="row">'+mark(x.app)+esc(x.app)+'</div>',when(x.history[0]?.time),tag(x.status),btn(action,'Open')]
  return `<tr data-row="${action}" class="${page!=='Home'&&selected?'chosen':''}">${cells.map((v,i)=>'<td>'+(applications&&i>0&&i<4?'<span class="mobileStat">'+titles[i]+' </span>':'')+v+'</td>').join('')}</tr>`
 })
 el.innerHTML=grid&&page!=='Home'&&entries.length?'<div class="tiles">'+entries.join('')+'</div>':table(titles,entries)
 if($('#detail')){
  $('#detail').hidden=!rows.length
  inspect()
 }
}
function selectedResult(){
 return $('#results .chosen .name')
}
function focusDetails(){
 const heading=$('#detail-name')
 if(!heading)return
 if(matchMedia('(max-width:1190px)').matches){
  heading.focus({preventScroll:true})
  $('#detail').scrollIntoView({block:'start'})
 }else selectedResult()?.focus({preventScroll:true})
}
function records(x,details=[]){
 const byId=new Map(details.map(job=>[job.id,job]))
 return x.history.map(j=>runRow({...j,blockedSites:byId.get(j.id)?.blockedSites})).join('')||'<p class="empty">Record this scenario to see its runs here.</p>'
}
// Refresh only the history rows. Never remount the editor or replace its draft.
async function refreshRuns(){
 const target=$('#run-history'),id=activeId
 if(!target||preview||document.hidden||$('dialog[open]')||target.dataset.loading)return
 target.dataset.loading='true'
 try{
  const [catalog,details]=await Promise.all([api('catalog/list'),api('workspace',{},id)])
  if(!target.isConnected||activeId!==id)return
  runs=catalog.runs
  const item=find(id)
  item.history=runs.filter(j=>j.project===id)
  const html=records(item,details.jobs)
  if(target.renderedRows!==html){
   target.innerHTML=html
   target.renderedRows=html
  }
 }catch(e){if(target.isConnected)showError(e)}
 finally{delete target.dataset.loading}
}
// Detail reads can finish after the user opens the editor or switches tabs.
// Keep the action lock for writes and navigation, never for this background read.
function inspect(){
 const seq=++epoch
 loadDetail(seq).catch(e=>{if(seq===epoch)showError(e)})
}
// Summarize changes without exposing either draft’s typed text or target URLs.
function compareDrafts(before,after){
 const changes=[]
 if(before.name!==after.name)changes.push('Scenario name changed')
 if(before.url!==after.url)changes.push('Starting page changed')
 if(before.brand?.id!==after.brand?.id)changes.push('Brand changed')
 for(const key of effects)if(!!before[key]!==!!after[key])changes.push(key+' turned '+(after[key]?'on':'off'))
 const count=(label,a,b)=>{if(a!==b)changes.push(label+' '+a+' → '+b)}
 count('Scenes',before.scenes.length,after.scenes.length)
 if(before.scenes.some((s,i)=>after.scenes[i]&&s.name!==after.scenes[i].name))changes.push('Scene names changed')
 if(before.scenes.some((s,i)=>after.scenes[i]&&s.line!==after.scenes[i].line))changes.push('Narration changed')
 const a=flatten(before),b=flatten(after)
 count('Steps',a.length,b.length)

 a.forEach(({item,i},index)=>{
  const next=b[index]
  if(!next)return
  const reasons=[]
  if(item.action!==next.item.action)reasons.push('action')
  if(i!==next.i)reasons.push('scene')
  if(item.by!==next.item.by||item.value!==next.item.value)reasons.push('target')
  if(item.input!==next.item.input)reasons.push('input')
  if(item.duration!==next.item.duration)reasons.push('timing')
  if(reasons.length)changes.push('Step '+(index+1)+' · '+reasons.join(', ')+' changed')
 })

 return changes.join('\n')||'No changes to the scenario steps or presentation.'
}
async function loadDetail(seq){
 const side=$('#detail')
 const app=page==='Applications',x=app?apps.find(a=>a.name===activeApp):find(activeId)
 if(!x){side.innerHTML='<p>Select a result to see details.</p>';return}
 const source=!app&&resumeVideo(x)
 const info=app?host(x.sites[0].origin):source?'Video only':x.app
 const actions=source?resumeButton(source)+btn('edit:'+x.id,'Build scenario','list'):
  btn('edit:'+x.id,'Edit scenario','annotate','primary')+btn('run:'+x.id,preview?'Run rehearsal':'Record video',preview?'play':'circle')
 side.innerHTML=`${btn('backToResults','Back to '+page.toLowerCase(),'back','plain backToResults')}
 <div class="row identity">${mark(x.name)}<div><h3 id="detail-name" tabindex="-1">${esc(x.name)}</h3><small>${esc(info)}</small></div>${app?(x.videos?btn('appVideos','Recordings','recordings'):''):preview?'':btn('videos:'+x.id,'Videos','recordings')}</div>
 ${tabs('tab',app?['Overview','Environments','Settings']:['Overview','Runs','Versions'],detail)}
 <div id="info"></div><footer>${app?btn('create','Create scenario','play','primary'):actions}</footer>`
 const infoEl=$('#info')
 if(app){
  const names=`<h3>Environments</h3>${x.sites.map((s,j)=>`<div class="history">${tag(s.environment)}<span>${esc(host(s.origin))}</span>${s.origin&&s.origin!=='forma'?btn('site:'+j,'','annotate','','Edit environment'):''}</div>`).join('')}`
  infoEl.innerHTML=detail==='Settings'?'<p>Manage recording devices across this workspace. Each scenario has its own cloud connections.</p>'+'<div class="row">'+btn('nav:Devices','Recording devices','screen')+(preview||ws.active.role!=='owner'?'':btn('pair','Pair a computer','plus'))+'</div>'+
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
  infoEl.innerHTML='<p role="status">Loading versions…</p>'
  const versions=await loadVersions(x.id)
  if(seq!==epoch)return
  infoEl.innerHTML=`<h3>Current version · ${x.version}</h3>${versions.length?'<p>Open a draft to review it. Only saving replaces the current version.</p>':'<p>No earlier checkpoints. Save a change in the scenario editor to keep the previous version.</p>'}
   ${versions.map(v=>`<div class="versionEntry"><div class="history"><strong>v${v.version}</strong><small>${when(v.date)}</small>${btn('restore:'+v.version,'Open as draft')}</div>
   <details><summary>Compare with current</summary><p role="status"></p></details></div>`).join('')}`
  infoEl.querySelectorAll('details').forEach((entry,i)=>{
   entry.ontoggle=async()=>{
    if(!entry.open||entry.dataset.loaded)return
    const summary=entry.querySelector('p')
    summary.textContent='Comparing…'
    entry.dataset.loaded='true'
    try{
     const [earlier,current]=await Promise.all([api('catalog/version',{version:versions[i].version},x.id),open(x.id)])
     if(!entry.isConnected)return
     summary.textContent=current.version===x.version?compareDrafts(earlier.draft,current.draft):'A newer version was saved. Reopen Versions to refresh.'
    }catch{
     delete entry.dataset.loaded
     summary.textContent='Couldn’t load this version. Close and reopen the comparison to try again.'
    }
   }
  })
  return
 }
 if(source){
  infoEl.innerHTML=`<h3>Uploaded recording</h3><p>This video has no recorded steps. You can edit the video directly or build a scenario to record a website.</p>
   <div class="row">${ic('clock')} ${duration(source.seconds)} · ${videoAccess(source)} ${ws.active.role==='owner'?btn('play:'+source.id,'Play original','play'):''}</div>`
  return
 }
 const latestTake=recent().find(j=>j.project===x.id)
 infoEl.innerHTML=`${latestTake?'<div class="row">'+btn('play:'+latestTake.id,'Play latest video','play')+'</div>':''}<dl>${Object.entries({Application:esc(x.app),Environment:tag(x.env),Steps:x.steps,'Last run':when(x.history[0]?.time),Status:tag(x.status)}).map(([k,v])=>`<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl><h3>Scenario steps</h3><ol></ol>`
 const {draft}=await open(x.id)
 if(seq===epoch)infoEl.querySelector('ol').innerHTML=flatten(draft).map(({item},n)=>`<li><b>${n+1}</b><span>${esc(nameOf(item))}</span></li>`).join('')
}
function render(){
 frame()
 $('#main').innerHTML=page==='Home'?home():['Applications','Scenarios'].includes(page)?library():
 page==='Recordings'?`<div class="filters">${search()}${filt('app','All applications',apps.map(x=>x.name))}${filt('kind','All video types',['Recording','Edited video'])}${filt('status','All visibility',['Private','Public'])}</div>`+
  panel('Recordings','<div id="results"></div>',preview?'':'<div class="row">'+btn('screen','Upload screen recording','upload')+(ws.active.role==='owner'?btn('storage','Storage and trash','settings')+btn('assemble','Combine videos','film'):'')+'</div>'):
 page==='Queue'?production():
 page==='Devices'?(preview?'':`<div class="row deviceJump">${btn('computers','Paired computers','server')}</div>`)+(find(filter.requested)?panel(esc(find(filter.requested).name),'<p class="deviceNote">Approve the request on the selected browser. After upload, the video appears with this scenario.</p>',btn('videos:'+filter.requested,'Scenario videos','recordings')):'')+(devices?.view()||'')+(setup?'<div id="computers" tabindex="-1">'+setup.runners()+'</div>':'')+panel('Other recording options',
  (preview?'':`<div class="deviceRow row">${ic('recordings')}<div><strong>This phone, tablet or computer</strong><small>Use your screen recorder, then choose a video to save privately.</small></div>${btn('screen','Upload screen recording','upload')}</div>`)+
  ws.runners.filter(r=>preview||r.target==='managed').map(r=>`<div class="deviceRow row">${ic('server')}<div><strong>${r.target==='managed'?'Cloud browser':esc(r.name||r.id)}</strong></div>${tag(r.online?'Online':'Offline')}</div>`).join('')):
 setup?.settings()||panel('Workspace settings','<p class="empty">Settings are unavailable in this offline preview.</p>')
 results()
}
let loadingBrands=false
async function brands(options={}){
 if(loadingBrands||ws.active.role!=='owner')return
 loadingBrands=true
 try{await openBrands({api,present,...options})}finally{loadingBrands=false}
}
async function go(next,id,restore,extra={}){
 if(editor?.saving())return notify('Finishing your save. Try again in a moment.')
 if(editor?.dirty()&&!confirm('Leave without saving changes to this scenario?'))return
 if(!await leaveTools())return
 const token=++epoch
 let data
 if(next==='Editor'){
  data=await open(id)
  if(extra.request&&extra.request.version!==data.version)throw Error('The scenario changed. Request a new recording.')
 }
 if(next==='Queue'&&!preview)ws=await api('workspace')
 if(token!==epoch)return
 editor?.dispose()
 if(next!==page)$('#notice').textContent=''
 editor=null
 filter=extra;batch.clear();detail='Overview'
 page=next
 if(!preview&&!reviewRoute()){
  const route=data?'#'+space+'/'+id+'/edit':next==='Devices'?'#devices/'+space:
   next==='Queue'?'#'+space+'/'+(id||current)+'/queue':location.pathname
  history.replaceState(null,'',route)
 }
 if(id)activeId=id
 setDrawer(false)
 if(next==='Editor'){
  frame()
  const x=find(id)
  editor=scenarioEditor({data,restore,item:x,space,preview,track,request:extra.request,sites:apps.flatMap(x=>x.sites),records:()=>records(find(id)||x),refreshRuns,
   videos:preview?null:context=>scenarioVideos({...context,media,resume:extra.video,edit:ws.active.role==='owner'?editVideo:null,review:reviewTake,
    remember:video=>{
     // Chrome reports even a redundant replaceState as navigation to the
     // recorder. Never disturb an active capture while repainting the editor.
     if(location.hash!=='#'+space+'/'+id+'/edit'||history.state?.video?.id===video?.id)return
     history.replaceState(video?{video}:null,'')
    }}),
   api:(path,body)=>api(path,body,id),
   brands:ws.active.role==='owner'?brands:null,initialMode:extra.mode,
   setup:method=>preview?notify('Sign in to use recording options.'):setup.recording(id,method),recordVideo:()=>execute([id]),history:()=>go('Scenarios',id).then(()=>{if(!editor){detail='Versions';results();focusDetails()}}),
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
function websiteURL(value){
 const raw=value.trim()
 const url=URL.parse(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)?raw:'https://'+raw)
 if(!raw||/^[/?#]|^https?:(?!\/\/)/i.test(raw)||!url||url.href.length>2048||url.username||url.password||
   !(url.protocol==='https:'||url.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(url.hostname)))
  throw Error('Enter an HTTPS website or a local development URL without credentials.')
 return url
}
async function addSite(previous){
 let startPage
 const fixed=(title,key,value)=>`<div class="fixedSite"><small>${title}</small><strong>${esc(value)}</strong><input type="hidden" name="${key}" value="${esc(value)}"></div>`
 const v=await ask(previous?.origin?'Edit environment':previous?'Add environment':'Add application',`
 ${previous&&!previous.origin?fixed('Application','name',previous.name):`<label>Application name<input name="name" required maxlength="60" value="${esc(previous?.name)}"></label>`}
 ${previous?.origin?fixed('Website','url',previous.origin):`<label>Website address<input name="url" inputmode="url" autocapitalize="none" spellcheck="false" required maxlength="2048" placeholder="https://app.example.com/products" aria-describedby="siteHint"></label>
 <small id="siteHint">Paste a page address without private links. Only the site address is saved here.</small>`}
 <label>Environment<select name="environment">${options(envs,previous?.environment)}</select></label>`,'Save',v=>{
  if(!v.name.trim())throw Error('Enter an application name.')
  const url=websiteURL(v.url)
  if(/[?#]/.test(url.href))throw Error('Remove the query or fragment from the address before saving.')
  if(!previous?.origin&&sites.some(s=>s.origin===url.origin))throw Error('This address already has an environment.')
  v.url=url.origin
  if(url.pathname!=='/')startPage=url.href
 },form=>{
  const hint=form.querySelector('#siteHint')
  if(!hint)return
  const initial=hint.textContent
  form.elements.url.oninput=()=>{
   hint.textContent=initial
   try{
    const url=websiteURL(form.elements.url.value)
    hint.textContent='Saves '+url.origin+'.'+(url.pathname==='/'?'':' Create a scenario next to start on this page.')
   }catch{} // Keep the hint while typing an incomplete address.
  }
 })
 if(!v)return
 await api('catalog/site',v)
 activeApp=v.name.trim()
 await sync();await go('Applications',null,null,{startPage})
 focusDetails()
}
function createDemo(data,brandId){
 if(!brandId)return api('projects/create',data)
 // Choosing a workspace brand replaces any artwork packaged in the file.
 const {kit,...project}=data
 return api('projects/create',{...project,brandId})
}
async function startWebsite(capture){
 const v=await ask(capture?'Capture my actions':'Record my website',`
  <label>Website address<input name="url" required maxlength="2048" inputmode="url" autocapitalize="none" spellcheck="false" placeholder="example.com/products"></label>
  <small>Paste a page address or type a site name like example.com. Leave out passwords, tokens and private links.</small>
  <label>Demo name (optional)<input name="title" maxlength="60" placeholder="Use the website name"></label>
  ${capture?'':'<label>Time on page (1–60 seconds)<input name="duration" type="number" min="1" max="60" required value="10"></label>'}
  <p>${capture?'Open the editor and choose Capture actions. In the website tab, open the ItsaDemo extension and choose Capture actions. Review the steps here before adding them. No video will be recorded.':'We’ll save this page as a scenario and check how you can record it. You’ll confirm before recording starts.'}</p>`,
  capture?'Open editor':'Continue',data=>{
   const url=websiteURL(data.url)
   data.url=url.href
   data.title=data.title.trim()||url.hostname.slice(0,60)
  },form=>{
   const {url,title}=form.elements
   demoBrand(form,title.closest('label'),api)
   url.oninput=()=>{
    try{title.placeholder=websiteURL(url.value).hostname.slice(0,60)}
    catch{title.placeholder='Use the website name'}
   }
  })
 if(!v)return
 const draft={...blank(),name:v.title,url:v.url}
 if(!capture)draft.scenes[0].steps[0].duration=Number(v.duration)*1000
 const {project}=await createDemo({draft},v.brandId)
 await sync()
 await go('Editor',project)
 if(page!=='Editor'||activeId!==project)return
 if(!capture)return execute([project])
 const target=$('.methodList [data-ed="capture"]')
 target?.focus()
 target?.scrollIntoView({block:'center'})
}
async function create(app,empty=false){
 const choices=empty?[]:app?app.sites:apps.flatMap(x=>x.sites)
 const preferred=URL.parse(filter.startPage)?.origin
 const v=await ask('New scenario',`<label>Scenario name<input required name="title" maxlength="60"></label>
 <label>Application<select name="origin">${options([...choices.filter(s=>s.origin).map(s=>[s.origin,s.name+' · '+host(s.origin)]),['','Custom URL or blank']],preferred)}</select></label>
 <div data-page><label>Starting page<input name="url" inputmode="url" autocapitalize="none" spellcheck="false" maxlength="2048" placeholder="https://example.com/products" aria-describedby="pageHint"></label>
 <small id="pageHint"></small></div>`,'Create',v=>{
  if(!v.title.trim())throw Error('Enter a name.')
  if(v.origin==='forma')return
  if(!v.url.trim()){
   if(v.origin)throw Error('Enter a starting page.')
   return
  }
  const url=websiteURL(v.url)
  if(v.origin&&url.origin!==v.origin)throw Error('Choose a page on '+host(v.origin)+' or choose another application.')
  v.url=url.href
 },form=>{
  const {origin,url}=form.elements
  if(!preview&&ws.active.role==='owner')demoBrand(form,form.querySelector('[data-page]'),api)
  origin.onchange=()=>{
   const sample=origin.value==='forma'
   form.querySelector('[data-page]').hidden=sample
   url.disabled=sample
   url.required=!!origin.value&&!sample
   url.value=sample?'':origin.value===preferred?filter.startPage:origin.value
   form.querySelector('#pageHint').textContent=origin.value?'Choose a page on this site without private links.':'Leave empty to create a blank scenario.'
  }
  origin.onchange()
 })
 if(!v)return
 const name=v.title.trim()
 const {project}=await createDemo(v.origin==='forma'?{name,example:'Brand refresh'}:{draft:{...blank(),name,url:v.url.trim()}},v.brandId)
 await sync()
 await go('Editor',project)
}
async function readImport(file){
 if(/\.zip$/i.test(file.name))throw Error('This ZIP is for the CLI. Choose Save project file in the editor, then select the .itsademo.json file here.')
 if(!file.size||file.size>11000000)throw Error('Choose a non-empty scenario under 11 MB including artwork.')
 let input
 try{input=JSON.parse(await file.text())}catch{throw Error('Choose a valid scenario JSON file.')}
 const branded=input?.format==='itsademo.project.v2'
 if(branded&&!input.brand)throw Error('This file is missing its brand kit.')
 const draft=readEditable(branded?input.project:input)
 const url=URL.parse(draft.url)
 if(url?.username||url?.password)throw Error('Remove credentials from the starting URL before importing.')
 return {draft,...(branded?{kit:input.brand}:{})}
}
async function importScenario(){
 let projectData,error
 const value=await ask('Import scenario',`<label>Scenario file<input type="file" name="file" accept=".json" required></label>
  <small>Choose a .itsademo.json file with test data. Remove passwords, private links and tokens first.</small>
  <div class="importPreview" role="status"></div>
  <p>Save a new scenario in <strong>${esc(ws.active.name)}</strong>. Videos and timeline edits stay on the original device. No steps will run.</p>`,'Import and open',()=>{
   if(!projectData)throw Error(error||'Wait for the file check to finish.')
  },form=>{
   const preview=form.querySelector('.importPreview'),save=form.querySelector('.primary')
   const input=form.elements.file
   if(ws.active.role==='owner')demoBrand(form,preview,api,{importing:true})
   input.onchange=async()=>{
    projectData=error=null
    const file=input.files[0]
    save.disabled=!!file
    preview.textContent=file?'Checking file…':''
    if(!file)return
    try{
     const result=await readImport(file)
     if(input.files[0]!==file)return
     const {draft}=result,steps=flatten(draft),count=draft.scenes.length
     const actions=[...new Set(steps.map(({item})=>verbs[item.action]))]
     // Do not echo arbitrary file content, typed values or private URL paths.
     preview.textContent=[host(draft.url),count+' scene'+(count===1?'':'s')+' · '+steps.length+' step'+(steps.length===1?'':'s'),actions.join(', ')].join('\n')
     projectData=result
    }catch(e){
     if(input.files[0]!==file)return
     preview.textContent=''
     error=e.message
     form.querySelector('.error').textContent=error
    }finally{
     if(input.files[0]===file)save.disabled=false
    }
   }
  })
 if(!value)return
 const {project}=await createDemo(projectData,value.brandId)
 await sync()
 await go('Editor',project)
}
async function screenRecording(item,newDemo=false,recorded){
 const {uploadScreen}=await import('./desk-screen.mjs')
 const createProject=newDemo?(name,brandId)=>createDemo({draft:{...blank(),name}},brandId):null
 const job=await uploadScreen({space,items,item,createProject,recorded,api})
 if(job){
  await sync()
  track(job.project,job.id,'file')
  if(!editor||activeId!==job.project)await go('Queue')
 }
}
async function execute(ids){
 if(!ids.length)return
 if(devices&&ids.length===1&&!find(ids[0]).sample){
  const item=find(ids[0]),target=await devices.choose(item)
  if(!target)return
  if(target.website){
   const result=await setup.recording(item.id,'website',target.website)
   if(result==='retry')return execute(ids)
   if(result==='file'||result instanceof File)return screenRecording(item,false,result==='file'?null:result)
   return
  }
  if(target==='local'){
   if(editor&&activeId===item.id)return editor.connect()
   return go('Editor',item.id,null,{connect:true})
  }
  if(target==='sent')return go('Devices',item.id,null,{requested:item.id})
  if(target==='file')return screenRecording(item)
  if(target==='options')return setup.recording(item.id)
  return setup.recording(item.id,target==='setup'?'cli':'cloud')
 }
 const plans=[],blocked=[]
 for(const id of ids){
  const w=await api('workspace',{},id)
  if(w.selected.version!==find(id).version)throw Error('A scenario changed. Refresh before running.')
  if(w.requiresTab||!w.revision||(!preview&&((w.selected.custom&&!w.live&&!w.siteCopy)||!w.runners.some(r=>r.target==='managed'&&r.online)))){
   blocked.push({id,w})
   continue
  }
  plans.push({id,w,body:{request:crypto.randomUUID(),revision:w.revision,target:'managed',visibility:'private',...(w.live?{live:w.live.id}:w.siteCopy?{snapshot:w.siteCopy.sha256}:{})}})
 }
 if(blocked.length){
  const onlyPrivate=blocked.every(({w})=>w.requiresTab)
  const pick=await ask(onlyPrivate?'Sign in privately':'Recording setup needed',`
   <p class="runSummary"><strong>No jobs have started.</strong> ${blocked.length} of ${ids.length} ${onlyPrivate?'require private sign-in.':'need attention.'}</p>
   ${onlyPrivate?'<p>Open one scenario at a time and choose <strong>Record video → This browser</strong>. The extension pauses for sign-in. Resume only after private details are hidden.</p>':''}
   ${onlyPrivate?'':`<ul class="setupIssues">${blocked.map(({w})=>`<li><strong>${esc(w.selected.name)}</strong> · ${esc(w.requiresTab?'Use the browser extension for private sign-in.':w.issue||'Cloud recording unavailable. Choose another device.')}</li>`).join('')}</ul>`}
   <label>Review scenario<select name="scenario">${options(blocked.map(({id,w})=>[id,w.selected.name]))}</select></label>`,onlyPrivate?'Open scenario':'Review setup')
  if(!pick)return
  const {id,w}=blocked.find(b=>b.id===pick.scenario)
  if(w.requiresTab||!w.revision)return go('Editor',id)
  return setup.recording(id)
 }
 const risk=plans.some(({w})=>w.selected.custom&&!w.siteCopy)
 const ok=await ask(preview?'Run rehearsal?':ids.length===1?'Record video?':'Record '+ids.length+' videos?',`<p>${preview?'Offline rehearsal only. No websites will be contacted.':'Record privately in the cloud, signed out. Each run uses one cloud start. For sign-in or device recording, use Recording options in the scenario editor.'}</p>
 ${plans.map(({w})=>`<p><strong>${esc(w.selected.name)}</strong><br>${w.plan?
  esc(w.plan.site)+' · '+(w.plan.inputs===1?'1 click or input':w.plan.inputs+' clicks or inputs'):
  'Forma sample · Changes stay in the demo.'}</p>`).join('')}
 ${risk?'<label class="check"><input required type="checkbox">I reviewed these actions and approve changes, including any publishing, submissions or account updates.</label>':''}`,preview?'Run rehearsal':'Confirm and record')
 if(!ok)return
 let n=0
 try{
  for(const plan of plans){
   const job=await api('jobs',plan.body,plan.id)
   if(plans.length===1&&!preview)track(plan.id,job.id,'cloud')
   n++
  }
 }catch(e){throw Error(n+' runs confirmed. Check the queue before retrying. '+e.message)}
 finally{
  await sync()
  if(preview||!editor||plans.length!==1||activeId!==plans[0].id)await go('Queue')
 }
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
// Follow a specific submission, never the newest entry in a shared library.
let take,pollTimer
const takeKey=()=>'recording:'+space
const sources={extension:'Browser extension',file:'Screen recording',computer:'Paired computer',cloud:'Cloud browser'}
function dismissTake(){
 clearTimeout(pollTimer)
 take=null
 sessionStorage.removeItem(takeKey())
 showTake()
}
function track(project,id,source,focus=false){
 if(!find(project)||typeof id!=='string'||!/^[a-f0-9-]{36}$/.test(id)||!Object.hasOwn(sources,source))return false
 clearTimeout(pollTimer)
 take={project,id,source,focus}
 sessionStorage.setItem(takeKey(),JSON.stringify({project,id,source}))
 showTake()
 void checkTake(take)
 return true
}
async function checkTake(entry){
 const {project,id}=entry
 try{
  const job=await api('jobs/'+id+'/status',{},project)
  if(take!==entry)return
  // Uploaded originals also use the assembly renderer until processing finishes.
  if(job.id!==id||job.state==='completed'&&job.assembled)return dismissTake()
  entry.job={...job,project,time:job.updated,shared:job.visibility==='public'}
  entry.offline=false
  showTake()
  if(job.state==='completed'){
   if(editor&&activeId===project)editor.recordingReady()
   if(page==='Queue'&&!currentView())sync().then(()=>{
    if(take===entry&&page==='Queue'&&!currentView())$('#main').innerHTML=production()
   }).catch(showError)
  }
  if(terminal.includes(job.state))return
 }catch(error){
  if(take!==entry)return
  if([403,404].includes(error.status))return dismissTake()
  entry.offline=true
  showTake()
 }
 pollTimer=setTimeout(()=>checkTake(entry),entry.offline||document.hidden?6000:1800)
}
function showTake(){
 if(preview)return
 const box=$('#take-status')
 const visible=take&&find(take.project)&&(['Queue','Home'].includes(page)||page==='Editor'&&activeId===take.project)
 if(!visible){
  box.hidden=true
  box.replaceChildren()
  delete box.dataset.job
  return
 }
 const {job:j,source,offline,project,id}=take
 const ready=j?.state==='completed',ended=terminal.includes(j?.state)
 const status=offline?'Reconnecting…':!j?'Checking recording…':ready?'Video ready':privateStartEnded(j)?'Private preview ended':j.state==='saved'?'Saved on computer':
  ended?'Recording '+j.state:({queued:['extension','file'].includes(source)?'Waiting to render':'Queued',preparing:'Preparing browser',recording:'Recording',uploading:'Uploading',rendering:'Rendering video',awaiting:'Waiting for approval'})[j.state]||'In progress'
 const details=offline?'Checking again shortly':!j?'':ended||j.state==='awaiting'?runInfo(j):
  j.interactive&&j.state==='preparing'?'Sign in privately':Number.isInteger(j.scene)&&j.state==='recording'?'Scene '+(j.scene+1):''
 const actions=ready?btn('takePlay','Play','play')+`<a class="button" href="${media(j,'download')}" download aria-label="Download MP4">${ic('download')} MP4</a>`+
   (ws.active.role==='owner'?btn('takeEdit','Edit video','film','primary'):''):
  j?.state==='saved'?btn('screen:'+project,'Upload video','upload'):page!=='Queue'?btn('nav:Queue','View queue','clock'):''
 const markup=`${ready?thumb(j):ic(ended?'recordings':'clock')}<div class="takeInfo" role="status"><strong>${esc(status)} · ${esc(find(project).name)}</strong>
  <small>${esc([sources[source],details].filter(Boolean).join(' · '))}</small></div>
  <div class="row">${actions}</div>${btn('takeDismiss','×','','plain','Dismiss recording status')}`
 if(box.dataset.job!==id||box.lastMarkup!==markup){
  box.innerHTML=markup
  box.lastMarkup=markup
 }
 box.dataset.job=id
 box.hidden=false
 if(take.focus){
  take.focus=false
  box.scrollIntoView({block:'nearest'})
 }
}
function reviewTake(job,onAccess){
 history.pushState({review:true},'','#'+space+'/'+job.project+'/review/'+job.id)
 return openReview(onAccess)
}
async function openReview(onAccess){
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
  changed:(_,shared)=>{
   onAccess?.(shared)
   job.shared=shared;updated=true
   if(take?.job?.id===job.id){take.job.shared=shared;showTake()}
  },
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
  case 'takeDismiss':
   dismissTake()
   if(page==='Queue'){await sync();if(page==='Queue')render()}
   return
  case 'takeEdit':if(take?.job?.state==='completed')return editVideo(take.job);return
  case 'takePlay':if(take?.job?.state==='completed')return reviewTake(take.job);return
  case 'collapse':
   if(!compact.matches)document.body.classList.toggle('collapsed')
   else if(document.body.classList.contains('drawer'))dismissDrawer()
   else setDrawer(true)
   return
  case 'nav':await sync();if(!preview&&['Devices','Settings'].includes(id))ws=await api('workspace');if(id==='Devices')await devices?.refresh();return go(id)
  case 'screen':return screenRecording(id?find(id):undefined)
  case 'device':{
   const request=await devices.action(id,action.split(':')[2])
   if(request)return go('Editor',request.project,null,{connect:true,request})
   render();return
  }
  case 'new':return !preview&&page!=='Scenarios'&&ws.active.role==='owner'?go('Home',null,null,{start:true,back:page}):create()
  case 'seeExample':$('#sample-title').focus();$('#sample-title').scrollIntoView({block:'start'});return
  case 'skip':
   if(!filter.start){
    skipped=true
    try{localStorage.setItem(welcomeKey(),'1')}catch{}
   }
   await go(filter.back||'Home')
   $('#bar [data-act=new]')?.focus()
   return
  case 'website':case 'capture':return startWebsite(a==='capture')
  case 'startUpload':return screenRecording(undefined,true)
  case 'blank':return create(null,true)
  case 'example':{
   const {project}=await api('projects/create',{name:'Create a project',example:'Brand refresh'})
   await sync()
   return go('Editor',project)
  }
  case 'import':return importScenario()
  case 'add':return addSite()
  case 'site':return addSite(app.sites[id])
  case 'addEnv':return addSite({name:app.name})
  case 'byApp':return go('Scenarios',null,null,{app:activeApp})
  case 'appVideos':return go('Recordings',null,null,{app:activeApp})
  case 'videos':return go('Editor',id,null,{mode:'Videos'})
  case 'create':return create(app)
  case 'app':activeApp=apps[id].name;detail='Overview';results();return focusDetails()
  case 'select':activeId=id;detail='Overview';results();return focusDetails()
  case 'backToResults':{
   const row=selectedResult()||$('#query')
   row.focus({preventScroll:true})
   row.scrollIntoView({block:'center'})
   return
  }
  case 'tab':detail=id;inspect();$('#detail .tabs .on')?.focus({preventScroll:true});return
  case 'edit':return go('Editor',id)
  case 'runs':await go('Scenarios',id);detail='Runs';inspect();return focusDetails()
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
  case 'mcp':return setup.connectionsMcp()
  case 'revoke':return setup.revoke(id)
  case 'brands':return brands()
  case 'computers':{
   const section=$('#computers')
   section.focus({preventScroll:true})
   section.scrollIntoView({block:'start'})
   return
  }
  case 'storage':return setup.storage()
  case 'assemble':{
   const videos=recent()
   if(!videos.length)return notify('Record a scenario to start assembling a video.')
   const v=await ask('Combine videos',`<p>Choose one scenario to combine its recordings.</p><details><summary>Combining different scenarios?</summary><p>Download the MP4s from Recordings. In the folder with those files, use the CLI and list the videos in playback order.</p><code>itsademo join first.mp4 second.mp4 -o combined.mp4</code><p>Replace the example filenames with yours.</p></details>
    <label>Scenario<select name="id">${options(items.filter(x=>videos.some(j=>j.project===x.id)).map(x=>{
     const count=videos.filter(j=>j.project===x.id).length
     return [x.id,x.name+' · '+count+(count===1?' recording':' recordings')]
    }),videos[0].project)}</select></label><small role="status" id="combine-hint"></small>`,'Open video editor',undefined,form=>{
     const select=form.querySelector('select')
     select.onchange=()=>{
      const matches=videos.filter(j=>j.project===select.value)
      form.querySelector('#combine-hint').textContent=matches.length+' available · '+duration(matches.reduce((t,j)=>t+j.seconds,0))+' total before trimming'
     }
     select.onchange()
    })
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
 if(t.id==='space'||t.id==='quick-space'){
  const target=t.value
  t.value=space
  if(working||editor?.dirty()&&!confirm('Discard changes and switch workspaces?'))return
  if(!await leaveTools())return
  sessionStorage.setItem('space',target);sessionStorage.removeItem('project');location.replace('/workspace');return
 }
 if(t.dataset.filter){filter[t.dataset.filter]=t.value;results()}
 if(t.dataset.pick||t.id==='all'){
  for(const id of t.dataset.pick?[t.dataset.pick]:items.filter(matches).filter(recordable).map(x=>x.id))t.checked?batch.add(id):batch.delete(id)
  results()
  const replacement=t.id==='all'?$('#all'):[...document.querySelectorAll('#results [data-pick]')].find(c=>c.dataset.pick===t.dataset.pick)
  replacement?.focus({preventScroll:true})
 }
})
async function boot(){
 const proposal=!preview&&location.hash.startsWith('#prepare/')?location.hash.slice(9):null
 if(proposal!==null)history.replaceState(null,'',location.pathname)
 // Better Auth sends an assistant's sign-in here with a signed query.
 const oauth=!preview&&/^#(oauth|oauth-consent)\?(.+)$/.exec(location.hash)
 if(oauth?.[1]==='oauth')return (await import('./desk-oauth.mjs')).resume(oauth[2])
 if(oauth){
  // Kept until the owner decides, so a reload does not lose the request.
  sessionStorage.setItem('assistantRequest',JSON.stringify({query:oauth[2]}))
  history.replaceState(null,'',location.pathname)
 }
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
 const returnToDevices=!preview&&sessionStorage.getItem('recorderReturn')===space
 if(!preview){
  sessionStorage.removeItem('recorderReturn')
  devices=recordingDevices({api,space,project:current,find,canRefresh:()=>!editor?.dirty()&&!editor?.saving()})
 }
 await Promise.all([sync(),devices?.refresh().catch(showError)])
 if(!preview){
  for(const name of ['take-status','recorder-notice']){
   new ResizeObserver(([e])=>$('#page').style.setProperty('--'+name+'-height',e.borderBoxSize[0].blockSize+'px')).observe($('#'+name))
  }
  const saved=sessionStorage.getItem(takeKey())
  if(saved){
   try{
    const {project,id,source}=JSON.parse(saved)
    if(!track(project,id,source))dismissTake()
   }catch{dismissTake()}
  }
 }
 activeId=items[0]?.id
 if(section&&space===section[1]&&current===section[2]){
  const video=section[3]==='edit'&&history.state?.video
  history.replaceState(null,'',location.pathname)
  await go({edit:'Editor',tools:'Editor',queue:'Queue',recordings:'Recordings',assemble:'Recordings'}[section[3]||section[4]||'edit'],current,null,video?{mode:'Videos',video}:section[3]==='tools'?{mode:'Style'}:{})
  if(section[4]==='assemble'&&ws.active.role==='owner')await editVideo({project:current,id:section[5]})
 }else{
  const destination=location.hash
  await go(route||destination==='#assemble'?'Recordings':inbox||returnToDevices?'Devices':destination==='#projects'?'Scenarios':'Home')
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
 const assistant=!preview&&JSON.parse(sessionStorage.getItem('assistantRequest'))
 // The request belongs to the person it first opened for, not to the next one in this tab.
 if(assistant&&(assistant.account??ws.account.id)!==ws.account.id)sessionStorage.removeItem('assistantRequest')
 else if(assistant){
  sessionStorage.setItem('assistantRequest',JSON.stringify({query:assistant.query,account:ws.account.id}))
  import('./desk-oauth.mjs').then(m=>m.connectAssistant(assistant.query,ws)).catch(showError)
 }
 if(!preview)window.addEventListener('popstate',()=>{
  $('#masks[open]')?.close()
  $('#project-review')?.close()
  const route=reviewRoute()
  if(route&&route[1]===space)openReview()
  else if(location.hash&&(!editor||location.hash!=='#'+space+'/'+activeId+'/edit'))location.reload()
 })
 setInterval(async()=>{
  if(!working&&editor&&$('#run-history'))return refreshRuns()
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
if(changes)changes.onmessage=()=>{sessionStorage.removeItem('assistantRequest');editor?.dispose();editor=null;document.body.hidden=true;location.replace('/') }
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
window.addEventListener('beforeunload',e=>{if(editor?.dirty()){e.preventDefault();e.returnValue=true}})
boot().catch(e=>{$('#main').textContent=e.message})
