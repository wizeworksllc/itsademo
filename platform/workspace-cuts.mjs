import { setupAssembly } from './assembly.mjs'
import { setupMasks } from './masks.mjs'
import { connectMedia } from './record.mjs'
import { checkReport,offsets } from './evidence.mjs'
import { lengthOf,maxClips } from './cut-plan.mjs'
import { icon } from './ui.mjs'
import { watchAccess } from './watch-access.mjs'

const $=id=>document.getElementById(id)
const label=record=>(record.take?'Recording':'Assembly')+' · '+new Date(record.updated).toLocaleString(undefined,
  {month:'short',day:'numeric',hour:'numeric',minute:'2-digit',second:'2-digit'})+' · '+record.seconds.toFixed(1)+'s · '+(record.shared?'Public · Link only':'Private')
const clock=seconds=>Math.floor(seconds/60)+':'+String(Math.floor(seconds%60)).padStart(2,'0')

// Only the mask coordinates leave the tab. The worker reads the verified
// original and returns a transient, flattened video to this review session.
function privateCopy(post) {
  const plans=new Map(),result=document.createElement('dialog')
  result.id='masked-result'
  result.setAttribute('aria-labelledby','masked-title')
  result.innerHTML=`<h2 id="masked-title">Masked copy</h2>
    <p role="status"></p>
    <video controls playsinline hidden aria-label="Silent masked copy"></video>
    <div><button class="btn secondary">Cancel</button>
      <a class="btn primary" hidden download>Save masked MP4</a></div>`
  document.body.append(result)
  const video=result.querySelector('video'),link=result.querySelector('a')
  const back=result.querySelector('button'),status=result.querySelector('p')
  let controller,url
  back.onclick=()=>result.close()
  result.onclose=()=>{
    controller?.abort()
    video.pause()
    video.removeAttribute('src')
    video.load()
    link.removeAttribute('href')
    if (url) URL.revokeObjectURL(url)
    url=null
  }
  const edit=setupMasks({canLeave:()=>true,copy:{
    inspect:(id,checksum,signal)=>post('assembly/mask-info',{id,checksum},signal),
    async render(id,plan) {
      const task=controller=new AbortController()
      const current=()=>result.open && task===controller
      status.textContent='Creating a silent copy. Keep this tab open.'
      back.textContent='Cancel'
      video.hidden=link.hidden=true
      result.showModal()
      try {
        const blob=await post('assembly/mask',{id,checksum:plan.sha256,plan},
          AbortSignal.any([task.signal,AbortSignal.timeout(305000)]),true)
        if (!current()) return
        if (blob.type!=='video/mp4' || blob.size<=8) throw Error('Could not verify the masked video.')
        url=URL.createObjectURL(blob)
        video.onloadeddata=()=>{
          if (!current()) return
          status.textContent='Check that the masks cover every private detail. This copy has no audio. Your original is unchanged.'
          link.href=url
          link.download='masked-'+id.slice(0,8)+'.mp4'
          link.hidden=false
        }
        video.onerror=()=>{
          if (!current()) return
          status.textContent='Unable to play the masked copy. Try again.'
          video.hidden=link.hidden=true
        }
        video.hidden=false
        video.src=url
      } catch (error) {
        if (current()) status.textContent=error.name==='TimeoutError'?'Masking timed out. Try a shorter video.':error.message
      } finally {if (current()) back.textContent='Edit masks'}
    }
  }})
  return (record,report,movie)=>{
    const take=record.id
    if (!plans.has(take)) plans.set(take,{runs:[{take}]})
    return edit({take,version:plans.get(take),report,movie})
  }
}

function markers(report) {
  if (report.kind==='assembly') {
    let frame=0
    return report.clips.map(c=>{
      const at=frame/30
      frame+=lengthOf(c)
      return {at,name:c.title}
    })
  }
  if (report.kind==='imported' && report.tabTiming) {
    const verbs={click:'Click',type:'Enter text',select:'Select',hover:'Hover',assert:'Verify',focus:'Zoom in',highlight:'Highlight',wide:'Zoom out',pause:'Wait'}
    const seek=ms=>Math.min(ms/1000,(report.frames-1)/report.fps)
    let index=0
    return report.tabTiming.flatMap(({name,steps},i)=>[
      {at:i?seek(steps[0].at):0,name:name||'Scene '+(i+1),scene:true},
      ...steps.map(({action,at})=>({at:seek(at),name:++index+'. '+verbs[action],step:true}))
    ])
  }
  // Legacy extension recordings and ordinary MP4s have no step timeline.
  if (report.kind!=='run') return []
  const starts=report.sceneTiming?.starts
  const times=offsets(report,report.output.seconds)
  const scenes=[]
  report.steps.forEach((step,i)=>{
    if (step.step!==1) return
    const frame=starts?.[scenes.length]
    scenes.push({at:Number.isInteger(frame)?frame/30:times[i]??0,name:step.scene})
  })
  return scenes
}

