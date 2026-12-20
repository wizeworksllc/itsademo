import { icon } from './ui.mjs'
import { drawLanes } from './mixer.mjs'
import { drawAnnotationLanes } from './annotations.mjs'
import { captionRange } from './caption-plan.mjs'
import { drawCameraLane } from './camera.mjs'
import { cuts,lengthOf,totalFrames,brandOf,maxClips,speeds,maxFreezes,offsetAt,sourceAt } from './cut-plan.mjs'
import { paintCard } from './title-card.mjs'
import { previewAssembly,request } from './record.mjs'
import { checkSource,movieURL } from './evidence.mjs'

const $=id=>document.getElementById('seq-'+id)
const panel=$('panel'),movie=$('movie'),scroll=$('scroll'),rail=$('clips'),ruler=$('ruler')
const time=n=>Math.floor(n/1800)+':'+(n%1800/30).toFixed(2).padStart(5,'0')
const clamp=(n,min,max)=>Math.max(min,Math.min(max,Math.round(n)))
const help='Drag chapters to reorder. Pull a red edge to trim. Select a time on the ruler to seek.'

// Only sample frames inside the verified trim. Never persist thumbnail data.
function strip(canvas,src,clip,signal,complete=()=>{}) {
  const video=document.createElement('video')
  let index=0,count
  const done=()=>{
    signal.removeEventListener('abort',done)
    video.onseeked=video.onloadedmetadata=video.onerror=null
    video.removeAttribute('src')
    video.load()
    complete()
  }
  const seek=()=>{video.currentTime=(sourceAt(clip,Math.floor((index+.5)*lengthOf(clip)/count))+.5)/30}
  signal.addEventListener('abort',done,{once:true})
  video.muted=true
  video.onloadedmetadata=()=>{
    const natural=canvas.height*video.videoWidth/video.videoHeight
    count=Math.min(24,lengthOf(clip),Math.max(1,Math.round(canvas.width/natural)))
    seek()
  }
  video.onseeked=()=>{
    if (signal.aborted) return
    const width=canvas.width/count
    const scale=Math.min(width/video.videoWidth,canvas.height/video.videoHeight)
    const w=video.videoWidth*scale,h=video.videoHeight*scale
    const ctx=canvas.getContext('2d')
    ctx.fillStyle='#141519'
    ctx.fillRect(index*width,0,Math.ceil(width),canvas.height)
    ctx.drawImage(video,index*width+(width-w)/2,(canvas.height-h)/2,w,h)
    if (++index<count) seek()
    else {
      canvas.dataset.loaded='yes'
      done()
    }
  }
  video.onerror=done
  video.src=src
}

