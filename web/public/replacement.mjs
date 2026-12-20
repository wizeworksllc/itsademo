import { lengthOf,replaceFootage,sourceLength } from './cut-plan.mjs'
import { icon } from './ui.mjs'
import { movieURL } from './evidence.mjs'
import { setupReplacementTiming } from './replacement-timing.mjs'

const $=id=>document.getElementById('swap-'+id)
const modal=document.getElementById('swap')
const before=$('old'),after=$('new')
const duration=n=>(n/30).toFixed(2)+' s'
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v))
const frameLabel=n=>'Frame '+n

export function setupReplacement({items,name,readSource,importFile,commit,kit}) {
  let clip,prior,isFirst,controller,url,loaded,options,ranges,raf,proposed
  const timing=setupReplacementTiming({kit,stop,update})
  const error=message=>{
    $('error').hidden=!message
    $('error').textContent=message || ''
  }
  $('to-time').onclick=()=>{
    $('range').focus({preventScroll:true})
    modal.querySelector('.swap-range').scrollIntoView({block:'center'})
  }
  $('to-source').onclick=()=>{
    $('scrub').focus({preventScroll:true})
    modal.querySelector('.swap-compare').scrollIntoView({block:'center'})
  }
  function stop() {
    cancelAnimationFrame(raf)
    after.pause()
    $('play').innerHTML=icon('play')+' Play range'
  }
  function clear(video) {
    video.removeAttribute('src')
    video.load()
    video.hidden=true
  }
  function reset() {
    timing.reset()
    controller?.abort()
    controller=loaded=proposed=null
    stop()
    clear(after)
    if (url) URL.revokeObjectURL(url)
    url=null
    $('controls').hidden=true
    $('empty').hidden=false
    $('new-frame').textContent=''
    $('apply').disabled=true
    error()
  }
  function close() {
    reset()
    timing.close()
    clear(before)
    clip=prior=null
    modal.close()
  }
  modal.oncancel=e=>{e.preventDefault();close()}
  $('cancel').onclick=close
  function compare(frame,playing=false) {
    if (!loaded) return
    frame=clamp(frame,0,loaded.details.frames-1)
    const first=$('first').valueAsNumber,last=$('last').valueAsNumber
    const t=last>first?clamp((frame-first)/(last-first),0,1):0
    const old=clip.first+Math.round(t*(clip.last-clip.first))
    if (prior) before.currentTime=(old+.5)/30
    if (!playing) after.currentTime=(frame+.5)/30
    $('old-frame').textContent=prior?frameLabel(old):''
    $('new-frame').textContent=frameLabel(frame)
    $('time').textContent=duration(frame)
    $('scrub').value=frame
  }
  $('scrub').oninput=()=>{stop();compare(+$('scrub').value)}
  $('play').onclick=async()=>{
    if (!after.paused) return stop()
    const current=loaded
    const first=proposed.first,last=proposed.last
    compare(first)
    function tick() {
      const frame=Math.floor(after.currentTime*30)
      if (frame>=last || after.ended) {stop();compare(last);return}
      compare(frame,true)
      raf=requestAnimationFrame(tick)
    }
    try {
      await after.play()
      if (loaded!==current || after.paused) return
      $('play').innerHTML=icon('pause')+' Pause'
      tick()
    } catch {
      if (loaded===current) error('Could not play the replacement. Try a different recording.')
    }
  }
  function update() {
    stop()
    proposed=null
    $('apply').disabled=$('play').disabled=$('preview').disabled=true
    $('timing').hidden=true
    $('impact').hidden=true
    error()
    const {details,run}=loaded
    const locked=$('range').value==='same'
    const span=sourceLength(clip)-1
    $('first').max=details.frames-1-(locked?span:0)
    $('last').min=locked?span:0
    try {
      const first=$('first').valueAsNumber,last=$('last').valueAsNumber
      if (locked && (first<0 || last>=details.frames || last-first!==span))
        throw Error('This range needs '+(span+1)+' frames. Move it inside the recording or choose Custom range.')
      proposed=replaceFootage(clip,{...details,take:run.take},{first,last,
        mute:$('mute').checked,effects:$('effects').checked,holds:$('holds').checked})
      const old=lengthOf(clip),next=lengthOf(proposed),delta=next-old
      const lines=[delta?'Chapter duration changes from '+duration(old)+' to '+duration(next)+'. The video gets '+duration(Math.abs(delta))+(delta<0?' shorter.':' longer.'):
        'Chapter duration stays at '+duration(old)+'. The rest of the timeline stays in place.']
      if (sourceLength(clip)!==sourceLength(proposed) && (proposed.camera || proposed.annotations || proposed.freezes))
        lines.push('Check carried edits. Their positions scale to the new range.')
      if (isFirst && (!prior || prior.width!==details.width || prior.height!==details.height))
        lines.push('This recording sets the output size to '+details.width+' × '+details.height+'.')
      if (clip.reviewIndex!=null) lines.push('Feedback stays on the reviewed take. Replaced frames will show as outside the cut.')
      $('impact').textContent=lines.join('\n')
      $('impact').dataset.change=String(delta!==0)
      $('impact').hidden=false
      $('play').disabled=false
      timing.update(proposed)
      $('apply').disabled=$('preview').disabled=false
    } catch (e) {error(e.message)}
  }
  function range(first,last,mode='custom') {
    $('range').value=mode
    $('first').value=first
    $('last').value=last
    update()
    compare(first)
  }
  $('range').onchange=()=>{
    const mode=$('range').value
    if (mode==='custom') return update()
    const {first,last}=ranges.get(mode)
    range(first,last,mode)
  }
  function adjust(id) {
    const n=$(id).valueAsNumber
    const locked=$('range').value==='same'
    if (locked && Number.isInteger(n)) {
      const span=sourceLength(clip)-1
      if (id==='first') $('last').value=n+span
      else $('first').value=n-span
    } else if (!locked) {
      $('range').value='custom'
    }
    update()
    if (Number.isInteger(n)) compare(n)
  }
  for (const id of ['first','last']) $(id).oninput=()=>adjust(id)
  $('in').onclick=()=>{
    const n=+$('scrub').value
    $('first').value=n
    if ($('range').value!=='same' && n>+$('last').value) $('last').value=n
    adjust('first')
  }
  $('out').onclick=()=>{
    const n=+$('scrub').value
    $('last').value=n
    if ($('range').value!=='same' && n<+$('first').value) $('first').value=n
    adjust('last')
  }
  for (const id of ['effects','holds','mute']) $(id).onchange=update
  function prepare(item) {
    const {details,report}=loaded
    const {frames,audio}=details
    $('controls').hidden=false
    $('empty').hidden=true
    $('mute').disabled=!audio
    $('mute').checked=clip.mute || !audio || !prior?.audio
    $('effects').checked=$('holds').checked=true
    $('effects-label').hidden=!clip.annotations && !clip.camera
    $('holds-label').hidden=!clip.freezes
    after.src=url=movieURL(loaded.file)
    after.hidden=false
    for (const id of ['scrub','first','last']) $(id).max=frames-1
    $('scrub').min=0
    ranges=new Map()
    $('range').replaceChildren()
    function preset(id,title,first,last) {
      ranges.set(id,{first,last})
      $('range').add(new Option(title,id))
    }
    if (frames>=sourceLength(clip)) {
      const first=Math.min(clip.first,frames-sourceLength(clip))
      preset('same','Fixed length · '+sourceLength(clip)+' frames',first,first+sourceLength(clip)-1)
    }
    preset('full','Full recording',0,frames-1)
    const timing=report.sceneTiming,scenes=item.version.draft.scenes
    if (report.kind==='run' && Array.isArray(timing?.starts) && timing.starts.length===scenes.length) {
      timing.starts.forEach((n,i)=>{
        const end=timing.starts[i+1]??timing.end
        if (Number.isInteger(n) && Number.isInteger(end) && n>=0 && end<=frames && end>n)
          preset('scene-'+i,'Scene '+(i+1)+' · '+scenes[i].name,n,end-1)
      })
    }
    $('range').add(new Option('Custom range','custom'))
    $('range').selectedIndex=0
    $('range').onchange()
  }
  async function choose(imported) {
    reset()
    const item=options[$('source').selectedIndex]
    if (!item) {
      $('empty').textContent='Import an MP4 to compare'
      return
    }
    $('empty').textContent='Verifying recording…'
    const job=controller=new AbortController()
    try {
      const candidate=await readSource(item,imported,job.signal)
      if (job.signal.aborted) return
      loaded=candidate
      prepare(item)
    } catch (e) {
      if (job.signal.aborted) return
      reset()
      $('empty').textContent='Recording unavailable'
      error(e.message)
    }
  }
  function populate(imported) {
    const alternatives=items().filter(item=>item.run.take!==clip.take)
    options=alternatives.filter(item=>!item.run.maskPlan)
    $('source').replaceChildren(...options.map((item,i)=>new Option(name(item)+' · '+duration(Math.round(item.run.seconds*30)),String(i))))
    $('source').disabled=!options.length
    if (!options.length) $('source').add(new Option('No other recordings'))
    $('info').textContent=(options.length!==alternatives.length?'Originals with privacy masks are excluded. Choose a masked copy. ':'')+
      'Imported files stay in History even if you cancel.'
    $('source').selectedIndex=imported?options.findIndex(item=>item.run.take===imported.id):0
    choose(imported)
  }
  $('source').onchange=()=>choose()
  $('import').onclick=()=>$('file').click()
  $('file').onchange=async()=>{
    const file=$('file').files[0]
    $('file').value=''
    if (!file) return
    stop()
    const result=await importFile(file)
    if (modal.open && result) populate(result)
  }
  $('apply').onclick=()=>{
    if (!proposed || !loaded || $('apply').disabled) return
    try {
      const offset=clamp(+$('scrub').value-proposed.first,0,sourceLength(proposed)-1)
      commit(clip,proposed,loaded,offset,timing.selection())
      close()
    } catch (e) {error(e.message)}
  }
  return {active:()=>modal.open,close,
    open(selected,src,meta,index,first,plan) {
      timing.open(plan,index)
      clip=selected
      prior=meta
      isFirst=first
      $('title').textContent='Chapter '+(index+1)+' · '+clip.title+' · '+(clip.speed || 1)+'×'
      $('old-frame').textContent=''
      before.hidden=!src
      $('missing').hidden=!!src
      if (src) {
        before.src=src
        before.currentTime=(clip.first+.5)/30
        $('old-frame').textContent=frameLabel(clip.first)
      }
      modal.showModal()
      populate()
    }
  }
}
