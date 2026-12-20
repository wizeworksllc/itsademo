import { shotAt,shot,crop,wide,limit,maxKeys } from './camera-plan.mjs'
import { offsetAt,sourceAt,dragFrames } from './cut-plan.mjs'
import { icon } from './ui.mjs'

const $=id=>document.getElementById('cam-'+id)
const video=document.getElementById('cut-video'),art=document.getElementById('ann-stage')
const stage=$('stage'),map=$('map')
const label=z=>Number(z.toFixed(2))+'×'
const inside=(clip,n)=>n>=clip.first && n<=clip.last
function movement(key,previous) {
  if (!previous) return key.zoom===1?'Full view':'Start'
  if (key.zoom!==previous.zoom)
    return key.zoom===1?'Full view':key.zoom>previous.zoom?'Zoom in':'Zoom out'
  return key.x===previous.x && key.y===previous.y?'Hold':'Pan'
}
function bounds(clip,j) {
  return [Math.max(clip.first,(clip.camera[j-1]?.frame??-1)+1),
    Math.min(clip.last,(clip.camera[j+1]?.frame??Infinity)-1)]
}
function paint(canvas,view,navigator=false) {
  if (video.readyState<2) return
  const w=canvas.width,h=canvas.height,ctx=canvas.getContext('2d')
  const {left,top}=crop(view)
  ctx.save()
  if (!navigator) {
    ctx.scale(view.zoom,view.zoom)
    ctx.translate(-w*left,-h*top)
  }
  ctx.drawImage(video,0,0,w,h)
  if (!art.hidden) ctx.drawImage(art,0,0,w,h)
  ctx.restore()
  if (!navigator) return
  const x=w*left,y=h*top,cw=w/view.zoom,ch=h/view.zoom
  const scale=Math.max(w,h)/330
  ctx.beginPath()
  ctx.rect(0,0,w,h)
  ctx.rect(x,y,cw,ch)
  ctx.fillStyle='#1116249c'
  ctx.fill('evenodd')
  ctx.lineWidth=2*scale
  ctx.strokeStyle='white'
  ctx.strokeRect(x+scale,y+scale,cw-2*scale,ch-2*scale)
  ctx.strokeStyle='#d5222a'
  ctx.strokeRect(x+2.5*scale,y+2.5*scale,cw-5*scale,ch-5*scale)
  ctx.beginPath()
  ctx.arc(view.x*w,view.y*h,4*scale,0,2*Math.PI)
  ctx.fillStyle='#d5222a'
  ctx.fill()
  ctx.strokeStyle='white'
  ctx.stroke()
}

