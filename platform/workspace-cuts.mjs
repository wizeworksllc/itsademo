import { setupAssembly } from './assembly.mjs'
import { setupMasks } from './masks.mjs'
import { connectMedia,importImage,loadImages } from './record.mjs'
import { icon } from './ui.mjs'
import { useWorkspaceBrands } from './brand-kit.mjs'

const $=id=>document.getElementById(id)
const label=record=>(record.take?'Recording':'Assembly')+' · '+new Date(record.updated).toLocaleString(undefined,
  {month:'short',day:'numeric',hour:'numeric',minute:'2-digit',second:'2-digit'})+' · '+record.seconds.toFixed(1)+'s · '+(record.shared?'Public · Link only':'Private')

// Only the mask coordinates leave the tab. The worker reads the verified
// original and returns a transient, flattened video to this review session.
function privateCopy(post,present) {
  const plans=new Map(),result=document.createElement('dialog')
  result.id='masked-result'
  result.setAttribute('aria-labelledby','masked-title')
  result.innerHTML=`<h2 id="masked-title">Masked copy</h2>
    <p role="status"></p>
    <video controls playsinline hidden aria-label="Silent masked copy"></video>
    <label hidden>Check mask boundaries<select aria-label="Check mask boundaries"></select></label>
    <div><button class="btn secondary">Cancel</button>
      <a class="btn primary" hidden download>Save masked MP4</a></div>`
  document.body.append(result)
  const video=result.querySelector('video'),link=result.querySelector('a')
  const back=result.querySelector('button'),status=result.querySelector('p')
  const boundaries=result.querySelector('select')
  boundaries.onchange=()=>{
    if(!boundaries.value)return
    video.pause()
    video.currentTime=(Number(boundaries.value)+.5)/30
  }
  let controller,url
  back.onclick=()=>result.close()
  result.onclose=()=>{
    boundaries.parentElement.hidden=true
    boundaries.replaceChildren()
    controller?.abort()
    video.pause()
    video.removeAttribute('src')
    video.load()
    link.removeAttribute('href')
    if (url) URL.revokeObjectURL(url)
    url=null
  }
  const edit=setupMasks({present,canLeave:()=>true,copy:{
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
          boundaries.replaceChildren(new Option('Jump to a frame',''),...plan.ranges.flatMap(({first,last},i)=>[
            new Option('Mask '+(i+1)+' · Start · frame '+first,String(first)),
            new Option('Mask '+(i+1)+' · End · frame '+last,String(last))]))
          boundaries.parentElement.hidden=false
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


export function workspaceCuts({space,leave,closed,afterExport,present}) {
  let cutId='',draft,project
  const status=$('cut-save')
  const items=new Map(),entry={}
  const media=(id,action='movie')=>'/v1/media/'+encodeURIComponent(space)+'/'+encodeURIComponent(project)+'/'+encodeURIComponent(id)+'/'+encodeURIComponent(action)
  async function post(path,data={},signal,binary=false) {
    const upload=data instanceof ArrayBuffer
    const res=await fetch('/v1/'+path,{method:'POST',headers:{'Content-Type':upload?'application/octet-stream':'application/json','X-Itsademo':'preview',
      'X-Workspace':space,'X-Project':project},body:upload?data:JSON.stringify(data),signal:signal??AbortSignal.timeout(120000)})
    if (res.status===401) leave()
    if (!res.ok) throw Error((await res.json()).error || 'Could not open the recording.')
    return binary?res.blob():res.json()
  }
  connectMedia(post,items,media)
  {
    const scroll=$('seq-scroll'),group=document.createElement('div')
    group.className='track-group'
    scroll.before(group)
    group.innerHTML='<div id="track-labels" aria-label="Timeline tracks"></div>'
    group.append(scroll)
    const add=document.createElement('div')
    add.className='track-actions'
    add.innerHTML='<strong>Timeline</strong>'
    const help=document.createElement('small')
    help.textContent='Images and audio you add are uploaded to this workspace.'
    help.id='track-upload'
    for(const [name,tab,tool] of [['Image','ann-tab','ann-image'],['Overlay','ann-tab'],['Caption','cap-tab','cap-add'],['Voiceover','mix-tab','mix-voice-add'],['Music','mix-tab','mix-music-add']]){
      const button=document.createElement('button')
      button.innerHTML=icon('plus')+name
      if(tool&&tool!=='cap-add')button.setAttribute('aria-describedby','track-upload')
      button.onclick=()=>{
        $(tab).click()
        if(tool)$(tool).click()
        if(matchMedia('(max-width:900px)').matches)$(tab).scrollIntoView({block:'center'})
      }
      add.append(button)
    }
    group.before(add)
    group.after(help)
  }
  const masks=privateCopy(post,present)
  let version,records,desired,stored,pending,timer,busy=false
  const dirty=()=>desired!==stored
  const snapshot=()=>JSON.stringify({clips:entry.assembly,mix:entry.mix,captions:entry.subtitles,follow:entry.follow})
  async function load() {
    const data=await post('assembly/library',{cutId})
    await loadImages(data.plan.clips)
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
          const result=await post('assembly/save',{version,cutId,plan:JSON.parse(text)})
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
  const recorder={workspace:true,importImage,running:()=>busy,async assemble() {
    if (busy) throw Error('A video is already being created.')
    busy=true
    $('assembly').inert=true
    try {
      if (!await sync()) throw Error('Save your edits before creating a video.')
      status.textContent='Starting export…'
      try {await post('assembly/create',{version,cutId,request:crypto.randomUUID()})}
      catch (error) {status.textContent='Saved in workspace';throw error}
      afterExport()
    } finally {
      busy=false
      $('assembly').inert=false
    }
  }}
  const tools=setupAssembly({present,entry:()=>entry,projectDraft:()=>structuredClone(draft),save,recorder,listTakes:()=>[...items.values()]})
  const dialog=$('assembly'),back=dialog.querySelector('.close')
  back.lastChild.textContent=' Back'
  $('cut-render').firstChild.textContent='Export video '
  $('cut-record').textContent='Back to Workspace'
  $('cut-record').onclick=()=>back.click()
  dialog.addEventListener('cancel',e=>{
    e.preventDefault()
    back.click()
  })
  async function close(){
    if(busy)return false
    if(!dialog.open)return true
    if(!await sync()||dirty()||busy)return false
    dialog.close()
    return true
  }
  back.onclick=close
  return {
    close,
    mask(job,report,video){
      if(busy||dirty()||pending)throw Error('Finish saving the video before masking.')
      project=job.project
      return masks(job,report,video)
    },
    async edit(job,scenario,active){
      if(busy||dialog.open||dirty()||pending)throw Error('Finish saving the current video first.')
      busy=true
      try{
        project=job.project
        useWorkspaceBrands(id=>post('brands/open',{id}))
        cutId=job.assembled?job.editSource:job.id||''
        draft=scenario
        await load()
        if(!active())return
        const source=records.find(r=>r.id===cutId)
        if(cutId&&!source?.take)throw Error('This recording is no longer available.')
        $('assembly-heading').textContent='Edit video · '+draft.name
        tools.open(null,entry.assembly.length?null:source?.take)
      }finally{busy=false}
    }
  }
}
