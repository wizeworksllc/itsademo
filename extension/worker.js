// Only routing metadata survives service-worker sleep. No page contents,
// form values, credentials or scenario steps go into extension storage.
importScripts('playback.js','movie.js')
// Keep independent of getManifest(). Chrome can load a new manifest while
// continuing to run the previous background script.
const recorderBuild='0.6.1'
const trusted=new Set(['https://studio.itsademo.app','http://127.0.0.1:4175'])
importScripts('devices.js')
let playing
const session=chrome.storage.session
const save=link=>session.set({link})
const popup=chrome.runtime.getURL('popup.html')
const send=(link,op,payload={})=>chrome.tabs.sendMessage(link.studio,
  {channel:'studio',id:link.id,op,...payload},{documentId:link.document})
const owns=(link,s)=>link.studio===s.tab.id && link.document===s.documentId
const target=url=>URL.parse(url)?.origin
const error=message=>({error:message})
async function active(){
  const [tab]=await chrome.tabs.query({active:true,lastFocusedWindow:true})
  return tab
}
async function badge(l,text){
  if(!l.tab)return
  await chrome.action.setBadgeBackgroundColor({tabId:l.tab,color:'#c92230'})
  await chrome.action.setBadgeText({tabId:l.tab,text})
}
async function detach(l){
  if(!l.tab)return
  await chrome.tabs.sendMessage(l.tab,{channel:'target',op:'detach',id:l.id},{frameId:0}).catch(()=>{})
  await badge(l,'').catch(()=>{})
}
async function end(l,reason){
  if(playing?.id===l.id){playing.cancelled=true;playing.movie?.close()}
  await session.remove('link')
  await detach(l)
  await send(l,'ended',{reason}).catch(()=>{})
}
async function status(l){
  if(l.state!=='ready')delete l.outcome
  if(!await send(l,'status',{state:l.state,count:l.count}))throw Error()
  await save(l)
  await badge(l,({recording:'REC',paused:'II',picking:'PICK',running:'RUN',
    ready:l.outcome?(l.outcome.problem?'!':'OK'):'ON'})[l.state]||'')
}
async function attach(l){
  const tab=await chrome.tabs.get(l.tab)
  if(target(tab.url)!==l.origin)throw Error()
  const [injected]=await chrome.scripting.executeScript({target:{tabId:l.tab},files:['capture.js']})
  l.page=injected.documentId
  const ok=await chrome.tabs.sendMessage(l.tab,{channel:'target',id:l.id,op:l.state,origin:l.origin},{documentId:l.page})
  if(!ok)throw Error()
  await status(l)
}
// The reviewed plan exists only in memory. Do not hold the control queue
// during execution: Stop and tab changes must be handled while a step waits.
async function replay(l,plan,run){
  const movie=run.movie
  const marks=[]
  let elapsed=0,started
  let recording=false
  let viewport
  async function checkFrame(){
    const next=await safeScreen(l)
    if(!next.width||!next.height)throw Error('Show the application tab before recording.')
    viewport??=next
    if(Math.abs(next.width/next.height/(viewport.width/viewport.height)-1)>0.005)
      throw Error('The tab changed shape. Keep the window size steady while recording and try again.')
  }
  const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))
  const check=()=>{
    if(playing!==run||run.cancelled)throw Error('Playback stopped.')
    movie?.check()
  }
  const current=async()=>{
    check()
    const tab=await chrome.tabs.get(l.tab).catch(()=>null)
    check()
    if(!tab||target(tab.url)!==l.origin||tab.pendingUrl&&target(tab.pendingUrl)!==l.origin)
      throw Error('The linked tab left this website.')
    return tab
  }
  const loaded=async()=>{
    const until=Date.now()+15000
    for(;;){
      const tab=await current()
      if(tab.status==='complete'&&!tab.pendingUrl)return
      if(Date.now()>=until)throw Error('The page did not finish loading.')
      await sleep(100)
    }
  }
  async function finishDropdown(documentId,token){
    // Commit only in the document that opened this picker. The displayed
    // labels are video pixels only, never included in the timing report.
    const finish=async commit=>{
      const [reply]=await chrome.scripting.executeScript({
        target:{tabId:l.tab,documentIds:[documentId]},args:[token,commit],
        func:(token,commit)=>{
          const picker=globalThis.itsaDemoPicker
          if(picker?.token===token)return picker.finish(commit)
          return {error:'The dropdown closed before selection.'}
        }
      })
      return reply?.result
    }
    try{
      check()
      for(let i=0;i<5;i++){
        await sleep(200)
        await current()
        if(movie)await checkFrame()
      }
      check()
    }catch(e){
      await finish(false).catch(()=>{})
      throw e
    }
    return finish(true)
  }
  const progress=async phase=>{
    check()
    run.index=index
    if(!await send(l,'progress',{phase,index,total:plan.steps.length}).catch(()=>false))
      throw Error('Workspace disconnected.')
    check()
  }
  async function hold(first){
    if(recording){
      await movie.pause()
      elapsed+=performance.now()-started
      recording=false
    }
    check()
    run.private=true
    if(first)await chrome.tabs.update(l.tab,{url:plan.url})
    await badge(l,'OFF')
    await progress('private')
    const until=Date.now()+600000
    while(run.private){
      await sleep(250)
      check()
      if(Date.now()>until)throw Error('Sign-in timed out. Start again when ready.')
      // Keep this in-memory plan alive. Do not inspect the sign-in page.
      await chrome.tabs.get(l.studio)
    }
    await loaded()
    await safeScreen(l)
    await badge(l,'RUN')
  }
  let index=plan.first,problem,issue
  try{
    await current()
    await chrome.tabs.update(l.tab,{active:true})
    if(plan.reset&&plan.steps[0].action!=='signIn'){
      await progress('opening')
      await current()
      await chrome.tabs.update(l.tab,{url:plan.url})
      await sleep(150)
      await loaded()
    }
    for(const [i,step] of plan.steps.entries()){
      index=plan.first+i
      if(step.action==='signIn'){
        await hold(plan.reset&&i===0)
        await progress('passed')
        continue
      }
      await progress('running')
      await loaded()
      if(movie){
        await checkFrame()
        check()
        if(!recording){
          await movie.start(viewport,startupStage=>{
            // Keep startup independent of the status channel. Never forward
            // Chrome errors, stream IDs or anything from the recorded page.
            void send(l,'progress',{phase:'starting',startupStage,index,total:plan.steps.length}).catch(()=>{})
          })
          started=performance.now()
          recording=true
          await progress('capturing')
          await badge(l,'VID')
          await sleep(650)
          await current()
          await checkFrame()
        }
        check()
      }
      const mark=()=>Math.round(elapsed+performance.now()-started)
      if(movie)marks.push({at:mark()})
      if(step.action==='pause'){
        const end=Date.now()+step.duration
        while(Date.now()<end){
          await sleep(Math.min(250,end-Date.now()))
          await current()
          if(movie)await checkFrame()
        }
      }else if(step.action!=='wide'){
        const deadline=Date.now()+5500
        for(;;){
          await loaded()
          if(movie)await checkFrame()
          check()
          const [response]=await chrome.scripting.executeScript({
            target:{tabId:l.tab},func:applyInTab,args:[l.origin,step,!!(movie&&plan.cloud),!!plan.unattended]
          })
          const at=movie?mark():0
          const result=response?.result?.picker
            ?await finishDropdown(response.documentId,response.result.picker)
            :response?.result
          check()
          if(result?.error)throw Error(result.error)
          if(result?.ok){
            // A select marker belongs at menu opening, before the choice changes.
            if(movie)marks[marks.length-1]={at,box:result.box}
            break
          }
          // Retry only a target lookup which explicitly did not act.
          if(!result?.waiting)throw Error('Action outcome unknown. Check the tab before retrying.')
          if(Date.now()>=deadline)throw Error('Target or option missing, covered or disabled.')
          await sleep(120)
        }
        await sleep(movie?650:step.action==='click'?220:80)
        await loaded()
      }
      if(movie)await checkFrame()
      await progress('passed')
    }
    if(movie){
      if(recording){
        await sleep(850)
        await loaded()
        await checkFrame()
      }
      check()
      await movie.finish(plan.cloud?{...plan.cloud,marks,studio:l.studio,document:l.document,link:l.id}:null)
    }
  }catch(e){
    movie?.close()
    if(!run.cancelled&&e instanceof RecorderStartError)issue=e.issue
    problem=run.cancelled?'Playback stopped.':e.message
    if(!/^(Playback|The |Target |This |Sensitive |Sign-in |More than |Links |Invalid |Action outcome |Workspace )/.test(problem))
      problem='Playback interrupted. Check the tab before retrying.'
  }finally{
    await handle(async link=>{
      if(playing!==run)return
      playing=null
      if(link?.id!==l.id||link.state!=='running')return
      link.state='ready'
      link.outcome={index,problem,issue,video:!!movie}
      await send(link,'result',link.outcome)
      await status(link)
    })
  }
}