export function setupCamera({commit,focus,seek,returnToSource}) {
  let clip,meta,frame,mode,drag,draft
  const keys=()=>clip?.camera || []
  const editing=()=>mode==='cam-tab'
  const ready=()=>!!clip && !!meta && !clip.card
  const current=()=>draft || shotAt(keys(),frame)
  const matched=()=>keys().find(k=>k.frame===frame)
  const prior=()=>keys().findLast(k=>k.frame<frame)
  const enabled=()=>ready() && inside(clip,frame) && (keys().length<maxKeys || !!matched())
  function size() {
    if (!ready() || !video.clientWidth) return
    const factor=Math.min(video.clientWidth/meta.width,video.clientHeight/meta.height)
    stage.style.width=meta.width*factor+'px'
    stage.style.height=meta.height*factor+'px'
    for (const [canvas,edge] of [[map,760],[stage,1920]]) {
      const ratio=edge/Math.max(meta.width,meta.height)
      const w=Math.max(1,Math.round(meta.width*ratio)),h=Math.max(1,Math.round(meta.height*ratio))
      if (canvas.width!==w || canvas.height!==h) {canvas.width=w;canvas.height=h}
    }
  }
  function render() {
    const view=current()
    const visible=ready() && (mode!=='ann-tab' || !video.paused) && (editing() || view.zoom>1)
    stage.hidden=!visible
    if (visible) paint(stage,view)
    if (!editing() || !ready()) return
    paint(map,view,true)
    $('value').textContent=label(view.zoom)
    $('zoom').value=Math.round(100*view.zoom)
  }
  new ResizeObserver(()=>{size();render()}).observe(video)
  video.addEventListener('loadeddata',render)
  video.addEventListener('pause',()=>{if (mode==='ann-tab') render()})
  function clock(n) {
    frame=n
    if (!editing()) {
      if (keys().length || !stage.hidden) render()
      return
    }
    if (!ready()) return
    const ok=enabled(),fixed=!!matched()
    $('frame').textContent='Frame '+frame
    $('zoom').disabled=$('wide').disabled=!ok
    $('focus').disabled=!ok || current().zoom>=3
    const move=$('adjust'),label=move.querySelector('small')
    const instruction=current().zoom===1?'Zoom 2× and move 1 px':'Move 1 px'
    if(label.textContent!==instruction)label.textContent=instruction
    for(const button of move.querySelectorAll('button'))button.disabled=!ok
    $('hold').disabled=!ok || !prior()
    const help=!inside(clip,n)?'Seek inside the clip to add a keyframe.':
      !ok?'Remove a keyframe to add another.':
      current().zoom===1?'Click a detail in the video to zoom in at this frame.':
      'Drag the video to pan, or move the frame in the overview.'
    if ($('help').textContent!==help) $('help').textContent=help
    for (const row of $('list').children)
      row.firstElementChild.setAttribute('aria-pressed',String(fixed && +row.dataset.frame===frame))
    render()
  }
  function save(view) {
    if (!enabled()) return
    video.pause()
    const list=clip.camera??=[]
    if (!list.length && frame>clip.first) list.push({frame:clip.first,...wide})
    const key=matched()
    const next={frame,...shot(view.zoom,view.x,view.y)}
    if (key) Object.assign(key,next)
    else {list.push(next);list.sort((a,b)=>a.frame-b.frame)}
    commit()
  }
  function remove(j) {
    video.pause()
    clip.camera.splice(j,1)
    if (!keys().length) delete clip.camera
    commit()
  }
  function refresh() {
    size()
    stage.tabIndex=editing()?0:-1
    stage.classList.toggle('moving',editing())
    video.controls=mode!=='ann-tab' && mode!=='cap-tab' && !editing() && !keys().some(k=>k.zoom>1) && !clip?.speed && !clip?.freezes
    $('controls').hidden=!ready()
    if (!ready()) {
      stage.hidden=true
      $('frame').textContent=''
      $('help').textContent='Select a recording on the timeline to edit its camera.'
      return
    }
    if (!editing()) return render()
    $('count').textContent=keys().length+' / '+maxKeys
    $('reset').hidden=!keys().length
    $('note').textContent=keys().some(k=>!inside(clip,k.frame))?
      'Dimmed keyframes are outside the trim. They preserve motion across cuts.':
      !keys().length?'Seek to a frame and choose a zoom. Workspace starts at full view when you zoom after the first frame.':
      'Drag a diamond to change timing. Choose Hold at a later frame to keep the same view, then Full view where the zoom should end.'
    $('list').replaceChildren(...keys().map((key,j)=>{
      const row=document.createElement('div')
      row.dataset.frame=key.frame
      const [min,max]=bounds(clip,j)
      const jump=document.createElement('button')
      jump.innerHTML='<i></i>'+movement(key,keys()[j-1])+'<span>'+label(key.zoom)+'</span>'
      jump.setAttribute('aria-label','Go to camera keyframe at frame '+key.frame)
      jump.disabled=!inside(clip,key.frame)
      jump.onclick=()=>seek(key.frame)
      const time=document.createElement('input')
      Object.assign(time,{type:'number',min,max,value:key.frame,disabled:jump.disabled})
      time.setAttribute('aria-label','Frame for camera keyframe '+(j+1))
      time.onchange=()=>{
        const next=limit(Math.round(+time.value),min,max)
        key.frame=next
        seek(next)
        commit()
      }
      const del=document.createElement('button')
      del.innerHTML=icon('close')
      del.setAttribute('aria-label','Remove keyframe at frame '+key.frame)
      del.title='Remove keyframe'
      del.onclick=()=>remove(j)
      row.append(jump,time,del)
      return row
    }))
    clock(frame)
  }
  $('zoom').oninput=()=>{
    if (!enabled()) return
    video.pause()
    const view=shotAt(keys(),frame)
    draft=shot(+$('zoom').value/100,view.x,view.y)
    render()
  }
  $('zoom').onchange=()=>{
    const view=draft
    draft=null
    if (view) save(view)
  }
  $('focus').onclick=()=>save(shot(current().zoom<2?2:3,current().x,current().y))
  $('wide').onclick=()=>save(wide)
  $('hold').onclick=()=>save(prior())
  $('reset').onclick=()=>{video.pause();delete clip.camera;commit()}
  $('return').onclick=returnToSource

  for (const surface of [stage,map]) {
    const overview=surface===map
    surface.onpointerdown=e=>{
      if (drag || !e.isPrimary || e.button!==0 || !editing() || !enabled()) return
      video.pause()
      const view=current(),b=surface.getBoundingClientRect()
      const x=(e.clientX-b.left)/b.width,y=(e.clientY-b.top)/b.height
      const moving=view.zoom>1 && (!overview ||
        Math.max(Math.abs(view.x-x),Math.abs(view.y-y))<=.5/view.zoom)
      const start=moving?view:shot(view.zoom===1?2:view.zoom,x,y)
      drag={id:e.pointerId,view:start,b,x:e.clientX,y:e.clientY,moving}
      surface.setPointerCapture(e.pointerId)
      draft=start
      render()
    }
    surface.onpointermove=e=>{
      if (drag?.id!==e.pointerId) return
      const {view,b,x,y}=drag,scale=overview?1:-1/view.zoom
      draft=shot(view.zoom,view.x+scale*(e.clientX-x)/b.width,view.y+scale*(e.clientY-y)/b.height)
      render()
    }
    surface.onpointerup=surface.onpointercancel=surface.onlostpointercapture=e=>{
      if (drag?.id!==e.pointerId) return
      const view=draft,changed=!drag.moving || Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>=1
      drag=draft=null
      if (changed && e.type==='pointerup') save(view)
      else render()
    }
    surface.onkeydown=e=>{
      const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key]
      if (!delta || !enabled()) return
      e.preventDefault()
      adjust(delta,e.shiftKey?10:1)
    }
  }
  function adjust(delta,step){
    if(!enabled()||drag)return
    const view=current()
    save(shot(view.zoom===1?2:view.zoom,view.x+step*delta[0]/meta.width,view.y+step*delta[1]/meta.height))
  }
  for(const button of $('adjust').querySelectorAll('button'))
    button.onclick=()=>adjust(button.dataset.offset.split(',').map(Number),1)
  return {
    clock,busy:()=>!!drag,
    draw(c,source,n) {
      if (c!==clip || !source) drag=draft=null
      clip=c;meta=source;frame=n
      refresh()
    },
    panel(next) {
      mode=next
      drag=draft=null
      if (editing()) {returnToSource();video.pause()}
      refresh()
    },
    async choose(i,j,next) {
      await focus(i,j,next)
      $('tab').click()
    }
  }
}