export async function workspaceCuts({space,project,flush,leave,route,jobId,projectDraft,closed}) {
  const css=document.createElement('link')
  css.rel='stylesheet'
  css.href='/workspace-cuts.css'
  document.head.append(css)
  const assemble=$('assemble'),review=document.querySelector('.review-link'),status=$('cut-save')
  const items=new Map(),entry={}
  const media=(id,action='movie')=>'/v1/media/'+encodeURIComponent(space)+'/'+encodeURIComponent(project)+'/'+encodeURIComponent(id)+'/'+encodeURIComponent(action)
  async function post(path,data={},signal,binary=false) {
    const res=await fetch('/v1/'+path,{method:'POST',headers:{'Content-Type':'application/json','X-Itsademo':'preview',
      'X-Workspace':space,'X-Project':project},body:JSON.stringify(data),signal:signal??AbortSignal.timeout(120000)})
    if (res.status===401) leave()
    if (!res.ok) throw Error((await res.json()).error || 'Could not open the recording.')
    return binary?res.blob():res.json()
  }
  connectMedia(post,items,media)
  const masks=privateCopy(post)
  let version,records,desired,stored,pending,timer,busy=false
  const dirty=()=>desired!==stored
  const snapshot=()=>JSON.stringify({clips:entry.assembly,mix:entry.mix,captions:entry.subtitles,follow:entry.follow})
  async function load() {
    const data=await post('assembly/library')
    records=[...data.sources,...data.exports].sort((a,b)=>b.updated-a.updated)
    items.clear()
    for (const record of data.sources) {
      items.set(record.take,{record,label:label(record),version:{},run:{status:'complete',take:record.take,
        video:record.checksum,at:record.updated}})
    }
    if (!dirty() && !pending) {
      version=data.version
      entry.assembly=data.plan.clips
      entry.mix=data.plan.mix
      entry.subtitles=data.plan.captions
      entry.follow=data.plan.follow
      stored=desired=snapshot()
    }
  }
  function save() {
    desired=snapshot()
    clearTimeout(timer)
    timer=setTimeout(sync,350)
    return true
  }
  function sync() {
    clearTimeout(timer)
    if (closed()) return Promise.resolve(false)
    if (pending) return pending
    pending=(async()=>{
      try {
        delete status.dataset.failed
        while (!closed() && dirty()) {
          const text=desired
          status.textContent='Saving…'
          const result=await post('assembly/save',{version,plan:JSON.parse(text)})
          version=result.version
          stored=text
        }
        status.textContent='Saved in workspace'
        return true
      } catch (error) {
        status.dataset.failed=''
        status.textContent='Unsaved · '+error.message
        const retry=document.createElement('button')
        retry.textContent='Retry'
        retry.onclick=sync
        const discard=document.createElement('button')
        discard.textContent='Reload saved assembly'
        discard.onclick=()=>{
          if (!pending && confirm('Discard unsaved assembly edits and reload the workspace copy?')) {
            desired=stored
            location.reload()
          }
        }
        status.append(retry,discard)
        return false
      }
    })().finally(()=>{pending=null})
    return pending
  }
  window.addEventListener('beforeunload',event=>{
    if (!closed() && dirty()) {event.preventDefault();event.returnValue=true}
  })
  const recorder={workspace:true,running:()=>busy,async assemble() {
    if (busy) throw Error('A video is already being created.')
    busy=true
    $('assembly').inert=true
    try {
      if (!await sync() || !await flush()) throw Error('Save your edits before creating a video.')
      status.textContent='Starting export…'
      try {await post('assembly/create',{version,request:crypto.randomUUID()})}
      catch (error) {status.textContent='Saved in workspace';throw error}
      location.assign('/')
    } finally {
      busy=false
      $('assembly').inert=false
    }
  }}
  const tools=setupAssembly({entry:()=>entry,projectDraft,save,recorder,listTakes:()=>[...items.values()]})
  const panel=document.createElement('dialog')
  panel.id='project-review'
  panel.setAttribute('aria-labelledby','review-title')
  panel.innerHTML=`<div class="review-top"><h2 id="review-title">Review video</h2>
    <select id="review-pick" aria-label="Project videos"></select>
    <button class="close" aria-label="Close review">${icon('close')}</button></div>
    <p id="review-state" role="status"></p>
    <div class="review-body" hidden><video id="review-video" controls playsinline aria-label="Workspace video"></video>
      <div class="moments"></div></div>
    <section id="sharing" hidden aria-label="Recording visibility"></section>
    <footer hidden><span id="review-details"></span>
      <button class="btn secondary" id="take-report">Report</button>
      <a class="btn secondary" id="take-download" download>Save original</a>
      <button class="btn secondary" id="take-mask">Privacy masks</button>
      <button class="btn primary" id="take-add">Add to assembly</button></footer>`
  document.body.append(panel)
  const pick=$('review-pick'),video=$('review-video'),message=$('review-state')
  const access=watchAccess($('sharing'),post,(id,shared)=>{
    const record=records.find(item=>item.id===id)
    record.shared=shared
    pick.selectedOptions[0].textContent=label(record)
  })
  let ticket=0
  const projectHash='#'+space+'/'+project
  function notice(text) {
    message.textContent=text
    message.hidden=!text
    panel.querySelector('.review-body').hidden=panel.querySelector('footer').hidden=!!text
  }
  function release() {
    access.close()
    ticket++
    video.pause()
    video.removeAttribute('src')
    video.load()
    video.ontimeupdate=null
  }
  async function show(record) {
    release()
    const current=ticket
    if (!record) return notice(records.length?'This recording is unavailable. Choose another video.':'Save a recording in this workspace to review it here.')
    history.replaceState(null,'',projectHash+'/review/'+record.id)
    notice('Checking recording…')
    try {
      const report=checkReport(await post('jobs/'+record.id+'/report'))
      if (current!==ticket) return
      if (report.output.sha256!==record.checksum) throw Error('The video and report do not match.')
      const points=markers(report)
      const group=panel.querySelector('.moments')
      group.hidden=!points.length
      const heading=document.createElement('b')
      heading.textContent=report.tabTiming?'Scenes and steps':record.take?'Scenes':'Chapters'
      const buttons=points.map(({at,name,scene,step})=>{
        const button=document.createElement('button'),time=document.createElement('time')
        if (scene) button.className='scene-jump'
        if (step) button.className='step-jump'
        time.textContent=clock(at)+(step?'.'+Math.floor(at*10)%10:'')
        button.append(time,name)
        button.onclick=()=>{video.currentTime=at}
        return button
      })
      group.replaceChildren(heading,...buttons)
      video.ontimeupdate=()=>{
        const index=points.findLastIndex(point=>point.at<=video.currentTime+.01)
        buttons.forEach((button,i)=>button.setAttribute('aria-current',String(i===index)))
      }
      video.onerror=()=>{if (current===ticket) notice('Playback unavailable. Reopen the recording to retry.')}
      video.src=media(record.id)
      access.show(record.id)
      $('take-mask').onclick=()=>masks(record,report,video)
      $('take-download').href=media(record.id,'download')
      $('take-report').onclick=()=>{
        const a=document.createElement('a')
        a.href=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}))
        a.download='recording-'+record.id.slice(0,8)+'.run.json'
        a.click()
        setTimeout(()=>URL.revokeObjectURL(a.href),30000)
      }
      $('review-details').textContent=record.take?'Revision '+record.revision.slice(0,12):report.frames+' frames · 30 fps'
      $('take-add').hidden=!record.take
      $('take-add').disabled=entry.assembly.length>=maxClips
      $('take-add').onclick=()=>{panel.close();tools.open(null,record.take)}
      notice('')
    } catch (error) {if (current===ticket) notice(error.message)}
  }
  panel.querySelector('.close').onclick=()=>panel.close()
  panel.onclose=()=>{
    release()
    history.replaceState(null,'',projectHash)
  }
  pick.onchange=()=>show(records.find(r=>r.id===pick.value))
  async function open(mode,id) {
    if (busy || !await flush() || (dirty() && !await sync())) return
    busy=true
    try {
      await load()
      if (mode==='assemble') return tools.open()
      pick.replaceChildren(...records.map(r=>new Option(label(r),r.id)))
      pick.hidden=!records.length
      if (id) pick.value=id
      panel.showModal()
      await show(records.find(r=>r.id===pick.value))
    } catch (error) {$('status').textContent=error.message}
    finally {busy=false}
  }
  $('assembly').addEventListener('cancel',event=>{if (dirty() || busy) event.preventDefault()})
  $('assembly').querySelector('.close').onclick=async()=>{if (!busy && await sync()) $('assembly').close()}
  $('cut-record').textContent='Go to workspace'
  assemble.hidden=review.hidden=false
  assemble.onclick=()=>open('assemble')
  review.onclick=event=>{event.preventDefault();open('review')}
  if (route) await open(route,jobId)
}