async function route(m,s,l){
  const fromPopup=s.url===popup
  const u=URL.parse(s.url)
  const fromStudio=s.tab&&s.frameId===0&&trusted.has(u?.origin)&&u.pathname==='/workspace'
  if(fromStudio&&m.op==='pair'){
    if(l&&!owns(l,s))return error('Finish the capture in the other Workspace tab first.')
    const site=URL.parse(m.origin)
    if(!site||site.origin!==m.origin||trusted.has(site.origin)||!['https:','http:'].includes(site.protocol)||
        (site.protocol==='http:'&&!['localhost','127.0.0.1','[::1]'].includes(site.hostname))||
        typeof m.name!=='string'||typeof m.id!=='string'||m.id.length!==36)
      return error('Use an HTTPS website or local development address outside Workspace.')
    if(l)await end(l,'Connected to a new scenario.')
    await status({id:m.id,studio:s.tab.id,document:s.documentId,origin:site.origin,
      name:m.name.slice(0,90),state:'waiting',count:0})
    return {}
  }
  if(fromPopup&&m.op==='view'){
    if(!l)return {}
    const tab=await active()
    return {link:{id:l.id,name:l.name,origin:l.origin,state:l.state,count:l.count,outcome:l.outcome,index:playing?.index,total:playing?.total,
      private:!!playing?.private,video:!!playing?.movie,
      here:tab?.id===l.tab,match:target(tab?.url)===l.origin,studio:tab?.id===l.studio}}
  }
  if(!l||m.id!==l.id)return error('Open the scenario again in Workspace.')
  if(m.op==='step'){
    if(s.tab?.id!==l.tab||s.frameId!==0||s.documentId!==l.page||target(s.url)!==l.origin||
        !['recording','picking'].includes(l.state))return
    const {action,by,value,input}=m.step||{}
    if(!['click','select','type','assert'].includes(action)||!['css','testId'].includes(by)||
       typeof value!=='string'||!value.length||value.length>512||typeof input!=='string'||
       input.length>256||(action!=='select'&&input))return
    if(!await send(l,'step',{step:{action,by,value,input}}))throw Error()
    l.count++
    if(l.count>=100)return end(l,'Review your 100 captured steps.')
    if(l.state==='picking'){
      l.state='paused'
      await detach(l)
    }
    await status(l)
    return {}
  }
  if(!fromPopup&&!(fromStudio&&owns(l,s)))return
  if(m.op==='continue'&&fromPopup&&playing?.private&&playing.id===l.id){
    const tab=await active()
    if(tab?.id!==l.tab||target(tab.url)!==l.origin||tab.status!=='complete'||tab.pendingUrl)
      return error('Return to the original site in the linked tab and wait for it to load.')
    try{await safeScreen(l)}catch{return error('Finish signing in and close any sign-in prompts first. Capture remains off.')}
    playing.private=false
  }else if(m.op==='cancel'&&l.state==='running'){
    if(playing?.id===l.id){playing.cancelled=true;playing.movie?.close()}
    else await end(l,'Playback was interrupted. Reconnect this tab.')
  }else if(m.op==='stop'){
    await end(l,'Capture stopped.')
    if(fromPopup)await chrome.tabs.update(l.studio,{active:true})
  }else if(m.op==='focus'&&l.tab){
    await chrome.tabs.update(l.tab,{active:true})
    return {}
  }else if(l.state==='running')return error('Stop playback first.')
  else if(m.op==='play'&&fromStudio){
    if(!l.tab||l.state!=='ready'||playing||!validPlan(m.plan,l.origin))
      return error('Check the linked tab and scenario steps before running.')
    await detach(l)
    l.state='running'
    await status(l)
    playing={id:l.id,total:m.plan.steps.length,cancelled:false,movie:m.plan.video?createMovie(l.tab,!!m.plan.cloud):null}
    void replay(l,m.plan,playing)
  }else if(m.op==='link'&&fromPopup&&l.state==='waiting'){
    const tab=await active()
    if(!tab||target(tab.url)!==l.origin)return error('Choose the application tab.')
    l.tab=tab.id
    l.state='ready'
    await status(l)
    await chrome.tabs.update(l.studio,{active:true})
  }else if(m.op==='review'&&l.tab&&['recording','paused','picking'].includes(l.state)){
    await detach(l)
    l.state='review'
    await status(l)
    if(fromPopup)await chrome.tabs.update(l.studio,{active:true})
  }else if(m.op==='accept'&&fromStudio&&l.state==='review'){
    l.count=0
    l.state='ready'
    await status(l)
  }else if(m.op==='studio'&&fromPopup){
    await chrome.tabs.update(l.studio,{active:true})
  }else if(m.op==='pause'&&l.tab&&['recording','picking'].includes(l.state)){
    l.state='paused'
    await detach(l)
    await status(l)
  }else if((fromPopup&&['start','pick'].includes(m.op)&&l.state!=='review')||(m.op==='resume'&&l.tab&&l.state==='paused')){
    if(fromPopup){
      const tab=await active()
      if(!tab||target(tab.url)!==l.origin||(l.tab&&l.tab!==tab.id))return error('Switch to the selected application tab.')
      l.tab=tab.id
    }
    l.state=m.op==='pick'?'picking':'recording'
    await attach(l)
  }
  return {}
}