export function setupSequence({pauseSource,select,move,trim,inspect,lock,known,highlight,split,annotate,keyframe,retime,captions,feedback}) {
  let clips=[],active,meta,src,kit,art,ready=false,zoom=1,layout=[],position=0,drag
  let job,url,signature,animation,follow,decoding,thumbnails=new WeakMap()
  const total=()=>totalFrames(clips)
  const labels=document.getElementById('track-labels')
  function labelTracks(){
    if(!labels)return
    const origin=labels.getBoundingClientRect().top
    const entries=[]
    function add(row,text,key,tab){
      if(!row?.offsetHeight)return
      const button=document.createElement('button')
      button.innerHTML=icon(key)
      button.append(text)
      button.title=text
      button.style.top=row.getBoundingClientRect().top-origin+'px'
      button.style.height=row.offsetHeight+'px'
      button.onclick=()=>document.getElementById(tab).click()
      entries.push(button)
    }
    add(rail,'Video','film','mix-chapters')
    add(document.getElementById('cam-lane'),'Camera','zoom','cam-tab')
    for(const lane of document.querySelectorAll('#ann-lanes>div')){
      const image=lane.querySelector('[data-kind=image]')&&!lane.querySelector(':not([data-kind=image]).ann-bar')
      add(lane,image?'Image':'Overlay',image?'frame':'annotate','ann-tab')
    }
    add(document.getElementById('cap-lane'),'Captions','captions','cap-tab')
    add($('audio').querySelector('.voice'),'Voiceover','voice','mix-tab')
    add($('audio').querySelector('.music'),'Music','music','mix-tab')
    labels.replaceChildren(...entries)
  }
  const indexAt=n=>Math.max(0,layout.findLastIndex(p=>p.start<=n))
  const atX=x=>Math.max(0,layout.findLastIndex(p=>p.left<=x))
  const localX=e=>e.clientX-rail.getBoundingClientRect().left
  let sourcePosition,mix,subtitles,mixSignature,scope=-1,pinned
  const holdAt=c=>c?.freezes?.find(h=>h.frame===sourcePosition)
  const seconds=n=>Number((n/30).toFixed(2))
  $('speed').replaceChildren(...speeds.map(rate=>new Option(rate+'×',rate)))
  $('speed').onchange=()=>{
    const speed=+$('speed').value
    retime(c=>{
      if (speed===1) delete c.speed
      else c.speed=speed
    })
  }
  function timing() {
    const c=clips[active],hold=holdAt(c)
    const available=meta && c && !c.card && !job
    $('timing').hidden=!c || !!c.card
    $('speed').disabled=!available
    const speed=String(c?.speed || 1)
    if ($('speed').value!==speed) $('speed').value=speed
    $('freeze').disabled=!available || sourcePosition<c.first || sourcePosition>c.last ||
      (!hold && c.freezes?.length>=maxFreezes)
    $('freeze').setAttribute('aria-pressed',String(!!hold))
    $('freeze').title=hold?'Edit freeze duration':c?.freezes?.length>=maxFreezes?'Use up to 12 freezes per clip.':'Hold this frame for two seconds'
    $('hold').hidden=!hold || !available
    if (hold && available) {
      $('held-frame').textContent='Freeze · Frame '+hold.frame
      if (document.activeElement!==$('duration')) $('duration').value=seconds(hold.frames)
      $('held-time').textContent=hold.frames+(hold.frames===1?' extra frame':' extra frames')+' · Source audio paused'
    }
  }
  $('freeze').onclick=()=>{
    pauseSource()
    if (!holdAt(clips[active])) retime(c=>{
      const holds=c.freezes??=[]
      holds.push({frame:sourcePosition,frames:60})
      holds.sort((a,b)=>a.frame-b.frame)
    })
    $('duration').focus({preventScroll:true})
    $('duration').select()
  }
  $('duration').onchange=()=>{
    const hold=holdAt(clips[active])
    if (!hold) return
    const value=$('duration').valueAsNumber
    const frames=Number.isFinite(value)?clamp(value*30,1,900):hold.frames
    $('duration').value=seconds(frames)
    retime(()=>{hold.frames=frames})
  }
  $('unfreeze').onclick=()=>retime(c=>{
    c.freezes=c.freezes.filter(h=>h.frame!==sourcePosition)
    if (!c.freezes.length) delete c.freezes
  })
  function drawFreezes() {
    const lane=$('freezes')
    lane.replaceChildren()
    lane.hidden=!clips.some(c=>c.freezes?.length)
    clips.forEach((c,i)=>c.freezes?.forEach(h=>{
      const p=layout[i],width=h.frames*p.scale
      const bar=document.createElement('button')
      const start=offsetAt(c,h.frame+1)-h.frames
      bar.className='seq-freeze'
      bar.style.left=p.left+start*p.scale+'px'
      bar.style.width=width+'px'
      bar.title='Freeze frame '+h.frame+' · '+seconds(h.frames)+' s'
      bar.setAttribute('aria-label',bar.title)
      if (width>=16) bar.innerHTML=icon('pause')+(width>=92?' Freeze · '+seconds(h.frames)+' s':width>=50?seconds(h.frames)+' s':'')
      bar.onclick=()=>{
        edit()
        seek(p.start+start)
      }
      lane.append(bar)
    }))
  }
  function playhead() {
    const index=layout.length?indexAt(position):-1
    return {index,offset:index<0?0:position-layout[index].start}
  }
  function splitStatus() {
    const {index,offset}=playhead(),c=clips[index]
    const reason=clips.length>=maxClips?'Remove a chapter to split at the 24 chapter limit.':
      !c || c.card?'Select a recording to split.':
      job?'Wait for the preview to finish preparing.':
      movie.hidden && (!meta || active!==index || sourcePosition>c.last || sourcePosition<c.first)?'Seek inside the selected clip.':
      !offset?'Move past the first frame to split this clip.':
      sourceAt(c,offset)===sourceAt(c,offset-1) || (sourceAt(c,offset)-c.first)%(c.speed || 1)!==0 ||
      (movie.hidden && sourceAt(c,offset)!==sourcePosition)?'Split at a new playback frame outside the freeze.':''
    $('split').disabled=!!reason
    $('split').title=reason || 'Split before this frame (S)'
  }
  $('split').onclick=()=>{
    if (drag || $('split').disabled) return
    const {index,offset}=playhead()
    split(index,offset)
    ruler.focus({preventScroll:true})
  }
  $('keys').onclick=()=>{
    const keys=$('shortcuts')
    keys.hidden=!keys.hidden
    $('keys').setAttribute('aria-expanded',String(!keys.hidden))
  }
  const pixel=n=>{
    const p=layout[indexAt(n)]
    return p.left+(n-p.start)*p.scale
  }
  function highlightChapter(index) {
    for (const [i,cell] of [...rail.children].entries()) {
      cell.classList.toggle('playing',!movie.hidden && i===index)
      cell.firstElementChild.setAttribute('aria-pressed',String(i===index))
    }
    highlight(index)
  }
  function cursor(n,scrollTo=false) {
    if (!layout.length) return
    position=clamp(n,0,total()-1)
    captions.clock(position)
    splitStatus()
    if (movie.hidden) timing()
    const x=pixel(position)
    $('head').style.left=x+'px'
    ruler.setAttribute('aria-valuenow',position)
    ruler.setAttribute('aria-valuetext',time(position))
    $('time').innerHTML=time(position)+' <span>/ '+time(total())+'</span>'
    if (!movie.hidden) {
      const i=indexAt(position)
      if (follow!==i) {
        highlightChapter(i)
        follow=i
        $('hint').textContent='Chapter '+(i+1)+' · '+clips[i].title
      }
    }
    if (scrollTo && (x<scroll.scrollLeft || x>scroll.scrollLeft+scroll.clientWidth-18))
      scroll.scrollLeft=Math.max(0,x-scroll.clientWidth*.25)
  }
  function button() {
    splitStatus()
    timing()
    $('play').disabled=!ready && !job
    $('play').innerHTML=job?icon('close')+' Cancel':movie.hidden?icon('play')+' Play all':
      !movie.paused?icon('pause')+' Pause':icon('play')+(movie.ended?' Replay':' Resume')
    $('back').hidden=movie.hidden
    panel.dataset.mode=movie.hidden?'edit':'preview'
    $('heading').textContent=scope<0?'Sequence preview':'Trim preview'
  }
  function edit(invalidate=false) {
    cancelAnimationFrame(animation)
    if (job) {
      job.abort()
      job=null
      lock(false)
    }
    movie.pause()
    movie.hidden=true
    if (follow!=null) highlightChapter(active)
    follow=null
    if (invalidate && url) {
      movie.removeAttribute('src')
      movie.load()
      URL.revokeObjectURL(url)
      url=null
    }
    button()
    $('hint').textContent=help
  }
  function playback() {
    cancelAnimationFrame(animation)
    if (movie.hidden) return
    button()
    function tick() {
      if (movie.hidden) return
      cursor(movieFrame(),true)
      if (!movie.paused) animation=requestAnimationFrame(tick)
    }
    tick()
  }
  movie.onplay=movie.onpause=movie.onseeked=movie.onended=playback
  movie.onerror=()=>{
    if (!movie.hasAttribute('src')) return
    edit(true)
    $('hint').textContent='The browser could not play this preview.'
  }
  function movieFrame() {
    const n=Math.floor(movie.currentTime*30)
    return scope<0?n:layout[scope].start+Math.min(n,lengthOf(clips[scope])-1)
  }
  $('play').onclick=()=>preview(movie.hidden?-1:scope)
  async function preview(index) {
    if (job) return edit()
    if (!movie.paused) return movie.pause()
    pauseSource()
    if (scope!==index) edit(true)
    scope=index
    if (!url) {
      const pending=job=new AbortController()
      lock(true)
      button()
      $('hint').textContent=scope<0?'Preparing a local preview with sound and transitions…':'Preparing this clip with speed and freezes…'
      try {
        const payload=scope<0?{clips:cuts(clips),mix,captions:captionRange(subtitles,0,total()),brand:brandOf(clips)?kit:undefined}:
          {clips:cuts([{...clips[scope],transition:'cut'}]),captions:captionRange(subtitles,layout[scope].start,lengthOf(clips[scope]))}
        const blob=await previewAssembly(payload,pending.signal)
        if (job!==pending) return
        url=URL.createObjectURL(blob)
        movie.src=url
      } catch (e) {
        if (job===pending) { edit(); $('hint').textContent=e.message }
        return
      }
      job=null
      lock(false)
    }
    if (movie.hidden || movie.ended) movie.currentTime=0
    movie.hidden=false
    movie.parentElement.scrollIntoView({block:'nearest'})
    button()
    cursor(movieFrame(),true)
    try { await movie.play() }
    catch { if (!movie.hidden) $('hint').textContent='Press play on the video to start playback.' }
  }
  function returnToSource() {
    const wasPreview=!movie.hidden
    edit()
    if (wasPreview) seek(position)
  }
  $('back').onclick=returnToSource
  function movieSeek() {
    movie.pause()
    if (scope>=0 && indexAt(position)!==scope) return false
    movie.currentTime=(position-(scope<0?0:layout[scope].start)+.5)/30
    return true
  }
  function seek(n) {
    if (job) edit()
    cursor(n,true)
    if (!movie.hidden) {
      if (movieSeek()) return
      edit()
    }
    const i=indexAt(position)
    const dest=position
    pinned={clip:clips[i],offset:dest-layout[i].start}
    select(i,dest-layout[i].start)
    if (clips[i]?.card) cursor(dest)
  }
  ruler.onkeydown=e=>{
    const delta=e.shiftKey?30:1
    const target={ArrowLeft:position-delta,ArrowRight:position+delta,Home:0,End:total()-1}[e.key]
    if (typeof target!=='number') return
    e.preventDefault()
    seek(target)
  }
  function handle(i,edge) {
    const el=document.createElement('button')
    el.className='seq-handle'
    el.dataset.edge=edge
    el.title='Trim '+(edge==='first'?'start':'end')+' of chapter '+(i+1)
    el.setAttribute('aria-label',el.title)
    el.onkeydown=e=>{
      if (!['ArrowLeft','ArrowRight'].includes(e.key)) return
      e.preventDefault()
      const c=clips[i],delta=(e.key==='ArrowLeft'?-1:1)*(e.shiftKey?10:1)
      trim(edge,limit(c,edge,delta))
      rail.querySelector('[data-edge='+edge+']')?.focus({preventScroll:true})
    }
    return el
  }
  function image(clip,i,w) {
    if (clip.card) {
      const canvas=document.createElement('canvas')
      canvas.width=240
      canvas.height=135
      if (kit) paintCard(canvas.getContext('2d'),kit,art,clip,i)
      return canvas
    }
    const key=JSON.stringify([clip.first,clip.last,clip.speed,clip.freezes])
    let thumb=thumbnails.get(clip)
    if (thumb?.key!==key) {
      const canvas=document.createElement('canvas')
      canvas.width=clamp(w*2,152,1824)
      canvas.height=86
      thumb={key,canvas}
      thumbnails.set(clip,thumb)
    }
    if (src && i===active && !thumb.canvas.dataset.loaded)
      strip(thumb.canvas,src,clip,decoding.signal)
    return thumb.canvas
  }
  async function fillMissing(signal) {
    // Load one other source at a time after a reload. Reuse its verified bytes
    // for all ranges of the same take, then release the movie before continuing.
    const seen=new Set()
    for (const c of clips) {
      if (signal.aborted) return
      if (c.card || !known(c) || seen.has(c.take) || c===clips[active] || thumbnails.get(c)?.canvas.dataset.loaded) continue
      seen.add(c.take)
      let temp
      try {
        const file=await request(c.take,'movie',null,false,signal)
        await checkSource({output:{sha256:c.sha256}},file)
        if (signal.aborted) return
        temp=movieURL(file)
        for (const clip of clips) {
          if (signal.aborted) return
          const thumb=thumbnails.get(clip)
          if (clip!==clips[active] && clip.take===c.take && clip.sha256===c.sha256 && thumb && !thumb.canvas.dataset.loaded)
            await new Promise(resolve=>strip(thumb.canvas,temp,clip,signal,resolve))
        }
      } catch {
        // Full source validation and actionable errors run when the author opens a clip.
      } finally { if (temp) URL.revokeObjectURL(temp) }
    }
  }
  function build() {
    if (!clips.length || panel.hidden) return
    decoding?.abort()
    decoding=new AbortController()
    const available=Math.max(1,scroll.clientWidth-10)
    // Reserve room for both trim handles on short chapters. Allocate the
    // remaining space in proportion to duration, including at Fit zoom.
    const minWidth=Math.max(56,Math.min(74,Math.floor(available/clips.length)))
    let room=available*zoom,remaining=total(),scale=room/remaining
    if (room>=minWidth*clips.length) {
      for (const frames of clips.map(lengthOf).sort((a,b)=>a-b)) {
        if (frames*scale>=minWidth || frames===remaining) break
        room-=minWidth
        remaining-=frames
        scale=room/remaining
      }
    }
    let left=0,start=0
    layout=clips.map(c=>{
      const frames=lengthOf(c)
      const width=Math.max(minWidth,frames*scale)
      const p={left,start,width,scale:width/frames}
      left+=width
      start+=frames
      return p
    })
    $('track').style.width=Math.round(left)+'px'
    drawFreezes()
    drawAnnotationLanes(clips,layout,annotate)
    drawCameraLane(clips,layout,keyframe)
    captions.drawLane(pixel,layout)
    feedback.draw(clips,pixel)
    drawLanes($('audio'),mix,total(),pixel,layout)
    $('in').disabled=zoom>=64
    $('out').disabled=zoom<=1
    ruler.setAttribute('aria-valuemax',total()-1)
    ruler.replaceChildren()
    const step=[1,2,3,5,10,15,30,60,90,150,300,450,900,1800,3600,9000,18000,54000].find(n=>n*scale>=74) || Math.ceil(80/scale)
    for (let f=0;f<total();f+=step) {
      const tick=document.createElement('span')
      tick.style.left=pixel(f)+'px'
      if (pixel(f)<left-45) tick.textContent=step%30?time(f):time(f).slice(0,-3)
      ruler.append(tick)
      if (step>=2 && f+step/2<total()) {
        const minor=document.createElement('span')
        minor.className='minor'
        minor.style.left=pixel(f+step/2)+'px'
        ruler.append(minor)
      }
    }
    rail.replaceChildren(...clips.map((clip,i)=>{
      const cell=document.createElement('div')
      cell.className='seq-item'+(clip.card?' card':'')
      cell.style.width=layout[i].width+'px'
      const tile=document.createElement('button')
      tile.className='seq-tile'
      tile.setAttribute('aria-pressed',String(i===active))
      const title=(i+1)+' · '+(clip.speed?clip.speed+'× · ':'')+clip.title
      tile.title=title+' · '+lengthOf(clip)+' frames'
      tile.setAttribute('aria-label',tile.title)
      const label=document.createElement('span')
      if (layout[i].width<94) {
        label.className='compact'
        label.textContent=String(i+1).padStart(2,'0')
      } else label.textContent=title
      tile.append(image(clip,i,layout[i].width),label)
      tile.onclick=e=>{
        if (e.detail===0) seek(layout[i].start)
      }
      tile.onkeydown=e=>{
        if (!e.altKey || !movie.hidden || !['ArrowLeft','ArrowRight'].includes(e.key)) return
        e.preventDefault()
        const to=i+(e.key==='ArrowLeft'?-1:1)
        if (clips[to]) {
          move(i,to)
          rail.children[to]?.firstChild.focus()
        }
      }
      cell.append(tile)
      if (active===i && (clip.card || meta)) cell.append(handle(i,'first'),handle(i,'last'))
      return cell
    }))
    follow=null
    labelTracks()
    cursor(position)
    const signal=decoding.signal
    setTimeout(()=>fillMissing(signal),180)
  }
  for (const id of ['in','out','fit']) $(id).onclick=()=>{
    zoom=id==='fit'?1:zoom*(id==='in'?2:.5)
    build()
    cursor(position,true)
  }
  new ResizeObserver(()=>{if (!drag && !panel.hidden) build()}).observe(scroll)
  function limit(c,edge,delta) {
    if (c.card) return clamp(c.frames+(edge==='first'?-delta:delta),30,300)
    return edge==='first'?clamp(c.first+delta,0,c.last):clamp(c.last+delta,c.first,meta.frames-1)
  }
  const track=$('track')
  function point(e) {
    const x=localX(e),i=atX(x),p=layout[i]
    return clamp(p.start+(x-p.left)/p.scale,0,total()-1)
  }
  track.onpointerdown=e=>{
    if (drag || !e.isPrimary || e.button!==0) return
    const cell=e.target.closest('.seq-item')
    const i=cell?[...rail.children].indexOf(cell):-1
    if (i===-1 && !ruler.contains(e.target)) return
    const edge=e.target.dataset.edge
    const kind=i===-1 || !movie.hidden?'seek':edge?'trim':'move'
    drag={pointer:e.pointerId,i,cell,edge,kind,x:localX(e),origin:e.clientX,target:i}
    track.setPointerCapture(e.pointerId)
    if (kind==='seek') {
      movie.pause()
      pauseSource()
      cursor(point(e))
    }
  }
  track.onpointermove=e=>{
    if (drag?.pointer!==e.pointerId) return
    const d=drag
    if (d.kind==='seek') {
      cursor(point(e))
      if (!movie.hidden) movieSeek()
      return
    }
    if (!d.started && Math.abs(e.clientX-d.origin)<4) return
    d.started=true
    pauseSource()
    const x=localX(e),p=layout[d.i],clip=clips[d.i]
    if (d.kind==='trim') {
      const delta=Math.round((x-d.x)/p.scale)
      const edge=d.edge==='first'?0:lengthOf(clip)-1
      const inside=edge+delta>=0 && edge+delta<lengthOf(clip)
      const change=clip.card?delta:!inside?Math.round(delta*(clip.speed || 1)):
        delta===0?0:sourceAt(clip,edge+delta)-clip[d.edge]
      const value=d.value=limit(clip,d.edge,change)
      const shift=clip.card?(value-clip.frames)*(d.edge==='first'?-1:1):value-clip[d.edge]
      const h=d.cell.querySelector('[data-edge='+d.edge+']')
      h.style.transform='translateX('+(clip.card?shift:inside?delta:shift/(clip.speed || 1))*p.scale+'px)'
      $('hint').textContent=clip.card?'Card duration · '+value+' frames':
        (d.edge==='first'?'First frame · ':'Last frame · ')+value
      if (!clip.card) inspect(value)
    } else {
      d.cell.classList.add('dragging')
      const bounds=scroll.getBoundingClientRect()
      if (e.clientX<bounds.left+24) scroll.scrollLeft-=16
      if (e.clientX>bounds.right-24) scroll.scrollLeft+=16
      const j=atX(x)
      d.target=j
      const target=layout[j]
      $('drop').hidden=j===d.i
      $('drop').style.left=(target.left+(j>d.i?target.width:0))+'px'
      $('hint').textContent='Move chapter '+(d.i+1)+' to position '+(j+1)
    }
  }
  function finish(e) {
    if (!drag || drag.pointer!==e.pointerId) return
    const d=drag
    drag=null
    $('drop').hidden=true
    if (movie.hidden) $('hint').textContent=help
    if (e.type!=='pointerup') { build(); return }
    if (d.kind==='seek') return seek(point(e))
    if (!d.started) return seek(d.edge?layout[d.i].start+(d.edge==='last'?lengthOf(clips[d.i])-1:0):point(e))
    if (d.kind==='trim') return trim(d.edge,d.value)
    if (d.i!==d.target) move(d.i,d.target)
    else build()
  }
  track.onpointerup=track.onpointercancel=track.onlostpointercapture=finish
  function draw(state) {
    const next=JSON.stringify(state.clips)
    const changed=next!==signature
    if (changed) pinned=null
    const nextMix=JSON.stringify([state.mix,state.subtitles])
    const invalidate=changed || nextMix!==mixSignature
    if (invalidate || active!==state.active) edit(invalidate)
    mixSignature=nextMix
    mix=state.mix
    subtitles=state.subtitles
    signature=next
    clips=state.clips
    active=state.active
    meta=state.meta
    src=state.src
    sourcePosition=state.frame
    kit=state.kit
    art=state.art
    ready=state.ready
    panel.hidden=!clips.length
    if (panel.hidden) {decoding?.abort();layout=[];rail.replaceChildren();feedback.draw(clips);return}
    button()
    build()
    if (movie.hidden && (changed || state.snap)) {
      const c=clips[active]
      cursor(layout[active].start+(!meta || c.card?0:sourceOffset(c,state.frame)),true)
    }
  }
  function sourceOffset(c,frame) {
    // Keep the exact ruler position when seeking inside a repeated frame.
    if (pinned?.clip===c && sourceAt(c,pinned.offset)===frame) return pinned.offset
    pinned=null
    return clamp(offsetAt(c,frame),0,lengthOf(c)-1)
  }
  function sourceFrame(frame) {
    const clip=clips[active]
    if (drag || !movie.hidden || !layout[active] || !clip || clip.card) return
    sourcePosition=frame
    cursor(layout[active].start+sourceOffset(clip,frame))
  }
  function reset() {
    edit(true)
    decoding?.abort()
    drag=null
    thumbnails=new WeakMap()
    signature=null
    layout=[]
    zoom=1
    position=0
    rail.replaceChildren()
    $('drop').hidden=true
    panel.hidden=true
  }
  return {draw,sourceFrame,edit,reset,playhead,returnToSource,seek,position:()=>position,busy:()=>!!drag || !!track.querySelector('.ann-drag,.cam-drag,.cap-drag'),
    previewTrim:()=>preview(active),editing:()=>movie.hidden && !job,split:()=>$('split').click()}
}
