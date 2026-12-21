import { $,esc,ic,btn,options,mark,notify,ask,flatten,nameOf,verbs } from './desk-ui.mjs'
import { step,readEditable,readTabDraft,toScenario,tabActions,locators,effects } from './model.mjs'
import { tabAuthoring } from './tab-authoring.mjs'
import { brandPreview,exportScenario } from './desk-tools.mjs'

// This surface only handles authoring. A worker receives the validated
// scenario definition, never the inspector, preview DOM or overlays.
export function scenarioEditor({data,restore,item,space,sites,preview,records,refreshRuns,brands,initialMode='Editor',setup,recordVideo,history,save,api,videos,track,request}){
 const root=$('#main'),controller=new AbortController(),sa=controller.signal
 const on=(node,event,handler)=>node.addEventListener(event,handler,{signal:sa})
 const library=videos?.({root,signal:sa,api})
 let startScene
 const clone=structuredClone
 let d=clone(restore||data.draft),version=data.version,saved=JSON.stringify(data.draft)
 let selected=preview&&item.name==='LinkedIn app review'?4:0,mode=initialMode,code=null
 let left=true,right=true,logOpen=true,pick=false,logs=[],busy=false
 let browser,address,privateMode=false,zoomed=false
 let practice=preview,capturing=false,preferredBrowser
 let review,scrolling=false,wheel=0,waitingForRun=false
 let delayedHint
 const past=[],future=[]
 const dirty=()=>code!==null||JSON.stringify(d)!==saved
 let timer,fileTimer,pending,warning='',conflict=false,checkpoint=true
 function schedule(){
  clearTimeout(timer)
  if(preview||conflict||restore||code!==null||sa.aborted)return
  timer=setTimeout(()=>{
   if(sa.aborted||pending||!dirty()||code!==null||tabs?.dirty||privateMode)return
   write().catch(()=>{}) // The inline warning offers recovery without interrupting typing.
  },1800)
 }
 async function checkVersion(){
  if(preview||document.hidden||pending||conflict||sa.aborted)return
  const before=version
  const latest=await api('projects/version').catch(()=>null)
  if(latest&&!sa.aborted&&!pending&&version===before&&latest.version!==version){
   conflict=true
   updateBar()
  }
 }
 on(document,'visibilitychange',checkVersion)
 on(window,'online',schedule)
 const usable=()=>preview||d.url===location.origin+'/forma.html'
 const surfaceKind=()=>browser?'cloud':tabs?.active?'extension':usable()&&practice?'sample':'edit'
 const useTab=()=>!usable()&&(preferredBrowser?preferredBrowser==='tab':tabs.available||flatten(d).some(r=>r.item.action==='signIn'))
 const rocket=()=>preview&&d.url!==location.origin+'/forma.html'&&!d.url.includes('forma.')
 const lookup=()=>flatten(d)[selected]
 const log=(message,ok=true,source=surfaceKind())=>{
  logs.push({message,ok,source,time:new Date().toLocaleTimeString('en-GB')})
  if(logs.length>100)logs.shift()
  if(!ok&&!$('#logArea'))notify(message)
  showLog()
 }
 function showLog(){
  const out=$('#logArea')
  if(!out)return
  const entries=logs.filter(e=>e.source===surfaceKind())
  out.innerHTML=entries.map(e=>`<div>${e.ok?ic('check'):ic('close')}<time>${e.time}</time><span>${esc(e.message)}</span></div>`).join('')||'<p>Step results will appear here.</p>'
  out.scrollTop=out.scrollHeight
 }
 const snap=()=>({d:clone(d),selected})
 function remember(){
  past.push(snap());if(past.length>40)past.shift()
  future.length=0
 }
 function change(fn,redraw=true){
  remember()
  fn()
  schedule()
  if(redraw)paint()
  else updateBar()
 }
 function travel(from,to){
  if(!from.length)return
  to.push(snap())
  ;({d,selected}=from.pop())
  code=null;schedule();paint()
 }
 function updateBar(){
  if(sa.aborted)return
  $('#saved').textContent=tabs?.dirty?'Review captured steps':conflict?'Newer version available':pending?'Saving…':dirty()?'Unsaved changes':'Saved · v'+version
  $('#saved').classList.toggle('pending',dirty()||!!tabs?.dirty||conflict||!!pending)
  $('#sync-warning').hidden=!conflict&&!(warning&&dirty())
  $('#sync-warning span').textContent=conflict?'Someone saved a newer version. Reload it or keep your changes in a separate scenario.':warning
  $('[data-ed=reload]').hidden=!conflict
  $('[data-ed=copy]').hidden=!conflict||!dirty()
  $('[data-ed=backup]').hidden=!dirty()
  $('[data-ed=save]').disabled=conflict
  for(const [key,stack] of [['undo',past],['redo',future]])$('[data-ed="'+key+'"]').disabled=!stack.length||code!==null
  const linked=tabs?.state==='ready'||tabs?.state==='running'
  for(const key of ['run','one','from','video']){
   const button=$('[data-ed="'+key+'"]')
   if(button)button.disabled=privateMode||!!tabs?.active&&tabs.state!=='ready'||key==='video'&&capturing
  }
  const tools=$('.bottomBar span')
  if(tools)tools.textContent=linked?'Playback runs in your linked tab.':
   tabs?.active?'Pause capture before entering private information.':pick?'Choose an element on the page.':
   browser&&!capturing?'Use private mode to sign in. Browser controls stay out of the video.':
   capturing?'Pause capture before recording a video.':surfaceKind()==='sample'?'Sample only. Never enter credentials.':
   'Run scenario tests the steps. Record video creates a video file.'
 }
 const control=(k,t='',glyph='',cls='',tip='')=>btn(k,t,glyph,cls,tip).replace('data-act','data-ed')
 const tabs=preview?null:tabAuthoring({signal:sa,control,getDraft:()=>d,report:log,
  reviewRecording:()=>playInTab('all',true),
  onPreapproved:m=>{
    if(m.project||m.version===version)request={tracked:true,unattended:true,id:m.ticket,version:m.version,project:m.project||item.id}
  },
  onProgress:update=>{
    if(!request?.tracked||!request.unattended&&request.version!==version)return
    const {id:ticket,project}=request
    // A failed request must never absorb a subsequent manual take.
    if(request.unattended&&['cancelled','failed','disconnected','local_only'].includes(update.phase))request=null
    return api('mcp/progress',{ticket,...update},project)
  },
  onSubmitted:m=>{
    if(m.workspace!==space||m.project!==(request?.project||item.id)||request&&m.ticket&&request.id!==m.ticket)return false
    if(!track(m.project,m.job,'extension',m.focus))return false
    if(request&&(request.unattended||request.version===version)){
      const ticket=request.id
      request=null
      void api('mcp/submitted',{ticket,job:m.job},m.project).catch(()=>notify('Video submitted. Check Recordings for its status.'))
    }
    return true
  },
  refresh(){
   if(sa.aborted)return
   updateBar()
   const panes=$('.panes')
   if(!panes)return
   if(panes.dataset.surface!==surfaceKind()){paint();return}
   if(!tabs.active){
    const panel=$('.methodList')
    if(panel&&!usable()&&!preferredBrowser)panel.outerHTML=methods()
    return
   }
   const pos=$('.tabAuthor:has([data-ed="ext:insert"]) ol')?.scrollTop||0
   surface()
   const list=$('.tabAuthor ol')
   if(list)list.scrollTop=['ended','review'].includes(tabs.state)?pos:list.scrollHeight
  },
  insert(steps){
   const {scene,j}=lookup()
   if(scene.steps.length+steps.length>100)throw Error('This scene can fit '+(100-scene.steps.length)+' more steps. Choose another scene or remove steps.')
   change(()=>{scene.steps.splice(j+1,0,...steps);selected+=steps.length},false)
   log('Added '+steps.length+(steps.length===1?' step':' steps')+' from your browser')
  }
 })
 const field=(k,label,v,max=512,kind='text')=>`<label>${label}<input data-field="${k}" type="${kind}" value="${esc(v)}" maxlength="${max}" ${kind==='number'?'min="1" max="600000"':''}></label>`
 const sel=(key,label,arr,v)=>`<label>${label}<select data-field="${key}">${options(arr,v)}</select></label>`
 function outline(){
  return flatten(d).map(({item:s,scene},j)=>`<button draggable="true" data-ed="choose:${j}" class="step ${selected===j?'selected':''}" aria-pressed="${selected===j}">
  ${ic('grip')}<span>${j+1}</span>${ic(({click:'cursor',type:'type',assert:'check',pause:'clock',highlight:'target',wide:'expand',focus:'zoom'})[s.action]||'list')}
  <span><strong>${esc(nameOf(s))}</strong><small>${esc(scene.name)}</small></span></button>`).join('')
 }
 function reopen(){
  return (!left?control('left','Steps','list'):'')+(!right?control('right',surfaceKind()==='edit'?'Run options':'Inspector','panel'):'')
 }
 function inspector(main=false){
  const {item:s,scene}=lookup()
  const target=!['pause','wide','signIn'].includes(s.action)
  return `<div class="cap"><h3>${ic('cursor')} ${main?'Step '+(selected+1)+' · ':''}${verbs[s.action]}</h3>${main?reopen():control('right','','panel','plain','Collapse inspector')}</div>
  <div class="config">
  ${sel('action','Action',tabActions.map(a=>[a,verbs[a]]),s.action)}
  ${s.action==='signIn'?'<p>Use the browser extension. Place this step before opening sign-in. Wait for Capture off, sign in yourself, then continue from the extension on the same site.</p>':''}
  ${target?`<div class="target">${field('value','Target',s.value)}${tabs?.active?'':control('pick',pick?'Cancel':browser||usable()?'Pick element':'Pick in cloud','target',pick?'accent':'')}</div>
  ${sel('by','Find element by',locators.map(x=>[x,x==='css'?'CSS selector':x==='testId'?'Test ID':x[0].toUpperCase()+x.slice(1)]),s.by)}`:''}
  ${['type','select'].includes(s.action)?field('input',s.action==='type'?'Text to enter':'Option label',s.input,2048):''}
  ${s.action==='pause'?field('duration','Duration (ms)',s.duration,6,'number')+`<div class="row quickWait"><output id="wait-time">${s.duration/1000} s</output>${[500,1000,2000,5000].map(ms=>control('duration:'+ms,ms/1000+' s')).join('')}</div>`:control('wait','Add wait after step','clock','plain redText')}
  <div class="row">${control('up','','up','','Move step up')}${control('down','','down','','Move step down')}${control('remove','Delete step','delete')}</div>
  <hr>${field('scene','Scene name',scene.name,90)}
  <label>Scene narration<textarea data-field="line" maxlength="180" rows="3">${esc(scene.line)}</textarea></label>
  <small>Applies to every step in this scene.</small>
  ${library?`<button hidden data-ed="moment" data-scene-video="${lookup().i}" data-name="${esc(scene.name)}" data-count="${d.scenes.length}"></button>`:''}
  <div class="row">${control('scene','Add scene','plus')}${d.scenes.length>1?control('earlier','','up','','Move scene up')+control('later','','down','','Move scene down')+control('deleteScene','','delete','','Delete scene'):''}</div>
  <details><summary>Scenario settings</summary>${field('name','Scenario name',d.name,90)}${field('url','Starting URL',d.url,2048)}
  ${preview?effects.map(k=>`<label class="check"><input type="checkbox" data-field="${k}" ${d[k]?'checked':''}>${k[0].toUpperCase()+k.slice(1)}</label>`).join(''):control('mode:Style','Brand and recording effects','frame','plain')}
  </details></div>`
 }
 function stepControls(){
  return `<div class="row runBar">${control('one','Run step','play')}${control('from','Run from here','play')}</div>`
 }
 function methods(){
  const sample=usable(),tab=useTab()
  const hint=sample?'Practice on the simulated site.':tab?'Use your signed-in tab to capture actions or test steps.':'Opening the live site here uses one cloud start.'
  return `<div class="methodList">
   <div>${ic(tab?'cursor':'screen')}<div>${sample?'<strong>Forma sample</strong>':`<label>Browser for editing and testing<select data-field="browser">${options([['tab','Browser extension'],['cloud','Cloud browser']],tab?'tab':'cloud')}</select></label>`}
   <small>${hint}</small></div>
   ${sample?control('practice','Open rehearsal','play'):tab?control('ext:start','Use browser extension','northeast'):control('open','Open live browser','screen')}</div>
   <div>${ic('plus')}<div><strong>Add steps as you browse</strong><small>${sample?'Each sample action adds a step.':'Review actions before adding them as steps.'} No video is saved.</small></div>
   ${control('capture','Capture actions','cursor','accent')}</div>
   ${tab?'':`<div>${ic('play')}<div><strong>Test steps</strong><small>${sample?'Try the selected steps in the sample.':'Actions affect the real site. No video is saved.'}</small></div>
   ${stepControls()}</div>`}
   <div>${ic('terminal')}<div><strong>Paired computer · CLI</strong><small>Record on a computer and follow progress in the queue.</small></div>${control('cli','Choose computer','right')}</div>
  </div>`
 }
 function activity(kind){
  const cloud=kind==='cloud',sample=kind==='sample'
  const title=cloud?'Live cloud browser':sample?'Sample rehearsal':'Browser extension'
  return `<div class="center"><section class="panel view">
   <div class="cap"><h3>${ic(cloud?'screen':sample?'play':'cursor')} ${title}</h3>
   <div class="row">${reopen()}${cloud||sample?control('refresh','','repeat','','Reset '+(sample?'sample':'browser'))+control('expand','','expand','','Focus '+(sample?'sample':'browser')):''}
   ${sample?captureToggle():''}${sample&&!preview?control('endPractice','Close','','plain'):''}</div></div>
   ${cloud?`<div class="address">${ic('lock')}<span>${esc(address)}</span><span id="liveTime"></span>${control('close','Close browser','close')}</div>`:''}
   <div id="web"></div></section>
   <div role="separator" tabindex="0" aria-label="Resize log" aria-orientation="horizontal" data-resize="log"></div>
   <section class="panel log ${logOpen?'':'folded'}"><div class="cap"><h3>${ic('terminal')} ${kind==='extension'?'Tab activity':'Execution log'}</h3>${control('clear','Clear')}${control('log','','down','plain',logOpen?'Collapse log':'Show log')}</div>
   ${stepControls()}<div id="logArea" role="log"></div></section></div>`
 }
 function stylePanel(){
  const labels={
   embedded:['Browser frame','Show the website inside a browser window.'],
   zoom:['Camera zoom','Move in closer to the selected area.'],
   highlights:['Highlights','Draw attention to clicks and selected elements.'],
   captions:['Captions','Show the scene narration as text.'],
   voice:['Voiceover','Read scene narration aloud when the recorder supports it.']
  }
  return `<div class="stylePanel">
   <section class="panel"><div class="cap"><h3>Scenario brand</h3></div>
    <div class="brandSummary"><strong id="brand-name">${esc(d.brand?.name||'Default ItsaDemo!')}</strong>
    <div class="brandPreview" aria-label="Brand preview"></div>
    <p>Applying a brand sets the frame, zoom, captions and highlights. You can adjust each effect here. Existing videos stay unchanged.</p>
    ${brands?`<div class="row">${control('brands','Choose brand','frame','accent')}${d.brand?control('detach','Use default brand'):''}</div>`:''}</div>
   </section>
   <section class="panel"><div class="cap"><h3>Recording effects</h3><small id="effect-count" role="status">${effects.filter(k=>d[k]).length} of ${effects.length} on</small></div>
    ${effects.map(k=>`<label class="effect"><span><strong>${labels[k][0]}</strong><small>${labels[k][1]}</small></span><input type="checkbox" data-field="${k}" ${d[k]?'checked':''}></label>`).join('')}
   </section></div>`
 }
 function fileActions(project=d){
  const privateStep=flatten(project).some(r=>r.item.action==='signIn')
  return `<div class="scriptFiles"><div><strong>Download scenario</strong>
   <small>Files include the website address and text in your steps. ${privateStep?'Private sign-in requires the browser extension.':d.brand?'The CLI bundle includes your brand artwork.':'Open a project file in Workspace or run a CLI script on your computer.'}</small></div>
   <div class="row">${control('file:project','Save project file','download')}
   ${privateStep?'':control('file:cli',d.brand?'Download CLI bundle':'Download CLI script','download')+(d.brand?'':control('file:clipboard','Copy script','copy'))}</div></div>`
 }
 function paint(){
  clearReview()
  if(browser&&d.url!==address)void disconnect()
  if(!usable()&&!browser){capturing=false;practice=false}
  root.className='editor'
  const all=flatten(d)
  selected=Math.max(0,Math.min(selected,all.length-1))
  const origin=URL.parse(d.url)?.origin
  const site=sites.find(s=>s.origin===origin||(s.origin==='forma'&&item.sample&&d.url===data.draft.url))
  const names=[...new Set(sites.map(s=>s.name))]
  const app=site?.name||origin||'Choose application'
  const tab=(k,glyph)=>control('mode:'+k,k,glyph,mode===k?'on':'')
  const scroll=$('.outline')?.scrollTop||0
  const screen=$('.screenScroll'),sx=screen?.scrollLeft,sy=screen?.scrollTop
  const kind=surfaceKind(),editing=kind==='edit'
  root.innerHTML=`<div class="editTop"><div><h2>${esc(d.name||'Untitled scenario')}</h2><small>${esc(app)}</small></div>
  <span id="saved" role="status"></span><div class="row">${control('undo','','undo','','Undo')}${control('redo','','redo','','Redo')}${control('versions','','clock','','Version history')}${control('validate','Validate','check')}${control('save','Save','save')}${control('run','Run scenario','play')}${control('video',preview?'Run rehearsal':'Record video','circle','primary')}</div>
  <div id="sync-warning" class="row" role="alert" hidden><span></span>${control('backup','Download draft','download')}${control('copy','Keep a copy','plus')}${control('reload','Reload saved version','repeat')}</div></div>
  <div class="selectors">
  ${sel('app','Application',names.includes(app)?names:[app,...names],app)}
  ${sel('env','Environment',site?sites.filter(x=>x.name===app).map(x=>[x.origin,x.environment+' · '+(URL.parse(x.origin)?.host||x.origin)]):[['','Unassigned']],site?.origin)}
  <div class="tabs">${tab('Editor','list')}${preview?'':tab('Style','frame')}${tab('Script','code')}${tab('Runs','clock')}${library?`<button data-ed="mode:Videos" class="${mode==='Videos'?'on':''}">${ic('recordings')} Videos <em>${library.count}</em></button>`:''}</div></div>
  ${mode==='Script'?`<section class="panel script"><div class="cap"><h3>Scenario JSON</h3>${control('apply','Apply script','check','primary')}</div>
  <div class="scriptBody"><pre aria-hidden="true" class="lineNumbers"></pre><textarea id="json" aria-label="Scenario JSON" aria-describedby="json-error" spellcheck="false" wrap="off"></textarea></div>
  <span class="scriptPosition"></span><p id="json-error" role="alert" class="error"></p>${preview?'':fileActions()}</section>`:
  mode==='Style'?stylePanel():
  mode==='Videos'?'<div class="scenarioVideos"></div>':
  mode==='Runs'?`<section class="panel runList"><div class="cap"><h3>Run history</h3><div class="row">${control('mode:Editor','Back to step '+(selected+1),'back')}${control('versions','Versions','clock')}</div></div><div id="run-history">${records()}</div></section>`:
  `<div data-surface="${kind}" class="panes ${left?'':'noLeft'} ${right?'':'noRight'}">
  <section class="panel left"><div class="cap"><h3>Steps (${all.length})</h3>${control('add','Add step','plus','accent')}${control('left','','panel','plain','Collapse steps')}</div>
  <div class="outline">${outline()}</div></section>
  <div role="separator" tabindex="0" aria-label="Resize steps" aria-orientation="vertical" data-resize="left"></div>
  ${editing?`<section class="panel stepDetail">${inspector(true)}</section>`:activity(kind)}
  <div role="separator" tabindex="0" aria-label="Resize ${editing?'run options':'inspector'}" aria-orientation="vertical" data-resize="right"></div>
  <section class="panel right">${editing?`<div class="cap"><h3>${ic('play')} Build and test</h3>${control('right','','panel','plain','Collapse run options')}</div>${methods()}`:inspector()}</section></div>`}
  <div class="bottomBar"><span></span><div class="row">${control('setup','Recording options','settings','plain')}</div></div>`
  library?.mount(root.querySelector('.scenarioVideos'),startScene)
  if(mode==='Style')void brandPreview($('.brandPreview'),d.brand,api)
  if(mode==='Runs')void refreshRuns()
  startScene=null
  if(mode==='Script'){
   const {brand,...fields}=d
   const editor=$('#json'),numbers=$('.lineNumbers')
   editor.value=code??JSON.stringify(fields,null,2)
   const position=()=>{
    const before=editor.value.slice(0,editor.selectionStart)
    $('.scriptPosition').textContent='Line '+before.split('\n').length+' · Column '+(before.length-before.lastIndexOf('\n'))
   }
   const lines=()=>{
    const count=editor.value.split('\n').length
    if(numbers.dataset.count!==String(count)){
     numbers.textContent=Array.from({length:count},(_,i)=>i+1).join('\n')
     numbers.dataset.count=count
    }
    numbers.scrollTop=editor.scrollTop
    position()
   }
   editor.oninput=lines
   editor.onselectionchange=position
   editor.onscroll=()=>{numbers.scrollTop=editor.scrollTop}
   lines()
  }
  if($('.outline')){
   $('.outline').scrollTop=scroll
   const row=$('.step.selected'),container=$('.outline')
   if(row.offsetTop+row.offsetHeight>scroll+container.clientHeight||row.offsetTop<scroll)container.scrollTop=row.offsetTop-80
   if($('#web'))surface()
   if(screen&&$('.screenScroll'))$('.screenScroll').scrollTo(sx,sy)
   showLog()
  }
  updateBar()
 }

 async function disconnect(){
  clearTimeout(delayedHint)
  delayedHint=undefined
  clearReview()
  wheel=0
  const open=browser
  browser=null;capturing=privateMode=pick=zoomed=false
  if(open)await open.close().catch(()=>notify('Could not confirm browser closure. The preview will time out.'))
 }
 async function connect(capture=false){
  if(tabs?.active)throw Error('Finish and review your tab capture before using the cloud browser.')
  const url=URL.parse(d.url)
  if(url?.protocol!=='https:'||url.username||url.password)throw Error('Enter a public HTTPS address in Scenario settings first.')
  const needsSave=JSON.parse(saved).url!==d.url
  const ok=await ask(capture?'Capture actions in the cloud?':'Open live browser?',`<div class="runSummary"><strong>${esc(url.origin)}</strong><br>Up to three minutes · One cloud start · No video</div>
    <p>${capture?'Review each action before adding it to your steps.':'Explore the site without adding steps.'} Closing the preview cancels the job.</p>
    <p>${needsSave?'Save this version first. ':''}Steps run on the real site. Use private mode for sign-in. Only add test data to a scenario.</p>`,needsSave?'Save and open':'Open browser')
  if(!ok||sa.aborted)return false
  if(needsSave){validate();await persist()}
  const w=await api('workspace')
  if(w.selected.version!==version)throw Error('This scenario changed. Reopen it before previewing.')
  if(!w.live||!w.revision||w.plan?.site!==url.origin)throw Error(w.issue||'Save a valid scenario with voice off and check public site access in Recording options.')
  if(!w.runners.some(r=>r.target==='managed'&&r.online))throw Error('The cloud browser is offline. Check Devices.')
  const {openBrowser}=await import('./editor-browser.mjs')
  if(sa.aborted)return false
  address=d.url
  const opened=await openBrowser(api,w,updateLive,message=>{
   browser=null;capturing=pick=privateMode=false
   if(!sa.aborted){paint();log(message,false,'cloud')}
  })
  if(sa.aborted||address!==d.url){await opened.close();return false}
  capturing=capture
  browser=opened
  paint()
  log('Opening '+url.origin)
  return true
 }
 function captureToggle(){
  return control('capture',capturing?'Pause capture':'Capture actions','cursor',capturing?'capturing':'')
 }
 function liveSurface(){
  const web=$('#web')
  web.className='liveWeb'
  web.innerHTML=`<div class="liveControls">
    <div class="liveTools">
     ${privateMode?control('private','Exit private','lock','accent')+control('text','Type','type')+control('key:Tab','Tab')+control('key:Enter','Enter'):
     captureToggle()+control('private','Private','lock','','Sign in without adding steps')}
     ${control('zoom',zoomed?'Fit':'Zoom','zoom')}
     ${control('scroll:-1','','up','','Scroll up')}${control('scroll:1','','down','','Scroll down')}
    </div><div id="liveHint" role="status"></div>
   </div>
   <form id="liveAction" autocomplete="off" hidden></form>
   <div class="screenScroll ${zoomed?'magnified':''}"><div class="screenImage"><i id="pointerBox" hidden></i></div></div>`
  $('.screenImage').prepend(browser.canvas)
  updateLive()
 }
 function updateLive(){
  const hint=$('#liveHint')
  if(!browser||!hint)return
  const f=browser.frame
  if(review&&(review.epoch!==f?.epoch||(review.field&&review.field!==f?.focus?.id))){
   clearReview()
   notify('The page changed. Choose the control again.')
  }
  const time=f?'Live · '+Math.floor(f.seconds/60)+':'+String(f.seconds%60).padStart(2,'0'):'Opening…'
  if($('#liveTime').textContent!==time)$('#liveTime').textContent=time
  const textButton=$('[data-ed=text]')
  if(textButton)textButton.disabled=!f?.focus||f.focus.kind==='Control'
  // Avoid flashing a loading message for an interaction that finishes in
  // a few frames. Keep the canvas in place while scrolling.
  if(busy||review||scrolling)$('#pointerBox').hidden=true
  browser.canvas.setAttribute('aria-busy',String(busy||scrolling))
  if(!busy||review){
   clearTimeout(delayedHint)
   delayedHint=undefined
  }else if(f&&delayedHint===undefined){
   delayedHint=setTimeout(()=>{
    delayedHint=null
    if(!sa.aborted)updateLive()
   },220)
  }
  const status=!f?(waitingForRun?'Opening the website to run your steps…':'Waiting for the browser…'):
   busy&&delayedHint===null?'Waiting for the website…':
   privateMode?'Private · Select a field to type. No steps will be added.':
   pick?'Choose a target for step '+(selected+1)+'. Esc cancels.':
   capturing?'Capturing actions · New steps go after step '+(selected+1)+'.':'Try actions without adding steps.'
  const next=!busy&&f?.notice&&(privateMode||f.notice.includes('error'))?f.notice:status
  if(hint.textContent!==next)hint.textContent=next
 }
 function clearReview(){
  if(!review)return
  review=null
  browser?.clear()
  const form=$('#liveAction')
  if(form){
   form.hidden=true;form.replaceChildren()
   $('.liveControls').hidden=false
  }
 }
 function showReview(next){
  review=next
  const form=$('#liveAction')
  const {field,privateClick,target,choices,recording}=next
  const kind=target?.kind
  const entry=kind==='type'||kind==='select'
  const methods=entry?[kind,'click','assert','hover']:['click','assert','hover']
  const verb=field?'Send privately':privateClick?'Confirm click':recording?'Run & add':'Run once'
  const inputHTML=choices?.length?`<select name="input" aria-label="Option" required>
   <option value="">Choose an option</option>${options(choices)}</select>`:
   `<input name="input" aria-label="${field?'Private text':'Test value'}" placeholder="${field?'Private '+next.label.toLowerCase():kind==='type'?'Enter test text':'Exact option label'}" type="${field?'password':'text'}" maxlength="${field?1024:2048}" required autocomplete="${field?'new-password':'off'}">`
  form.innerHTML=`<div class="liveTools">
   ${target?`<select name="method" aria-label="Browser action">${options(methods.map(k=>[k,k==='type'?'Type':verbs[k]]),kind)}</select>`:ic('lock')}
   ${entry||field?inputHTML:''}
   <button type="submit" class="primary">${esc(verb)}</button>
   ${control('cancelReview','','close','','Cancel action (Esc)')}
   </div><div class="actionNote"></div>`
  $('.liveControls').hidden=true
  form.hidden=false
  const {input,method}=form.elements
  const sync=()=>{
   const needsInput=entry&&method?.value===kind
   if(input)input.disabled=input.hidden=!(field||needsInput)
   const note=field?'Private text stays out of your steps.':
    method?.value==='assert'?'Check that this element is visible.':
    recording&&needsInput?'Runs now and saves this value. Use test data only.':
    'Runs now and may submit a form or change the site.'
   $('.actionNote').textContent=note
   if(input&&!input.disabled)input.focus({preventScroll:true})
  }
  if(method)method.onchange=sync
  sync()
  if(!input)form.querySelector('button[type=submit]').focus({preventScroll:true})
 }
 function privateInput(){
  const {focus,epoch}=browser.frame
  if(!focus||focus.kind==='Control')throw Error('Choose a text field first.')
  showReview({field:focus.id,epoch,label:focus.kind})
  if(zoomed)centerBox(focus.box)
 }
 function centerBox(box){
  const view=$('.screenScroll')
  if(!box||!view)return
  view.scrollTo(box.x+Math.min(box.width,view.clientWidth)/2-view.clientWidth/2,
   box.y+box.height/2-view.clientHeight/2)
 }
 async function commitReview(){
  if(!review||!browser)return
  const {target,recording,epoch,field,privateClick,row}=review
  const form=$('#liveAction')
  const value=form.elements.input?.disabled?'':form.elements.input?.value||''
  const method=form.elements.method?.value
  if(!field&&['type','select'].includes(method)&&!value.trim())throw Error('Enter a test value first.')
  if(row&&row.item!==lookup().item)throw Error('Select the control again.')
  const open=browser
  clearReview()
  updateLive()
  if(field){
   await open.send({type:'text',field,value},epoch)
   return
  }
  if(privateClick)return open.send({type:'studio',op:'privateClick'},epoch)
  const item=step(method,target.value,target.by,value)
  await open.send({type:'studio',op:'run',item,picked:true},epoch)
  if(sa.aborted||browser!==open)return
  if(recording){
   add(item)
   log('Added step '+(selected+1)+' · '+verbs[method])
  }else log(verbs[method]+' · Tried once')
  open.canvas.focus({preventScroll:true})
 }
 function coordinates(event){
  const canvas=browser.canvas,rect=canvas.getBoundingClientRect()
  return {
   x:Math.min(canvas.width-1,Math.max(0,Math.floor((event.clientX-rect.left)*canvas.width/rect.width))),
   y:Math.min(canvas.height-1,Math.max(0,Math.floor((event.clientY-rect.top)*canvas.height/rect.height)))
  }
 }
 async function hit(event){
  if(review?.field||$('#liveAction [name=input]:enabled')?.value){
   notify('Send or cancel the current input first.')
   return
  }
  clearReview()
  const open=browser,epoch=open.frame.epoch,row=lookup()
  if(!open.frame.editor)throw Error('Update the recording worker to use live browser controls.')
  updateLive()
  const result=await open.send({type:'studio',op:privateMode?'privatePick':'pick',...coordinates(event)},epoch)
  if(sa.aborted||browser!==open||row.item!==lookup().item)return
  if(epoch!==open.frame.epoch)throw Error('The page changed. Pick the control again.')
  if(privateMode){
   if(result.field)return privateInput()
   return showReview({privateClick:true,epoch})
  }
  const {target,choices}=result
  if(pick){
   pick=false
   change(()=>Object.assign(row.item,{value:target.value,by:target.by}))
   log('Updated target for step '+(selected+1))
   return
  }
  const recording=capturing
  if(recording&&row.scene.steps.length>=100)throw Error('This scene has 100 steps. Start another scene in Script.')
  showReview({row,epoch,target,choices,recording})
 }
 async function liveRun(range){
  const fresh=!browser
  if(fresh&&!await connect())return
  if(privateMode)throw Error('Exit private mode before running scenario steps.')
  if(!browser.frame){
   const open=browser,requested=JSON.stringify(snap())
   waitingForRun=true
   try{
    if(!await open.ready||sa.aborted||browser!==open||requested!==JSON.stringify(snap()))return
   }finally{waitingForRun=false}
  }
  const start=range==='all'?0:selected
  const steps=flatten(d).slice(start,range==='one'?start+1:undefined).map(row=>clone(row.item))
  const site=browser.frame.origin,epoch=browser.frame.epoch
  if(steps.some(s=>['click','type','select','hover'].includes(s.action))){
   const ok=await ask('Run on '+site+'?',`<p>${range==='all'?'Reload the starting page.':'Start on the current page.'} These actions may submit forms, publish content or change an account.</p>
    <ol class="reviewSteps" start="${start+1}">${steps.map(s=>`<li>${esc(nameOf(s))}</li>`).join('')}</ol>`,'Confirm and run')
   if(!ok||!browser)return
  }
  if(!browser||epoch!==browser.frame?.epoch)throw Error('The page changed. Review the site again.')
  root.inert=true
  try{
   if(range==='all'&&!fresh)await browser.send({type:'studio',op:'reset'})
   for(const [i,item] of steps.entries()){
    if(sa.aborted||!browser)return
    selected=start+i
    paint()
    const result=await browser.send({type:'studio',op:'run',item})
    if(sa.aborted)return
    if(zoomed)centerBox(result.box)
    log('Step '+(selected+1)+' · '+verbs[item.action]+' · Passed')
   }
  }catch(e){
   if(!sa.aborted)log('Step '+(selected+1)+' · '+e.message,false)
  }finally{root.inert=false}
 }
 let stage='start',input='',connected=false
 const mock=(target,t,cls='')=>`<button class="${cls}" data-sample="${esc(target)}">${t}</button>`
 function surface(){
  if(browser)return liveSurface()
  if(tabs?.active){$('#web').innerHTML=tabs.render();return}
  const r=rocket()
  const menu=['Posts','Analytics','Settings']
  $('#web').innerHTML=r?`<div class="mockhead">${mark('RocketEase')}<b>RocketEase</b>${menu.map(t=>mock(t,t,t==='Settings'?'active':'')).join('')}<i>JD</i></div>
  <div class="mockbody"><aside>${['Profile','Team','Billing','Integrations'].map(t=>mock(t,t,t==='Integrations'?'active':'')).join('')}</aside><section>
  <h3>Integrations</h3><p>Connect your accounts to publish and manage content.</p>
  ${['LinkedIn','Instagram','Facebook'].map(t=>`<div class="service">${mark(t)}<strong>${t}</strong>${mock('Connect '+t,connected===t?'Connected':ic('link')+' Connect')}</div>`).join('')}
  </section></div>`:
  `<div class="mockhead"><b>// Forma</b></div><div class="gallery"><div class="between"><h3 data-heading="Projects">Projects</h3>${mock('New project','+ New project')}</div>
  ${stage==='form'?`<label>Project name<input data-sample="Project name" autocomplete="off" value="${esc(input)}"></label>${mock('Create project','Create project')}`:
  `${stage==='done'?'<h3 data-heading="'+esc(input)+'">'+esc(input)+'</h3>':''}<div class="swatches"><b>Solstice</b><b>Studio Index</b><b>Field Notes</b></div>`}</div>`
  if(pick)$('#web').classList.add('picking')
  else $('#web').classList.remove('picking')
  const s=lookup().item
  target(s)?.classList.add('targeted')
 }
 function target(s){
  const nodes=[...$('#web').querySelectorAll('[data-sample],[data-heading]')]
  if(s.by==='css'){
   try{return nodes.find(el=>el.matches(s.value))}catch{return}
  }
  return nodes.find(el=>(el.dataset.sample??el.dataset.heading)===s.value)
 }
 function interact(value){
  if(value==='New project'){input='';stage='form'}
  if(value==='Create project')stage='done'
  if(value.startsWith('Connect '))connected=value.slice(8)
 }
 function record(el){
  if(!el)return
  const value=el.dataset.sample??el.dataset.heading
  const by=el.tagName==='INPUT'?'label':el.dataset.heading?'heading':'button'
  if(pick){
   pick=false;change(()=>Object.assign(lookup().item,{value,by}))
   return
  }
  if(by==='heading')return
  if(by==='label')input=el.value
  else interact(value)
  if(capturing){
   add(step(by==='label'?'type':'click',value,by,by==='label'?input:''))
   log('Captured '+value)
  }else if(by!=='label')surface()
 }
 function add(s){
  if(lookup().scene.steps.length>=100)throw Error('This scene has 100 steps. Choose Add scene to continue.')
  change(()=>{const {scene,j}=lookup();scene.steps.splice(j+1,0,s);selected++})
 }
 function move(a,b){
  const rows=flatten(d)
  if(!rows[b]||a===b)return
  const from=rows[a],to=rows[b]
  if(from.scene!==to.scene&&from.scene.steps.length===1){
   // Move the scene with its last step so the narration follows it.
   change(()=>{
    d.scenes.splice(from.i,1)
    d.scenes.splice(to.i,0,from.scene)
    selected=flatten(d).findIndex(row=>row.item===from.item)
   })
   return
  }
  if(from.scene!==to.scene&&to.scene.steps.length>=100)throw Error('This scene is full.')
  change(()=>{from.scene.steps.splice(from.j,1);to.scene.steps.splice(to.j,0,from.item);selected=b})
 }
 function apply(){
  if(code===null)return
  let parsed
  try{parsed=JSON.parse(code)}catch(error){
   const editor=$('#json')
   const offset=error.message.match(/position (\d+)/i)?.[1]
   if(editor&&(offset!==undefined||/end of JSON/i.test(error.message))){
    const index=Number(offset??code.length)
    editor.focus()
    editor.setSelectionRange(index,index+1)
    editor.scrollTop=(code.slice(0,index).split('\n').length-1)*parseFloat(getComputedStyle(editor).lineHeight)-editor.clientHeight/2
   }
   throw error
  }
  let input
  try{input=readEditable(parsed)}catch(error){
   const editor=$('#json')
   // Count only actual property names. A quoted example inside narration is a single token.
   if(editor&&error.stepNumber){
    const actions=[...code.matchAll(/"(?:[^"\\]|\\.)*"(?:\s*:)?/g)].filter(m=>/^"action"\s*:$/.test(m[0]))
    const hit=actions[error.stepNumber-1]
    if(hit&&actions.length===parsed.scenes.reduce((n,s)=>n+(s?.steps?.length||0),0)){
     editor.focus()
     editor.setSelectionRange(hit.index,hit.index+8)
     editor.scrollTop=(code.slice(0,hit.index).split('\n').length-1)*parseFloat(getComputedStyle(editor).lineHeight)-editor.clientHeight/2
    }
   }
   throw error
  }
  if(d.brand)input.brand=d.brand
  change(()=>{d=input;selected=0;code=null},false)
 }
 function validate(){
  apply()
  const {brand,...fields}=d
  toScenario({...readEditable(fields),brand})
 }
 function snapshot(text=null){
  const {brand,...current}=clone(d)
  const fields=text===null?current:readEditable(JSON.parse(text))
  readEditable(fields)
  if(URL.parse(fields.url)?.username||URL.parse(fields.url)?.password)throw Error('Remove credentials from the website address.')
  return brand?{...fields,brand}:fields
 }
 async function write(){
  if(conflict)throw Error('Reload the saved version or keep a copy first.')
  try{
   const draft=snapshot(),json=JSON.stringify(d)
   pending=save(draft,version,checkpoint)
   updateBar()
   version=await pending
   saved=json
   checkpoint=false
   warning=''
   if(dirty())schedule()
  }catch(e){
   conflict=e.status===409
   warning=e instanceof TypeError||e.name==='TimeoutError'?'Unable to save. Check your connection and choose Save, or download a draft.':e.message
   throw e
  }finally{pending=null;updateBar()}
 }
 async function persist(){
  apply()
  clearTimeout(timer)
  root.inert=true
  try{
   if(pending)await pending
   if(sa.aborted)throw Error('The editor closed.')
   if(conflict)throw Error('Reload the saved version or keep a copy first.')
   if(dirty())await write()
   restore=null
   checkpoint=true
   if(!sa.aborted)paint()
  }finally{if(!sa.aborted)root.inert=false}
 }
 async function rehearse(range){
  if(flatten(d).slice(range==='all'?0:selected,range==='one'?selected+1:undefined).some(r=>r.item.action==='signIn'))
   throw Error('Use the browser extension for private sign-in steps.')
  if(!usable())return liveRun(range)
  if(!$('#web')){practice=true;paint()}
  const rows=flatten(d),start=range==='all'?0:selected
  if(range==='all'){stage='start';input='';connected=false;surface()}
  root.inert=true
  try{
   for(let n=start;n<(range==='one'?start+1:rows.length);n++){
    const {item:s}=rows[n],el=target(s)
    if(!['pause','wide'].includes(s.action)&&!el){log('Step '+(n+1)+' · Target unavailable in this preview',false);break}
    if(s.action==='click')interact(el.dataset.sample||'')
    if(s.action==='type')input=s.input
    if(s.action==='select'){log('Step '+(n+1)+' · No menu in this fixture',false);break}
    selected=n
    surface()
    log('Step '+(n+1)+' · '+nameOf(s)+' · Preview')
    await new Promise(resolve=>setTimeout(resolve,s.action==='pause'?Math.min(1500,Math.max(0,s.duration)):280))
    if(sa.aborted)return
   }
  }finally{root.inert=false;if(!sa.aborted)paint()}
 }
 function playInTab(range,video=false){
  apply()
  const start=range==='all'?0:selected
  const steps=flatten(d).slice(start,range==='one'?start+1:undefined).map(({item:s})=>{
   const {action,value,by,input,duration}=s
   if(action==='pause')return {action,duration}
   if(action==='wide'||action==='signIn')return {action}
   return ['type','select'].includes(action)?{action,value,by,input}:{action,value,by}
  })
  // Validate just the requested range, allowing unfinished steps elsewhere.
  if(video&&steps.every(s=>s.action==='signIn'))throw Error('Add at least one step to record after sign-in.')
  const scenes=[]
  for(let i=0;i<steps.length;i+=100)scenes.push({name:'Playback',steps:steps.slice(i,i+100)})
  readTabDraft({name:d.name,url:d.url,scenes})
  if(mode!=='Editor'){mode='Editor';paint()}
  const cloud=video&&!dirty()?{workspace:space,project:item.id,workspaceName:data.workspace,name:d.name,
    ...(request?.tracked&&request.version===version?{ticket:request.id}:{}),
    version,embedded:d.embedded,zoom:d.zoom,highlights:d.highlights,captions:d.captions,
    hasLines:d.scenes.some(s=>s.line?.trim())}:undefined
  tabs.play({url:d.url,reset:range==='all',first:start+1,steps,video,cloud})
 }
 async function action(a,t,index){
  if(tabs?.state==='ready'){
   if(a==='video')return playInTab('all',true)
   if(['run','one','from'].includes(a))return playInTab(a==='run'?'all':a)
   if(a==='save'){await persist();return notify('Scenario saved · v'+version)}
   if(['setup','pick','refresh'].includes(a))throw Error('Disconnect your tab to use the cloud browser and recording tools.')
  }
  if(tabs?.active&&tabs.state!=='ready'&&['brands','detach'].includes(a))
   throw Error('Finish and review your tab capture before changing the brand.')
  if(tabs?.active&&['run','video','setup','pick','refresh','capture','one','from','save'].includes(a))
   throw Error('Finish and review your tab capture first.')
  switch(a){
   case 'file':case 'backup':{
    // Export the current text without committing it or replacing the visual draft.
    await exportScenario(a==='backup'?a:t,snapshot(code),api)
    if(t==='clipboard')notify('CLI script copied.')
    return
   }
   case 'brands':case 'detach':{
    if(!brands||privateMode||tabs?.dirty)throw Error('Finish your current session before changing the brand.')
    const setBrand=async (ref,defaults)=>{
     if(sa.aborted)return
     change(()=>{if(ref)Object.assign(d,defaults,{brand:ref});else delete d.brand},false)
     try{await persist()}catch(e){if(!sa.aborted)paint();throw e}
    }
    if(a==='detach')return setBrand()
    return brands({draft:d,apply:setBrand,api})
   }
   case 'copy':{
    if(!conflict||tabs?.dirty)throw Error('Review your captured steps first.')
    apply()
    const draft=snapshot()
    draft.name=(draft.name.trim()||'Untitled scenario').slice(0,83)+' (copy)'
    root.inert=true
    try{
     const {project}=await api('projects/create',{draft})
     if(!sa.aborted){
      saved=JSON.stringify(d)
      window.history.replaceState(null,'','#'+space+'/'+project+'/edit')
      location.reload()
     }
    }finally{if(!sa.aborted)root.inert=false}
    return
   }
   case 'reload':return location.reload()
   case 'earlier':case 'later':case 'deleteScene':{
    const {scene,item,i}=lookup()
    const target=i+(a==='earlier'?-1:1)
    if(a==='deleteScene'){
     if(d.scenes.length===1)throw Error('Keep at least one scene.')
     if(!await ask('Delete this scene?',`<p>This removes ${esc(scene.name)} and all ${scene.steps.length} steps in it.</p>`,'Delete scene'))return
     change(()=>{
      d.scenes.splice(i,1)
      selected=flatten(d).findIndex(row=>row.i===Math.min(i,d.scenes.length-1))
     })
    }else if(d.scenes[target])change(()=>{
     d.scenes.splice(i,1)
     d.scenes.splice(target,0,scene)
     selected=flatten(d).findIndex(row=>row.item===item)
    })
    return
   }
   case 'scene':{
    if(d.scenes.length>=60)throw Error('A scenario can contain up to 60 scenes.')
    const v=await ask('Add scene',`<label>Scene name<input required name="name" maxlength="90"></label><label>First action<select name="kind">${options(tabActions.map(a=>[a,verbs[a]]),'pause')}</select></label>
     <label>Wait in seconds<input name="seconds" type="number" value="1.4" min="0.001" max="600" step="0.001" required></label>`,'Add scene',data=>{
       if(!data.name.trim())throw Error('Enter a scene name.')
     },form=>{
       const {kind,seconds}=form.elements
       kind.onchange=()=>{seconds.closest('label').hidden=seconds.disabled=kind.value!=='pause'}
       kind.onchange()
     })
    if(v)change(()=>{
     const {i}=lookup(),scene={name:v.name.trim(),line:'',steps:[step(v.kind)]}
     if(v.kind==='pause')scene.steps[0].duration=Math.round(Number(v.seconds)*1000)
     d.scenes.splice(i+1,0,scene)
     selected=flatten(d).findIndex(row=>row.scene===scene)
    })
    return
   }
   case 'ext':
    await tabs.action(t,index)
    if(['insert','start','discard','disconnect','stop'].includes(t)&&!sa.aborted)paint()
    return
   case 'moment':{
    const el=root.querySelector('[data-scene-video]')
    startScene={id:el.dataset.source,at:Number(el.dataset.at)}
    mode='Videos';paint();return
   }
   case 'mode':apply();if(mode!==t)capturing=false;mode=t;pick=false;paint();return
   case 'cancelReview':clearReview();browser.canvas.focus({preventScroll:true});return
   case 'choose':selected=Number(t);pick=false;paint();return
   case 'add':{
    const v=await ask('Add step',`<small>After step ${selected+1} · ${esc(lookup().scene.name)}</small>
     <label>Action<select name="kind">${options(tabActions.map(a=>[a,verbs[a]]))}</select></label>
     <div data-parameters></div>`,'Add step',undefined,form=>{
      const kind=form.elements.kind,fields=form.querySelector('[data-parameters]')
      const draft=new Map()
      let previous
      kind.onchange=()=>{
       const key=name=>name==='entry'||name==='by'?previous+':'+name:name
       for(const field of fields.querySelectorAll('[name]'))draft.set(key(field.name),field.value)
       previous=kind.value
       fields.innerHTML=kind.value==='pause'?'<label>Duration (ms)<input type="number" name="ms" min="1" max="600000" required value="1400"></label>':
        kind.value==='signIn'?'<p>Capture stops for private sign-in. Continue from the extension.</p>':
        kind.value==='wide'?'<p>Return to the full browser view.</p>':
        `<label>Find element by<select name="by">${options(locators.map(k=>[k,k==='testId'?'Test ID':k==='css'?'CSS selector':k[0].toUpperCase()+k.slice(1)]))}</select></label>
        <label>Target (optional)<input name="target" maxlength="512" autocomplete="off" placeholder="Choose later in the editor"></label>
        ${['type','select'].includes(kind.value)?`<label>${kind.value==='type'?'Test text':'Option label'}<input name="entry" maxlength="2048" autocomplete="off"></label><small>Use test data only. Never enter passwords.</small>`:''}`
       for(const field of fields.querySelectorAll('[name]')){
        if(draft.has(key(field.name)))field.value=draft.get(key(field.name))
        else if(field.name==='by'&&['type','select'].includes(kind.value))field.value='label'
       }
      }
      kind.onchange()
    })
    if(v){
     const item=step(v.kind,v.target,v.by,v.entry)
     if(v.ms)item.duration=Number(v.ms)
     add(item)
    }
    return
   }
   case 'left':left=!left;break
   case 'right':right=!right;break
   case 'log':logOpen=!logOpen;break
   case 'expand':left=right=!(left||right);break
   case 'duration':{
    const input=$('[data-field=duration]')
    if(input){input.value=t;input.dispatchEvent(new Event('input',{bubbles:true}))}
    return
   }
   case 'wait':add(step('pause'));return
   case 'practice':practice=true;break
   case 'capture':
    pick=false
    if(usable()){practice=true;capturing=!capturing;break}
    if(browser){capturing=!capturing;break}
    if(useTab())return tabs.action('start','capture')
    return connect(true)
   case 'endPractice':practice=capturing=false;mode='Editor';pick=false;break
   case 'pick':if(!usable()&&!browser&&!await connect())return
    if(usable())practice=true
    privateMode=false;pick=!pick;break
   case 'open':return connect()
   case 'close':await disconnect();break
   case 'private':privateMode=!privateMode;capturing=pick=false;break
   case 'zoom':
    zoomed=!zoomed;paint()
    if(zoomed)centerBox(browser.frame?.focus?.box)
    browser.canvas.focus({preventScroll:true})
    return
   case 'text':return privateInput()
   case 'scroll':return browser.send({type:'scroll',direction:Number(t)})
   case 'key':
    if(t==='Enter'&&!confirm('Press Enter on this website? This may submit a form or change the account.'))return
    await browser.send({type:'key',key:t})
    if(t==='Tab'&&browser.frame?.focus&&browser.frame.focus.kind!=='Control')privateInput()
    return
   case 'up':return move(selected,selected-1)
   case 'down':return move(selected,selected+1)
   case 'remove':{
    const {scene,i,j}=lookup()
    if(scene.steps.length===1&&d.scenes.length===1)throw Error('Keep at least one step in the scenario.')
    change(()=>{
     if(scene.steps.length===1)d.scenes.splice(i,1)
     else scene.steps.splice(j,1)
     selected=Math.max(0,selected-1)
    })
    return
   }
   case 'undo':return travel(past,future)
   case 'redo':return travel(future,past)
   case 'save':await persist();return notify('Scenario saved · v'+version)
   case 'run':
    apply()
    mode='Editor';capturing=pick=false;paint()
    if(!browser&&useTab())return tabs.action('start','run')
    return rehearse('all')
   case 'video':
    apply()
    if(!tabs||!flatten(d).some(r=>r.item.action==='signIn'))validate()
    await persist();await disconnect();paint();return recordVideo()
   case 'setup':await persist();return setup()
   case 'cli':await persist();return setup('cli')
   case 'apply':apply();mode='Editor';break
   case 'validate':{
    apply()
    const {brand,...fields}=d
    readTabDraft(fields)
    notify('Scenario structure is valid. Targets are checked during execution.');break
   }
   case 'versions':return history()
   case 'clear':logs=logs.filter(e=>e.source!==surfaceKind());return showLog()
   case 'refresh':
    if(!usable())return browser?browser.send({type:'studio',op:'reset'}):connect()
    stage='start';input='';connected=false;break
   case 'one':case 'from':return rehearse(a)
  }
  paint()
 }
 on(root,'submit',async e=>{
  if(e.target.id!=='liveAction')return
  e.preventDefault()
  if(busy||scrolling)return
  busy=true
  try{await commitReview()}catch(error){notify(error.message)}
  finally{busy=false;updateLive()}
 })
 on(root,'pointermove',event=>{
  const ring=$('#pointerBox')
  if(!ring)return
  ring.hidden=true
  if(event.target!==browser?.canvas||busy||scrolling||review||event.pointerType==='touch')return
  const {x,y}=coordinates(event)
  const rect=browser.frame?.boxes?.find(([a,b,w,h])=>x>=a&&x<a+w&&y>=b&&y<b+h)
  if(!rect)return
  const [a,b,w,h]=rect
  const {width,height}=browser.canvas
  Object.assign(ring.style,{left:a/width*100+'%',top:b/height*100+'%',width:w/width*100+'%',height:h/height*100+'%'})
  ring.hidden=false
 })
 on(root,'pointerout',event=>{
  if(event.target===browser?.canvas&&$('#pointerBox'))$('#pointerBox').hidden=true
 })
 // Coalesce trackpad events while the last frame is in flight. Never
 // apply buffered movement to a new page or replay a click after scrolling.
 async function scrollSite(delta,point){
  if(!browser?.frame||busy||review)return
  wheel=Math.max(-810,Math.min(810,wheel+Math.round(delta)))
  if(scrolling||!wheel)return
  scrolling=true
  updateLive()
  const open=browser,epoch=open.frame.epoch
  try{
   while(wheel&&browser===open&&epoch===open.frame?.epoch){
    const distance=wheel
    wheel=0
    await open.send({type:'wheel',delta:distance,...point},epoch)
   }
  }catch(error){if(browser===open)notify(error.message)}
  finally{wheel=0;scrolling=false;updateLive()}
 }
 root.addEventListener('wheel',e=>{
  if(e.target!==browser?.canvas||!browser.frame?.editor||zoomed||e.ctrlKey||!e.deltaY)return
  e.preventDefault()
  void scrollSite(e.deltaY*(e.deltaMode===1?32:e.deltaMode===2?720:1),coordinates(e))
 },{passive:false,signal:sa})
 let swipe
 on(root,'touchstart',e=>{
  swipe=e.target===browser?.canvas&&browser.frame?.editor&&!zoomed&&e.touches.length===1?e.touches[0]:null
 })
 root.addEventListener('touchmove',e=>{
  if(!swipe||e.touches.length!==1||e.target!==browser?.canvas){swipe=null;return}
  const dy=swipe.clientY-e.touches[0].clientY
  if(Math.abs(dy)<6)return
  e.preventDefault()
  void scrollSite(dy*browser.canvas.width/browser.canvas.clientWidth,coordinates(swipe))
  swipe=e.touches[0]
 },{passive:false,signal:sa})
 on(root,'click',async e=>{
  const sample=e.target.closest('[data-sample],[data-heading]')
  if(waitingForRun&&e.target.closest('[data-ed=close]')){await disconnect();if(!sa.aborted)paint();return}
  if(busy||scrolling)return
  try{
   if(sample && (pick||sample.tagName!=='INPUT'))return record(sample)
   if(e.target===browser?.canvas){
    busy=true
    await hit(e)
    return
   }
   const button=e.target.closest('[data-ed]')
   if(!button)return
   if(review&&button.dataset.ed!=='cancelReview')clearReview()
   busy=true
   await action(...button.dataset.ed.split(':'))
  }catch(error){
   if($('#json'))$('.script .error').textContent=error.message
   else notify(error.message)
  }finally{busy=false;updateLive()}
 })
 on(root,'input',e=>{
  const el=e.target,k=el.dataset.field
  if(el.dataset.testText!==undefined){
   tabs.edit(Number(el.dataset.testText),el.value)
   el.removeAttribute('aria-invalid')
   return
  }
  if(el.id==='json'){
   code=el.value
   updateBar()
   $('.script .error').textContent=''
   const files=root.querySelector('.scriptFiles')
   clearTimeout(fileTimer)
   if(files)fileTimer=setTimeout(()=>{
    if(!files.isConnected||sa.aborted)return
    try{
     const draft=readEditable(JSON.parse(code))
     const gated=flatten(draft).some(r=>r.item.action==='signIn')
     if(gated===!!files.querySelector('[data-ed="file:cli"]'))files.outerHTML=fileActions(draft)
    }catch{/* Keep the text editable. Apply and export report validation errors. */}
   },200)
   return
  }
  if(!k||el.tagName==='SELECT')return
  const obj=['line','scene'].includes(k)?lookup().scene:['name','url',...effects].includes(k)?d:lookup().item
  const v=el.type==='checkbox'?el.checked:el.type==='number'?Number(el.value):el.value
  const wasSample=usable()
  change(()=>{obj[k==='scene'?'name':k]=v},false)
  if(k==='scene'&&root.querySelector('[data-scene-video]'))root.querySelector('[data-scene-video]').hidden=true
  if(k==='duration')$('#wait-time').textContent=Number.isInteger(v)&&v>0&&v<=600000?v/1000+' s':'Use 1–600000 ms'
  if(effects.includes(k)&&$('#effect-count'))$('#effect-count').textContent=effects.filter(key=>d[key]).length+' of '+effects.length+' on'
  if(k==='name')$('.editTop h2').textContent=v
  if(k==='url'&&(browser||wasSample!==usable())){
   if(browser)void disconnect()
   practice=preview
   capturing=pick=false
   const start=el.selectionStart,end=el.selectionEnd
   paint()
   $('.config details').open=true
   const url=$('[data-field=url]')
   url.focus({preventScroll:true})
   url.setSelectionRange(start,end)
  }
  if(['value','duration','scene'].includes(k))$('.outline').innerHTML=outline()
 })
 on(root,'change',e=>{
  const el=e.target,k=el.dataset.field
  if(el.matches('input[data-sample]')){
   if(!pick)try{record(el)}catch(err){notify(err.message)}
   return
  }
  if(el.tagName!=='SELECT'||!k)return
  if(code!==null){
   try{apply()}catch(err){$('.script .error').textContent=err.message;return}
  }
  if(k==='browser'){preferredBrowser=el.value;paint();$('[data-field=browser]').focus({preventScroll:true});return}
  if(k==='env'||k==='app'){
   const v=k==='env'?sites.find(s=>s.origin===el.value):sites.find(s=>s.name===el.value)
   if(!v||!v.origin){paint();return}
   const url=URL.parse(d.url)
   const next=v.origin==='forma'?location.origin+'/forma.html':v.origin+(k==='env'&&url?url.pathname:'/')
   if(confirm('Change the starting address to '+next+'? Review your steps before running.'))change(()=>{d.url=next})
   else paint()
  }else change(()=>{
    if(k==='action'&&el.value==='signIn')Object.assign(lookup().item,step('signIn'))
    else lookup().item[k]=el.value
  })
 })
 let drag=null
 on(root,'dragstart',e=>{
  const node=e.target.closest('.step')
  if(node){drag=Number(node.dataset.ed.split(':')[1]);e.dataTransfer.setData('text/plain',String(drag))}
 })
 on(root,'dragover',e=>{if(drag!==null&&e.target.closest('.step'))e.preventDefault()})
 on(root,'dragend',()=>{drag=null})
 on(root,'drop',e=>{
  const node=e.target.closest('.step')
  if(!node||drag===null)return
  e.preventDefault()
  try{move(drag,Number(node.dataset.ed.split(':')[1]))}catch(err){notify(err.message)}
  drag=null
 })
 function resize(el,width){
  const side=el.dataset.resize
  if(side==='log'){
   const height=Math.max(162,Math.min(width,$('.center').clientHeight-240))
   root.style.setProperty('--log',height+'px')
   el.setAttribute('aria-valuenow',Math.round(height))
   return
  }
  const other=$('.panes .panel.'+(side==='left'?'right':'left')).offsetWidth
  const size=Math.max(220,Math.min(width,$('.panes').clientWidth-other-350))
  root.style.setProperty('--'+side,size+'px')
  el.setAttribute('aria-valuenow',Math.round(size))
 }
 on(root,'pointerdown',e=>{
  const el=e.target
  if(!el.dataset.resize)return
  el.setPointerCapture(e.pointerId)
  if(el.dataset.resize==='log'){
   const start=e.clientY,h=$('.log').offsetHeight
   el.onpointermove=ev=>resize(el,h+start-ev.clientY)
   el.onlostpointercapture=()=>{el.onpointermove=null}
   return
  }
  const start=e.clientX,side=el.dataset.resize,w=$('.panes .panel.'+side).offsetWidth
  el.onpointermove=ev=>resize(el,w+(ev.clientX-start)*(side==='left'?1:-1))
  el.onlostpointercapture=()=>{el.onpointermove=null}
 })
 on(root,'keydown',e=>{
  const el=e.target
  if(e.key==='Escape'&&!busy&&(review||pick)){
   e.preventDefault()
   if(review){clearReview();browser.canvas.focus({preventScroll:true})}
   else{pick=false;paint()}
   return
  }
  if(el===browser?.canvas&&!zoomed&&!review&&browser.frame?.editor){
   const delta={ArrowDown:100,ArrowUp:-100,PageDown:680,PageUp:-680}[e.key]
   if(delta){e.preventDefault();void scrollSite(delta,{x:720,y:405});return}
  }
  if(el.dataset.resize==='log'){
   if(['ArrowUp','ArrowDown'].includes(e.key)){
    e.preventDefault()
    resize(el,$('.log').offsetHeight+(e.key==='ArrowUp'?20:-20))
   }
   return
  }
  if(!el.dataset.resize||!['ArrowLeft','ArrowRight'].includes(e.key))return
  e.preventDefault()
  const side=el.dataset.resize
  resize(el,$('.panes .panel.'+side).offsetWidth+(e.key==='ArrowRight'?20:-20)*(side==='left'?1:-1))
 })
 paint()
 on(window,'pagehide',()=>void disconnect())
 return {
  connect(){mode='Editor';paint();tabs.connect()},
  recordingReady:()=>library?.recordingReady(),
  saving:()=>!!pending,
  dirty:()=>dirty()||!!tabs?.dirty||!!pending,
  dispose(){clearTimeout(timer);controller.abort();void disconnect();root.className='';root.inert=false}
 }
}