export function drawCameraLane(clips,layout,choose) {
  const lane=$('lane')
  lane.replaceChildren()
  lane.hidden=!clips.some(c=>c.camera?.length)
  if (lane.hidden) return
  clips.forEach((clip,i)=>{
    if (!clip.camera?.length) return
    const {left,scale,width}=layout[i]
    const x=n=>left+Math.min(width-scale,offsetAt(clip,n)*scale)
    const graph=document.createElementNS('http://www.w3.org/2000/svg','svg')
    graph.style.left=left+'px'
    graph.style.width=width+'px'
    graph.setAttribute('aria-hidden','true')
    const path=document.createElementNS(graph.namespaceURI,'polyline')
    const points=[]
    const count=Math.min(800,Math.ceil(width))
    for (let p=0;p<=count;p++) {
      const n=p*width/count/scale
      const view=shotAt(clip.camera,clip.speed || clip.freezes?sourceAt(clip,Math.floor(n)):Math.min(clip.last,clip.first+n))
      points.push(width*p/count+','+(23-8*(view.zoom-1)))
    }
    path.setAttribute('points',points.join(' '))
    graph.append(path)
    lane.append(graph)
    clip.camera.forEach((key,j)=>{
      if (!inside(clip,key.frame)) return
      const button=document.createElement('button')
      button.className='cam-key'
      const [min,max]=bounds(clip,j)
      function place(n) {
        button.style.left=x(n)+'px'
        button.style.top=(23-8*(key.zoom-1))+'px'
        button.title='Camera · '+label(key.zoom)+' · Frame '+n
        button.setAttribute('aria-label',button.title)
        button.dataset.frame=n
      }
      place(key.frame)
      let drag
      button.onpointerdown=e=>{
        if (!e.isPrimary || e.button!==0) return
        drag={id:e.pointerId,x:e.clientX,n:key.frame}
        button.setPointerCapture(e.pointerId)
        button.classList.add('cam-drag')
      }
      button.onpointermove=e=>{
        if (drag?.id!==e.pointerId) return
        drag.n=limit(dragFrames(clip,key.frame,Math.round((e.clientX-drag.x)/scale)),min,max)
        place(drag.n)
      }
      button.onpointerup=button.onpointercancel=button.onlostpointercapture=e=>{
        if (drag?.id!==e.pointerId) return
        const n=drag.n
        drag=null
        button.classList.remove('cam-drag')
        if (e.type==='pointerup') choose(i,j,n)
        else place(key.frame)
      }
      button.onclick=e=>{if (!e.detail) choose(i,j)}
      lane.append(button)
    })
  })
}