// Serialize navigation, controls and captured events, including a click that
// immediately navigates away. A different origin always ends the session.
let queue=Promise.resolve()
function handle(fn){
  return queue=queue.then(async()=>{
    const {link}=await session.get('link')
    try{return await fn(link)}catch{
      if(link)await end(link,'The tab changed or access ended.').catch(()=>{})
      return error('Could not connect. Reload Workspace and choose the site again.')
    }
  }).catch(()=>error('The extension is unavailable.'))
}
// Only browser-managed installs can obtain executable updates from the
// browser. Never accept an update URL or extension files from a page.
async function maintenanceMode(){
  try{
    const self=await chrome.management.getSelf()
    if(self.installType==='normal'&&chrome.runtime.requestUpdateCheck)return 'store'
    if(self.installType==='development')return 'folder'
  }catch{}
  return 'reload'
}
async function maintain(action,link){
  if(link||playing)return error('Finish recording or capturing steps and disconnect the linked tab first.')
  // Review tabs own the video and may still be uploading after playback.
  const tabs=await chrome.runtime.getContexts({contextTypes:['TAB']})
  if(tabs.some(t=>t.documentUrl?.startsWith(chrome.runtime.getURL('review.html'))))
    return error('Finish your upload or save the video, then close the recorder review tab first.')
  if(action==='update'){
    if(await maintenanceMode()!=='store')return error('Use the update instructions for this installation.')
    const result=await chrome.runtime.requestUpdateCheck()
    if(result.status==='throttled')return error('The browser is limiting update checks. Try again later.')
    if(result.status!=='update_available')return error('The browser hasn’t offered this update yet. Try again later.')
  }else if(action!=='reload')return error('Unknown recorder action.')
  return {reloading:true}
}
chrome.runtime.onMessage.addListener((m,s,respond)=>{
  if(s.id!==chrome.runtime.id)return
  if(m.channel==='recorder-status'||m.channel==='recorder-maintain'){
    const url=URL.parse(s.url)
    if(!s.tab||s.frameId!==0||!trusted.has(url?.origin)||url.pathname!=='/workspace')return
    if(m.channel==='recorder-maintain'){
      // Hold the control queue until reload so a new link can't race the check.
      handle(async link=>{
        const result=await maintain(m.action,link).catch(()=>error('Couldn’t check the recorder. Try again or use Manage extensions.'))
        if(!result.reloading)return result
        respond(result)
        await new Promise(resolve=>setTimeout(resolve,200))
        chrome.runtime.reload()
      }).then(result=>{if(result)respond(result)})
      return true
    }
    const running={worker:recorderBuild,installed:chrome.runtime.getManifest().version}
    // An unpacked folder may already have been replaced on disk.
    const files=fetch(chrome.runtime.getURL('manifest.json'),{cache:'no-store',signal:AbortSignal.timeout(2000)})
      .then(r=>r.json()).then(data=>data.version).catch(()=>undefined)
    Promise.all([files,maintenanceMode()]).then(([files,maintenance])=>respond({...running,files,maintenance}))
    return true
  }
  if(m.channel==='browser-device')return
  if(m.channel==='tab-upload'){
    if(!s.url?.startsWith(chrome.runtime.getURL('review.html#'))||s.frameId!==0)return
    session.get('link').then(async({link})=>{
      // A short clip can finish hashing before the review tab has returned
      // its finish acknowledgement and the worker has restored the link.
      for(let n=0;m.action==='begin'&&link?.id===m.id&&link.state==='running'&&n<100;n++){
        await new Promise(resolve=>setTimeout(resolve,50))
        link=(await session.get('link')).link
      }
      if(!link||link.id!==m.id||link.state!=='ready')return
      const result=await chrome.tabs.sendMessage(link.studio,m,{documentId:link.document})
      if(m.action==='return'&&result?.ok){
        const tab=await chrome.tabs.update(link.studio,{active:true})
        await chrome.windows.update(tab.windowId,{focused:true})
      }
      return result
    }).then(respond,()=>respond(null))
    return true
  }
  handle(l=>route(m,s,l)).then(respond)
  return true
})
chrome.tabs.onRemoved.addListener(id=>handle(l=>{
  if(l&&(l.tab===id||l.studio===id))return end(l,'Tab closed.')
}))
chrome.tabs.onUpdated.addListener((id,change,tab)=>{
  if(!change.status&&!change.url)return
  handle(async l=>{
    if(!l)return
    if(l.studio===id&&change.status){
      // Back from a review link can report loading without replacing the
      // Workspace document. Only keep an idle link if its exact bridge replies.
      if(l.state==='ready'&&await send(l,'linked').catch(()=>false))return
      if(change.status==='loading'||l.state==='ready')return end(l,'Workspace reloaded.')
      return
    }
    if(l.tab!==id)return
    if(playing?.id===l.id&&playing.private)return
    if(change.url&&target(change.url)!==l.origin)return end(l,'You left the selected website.')
    if(change.status==='complete'){
      if(target(tab.url)!==l.origin)return end(l,'Website access ended.')
      if(['recording','picking'].includes(l.state))await attach(l)
    }
  })
})
