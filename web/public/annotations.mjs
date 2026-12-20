import { activeAt,clamp,hasText,labelOf,maxAnnotations,paintMark } from './annotation-plan.mjs'
import { icon } from './ui.mjs'
import { offsetAt,dragFrames } from './cut-plan.mjs'

const $=id=>document.getElementById('ann-'+id)
const stage=$('stage'),video=document.getElementById('cut-video')
const symbols={arrow:'northeast',text:'type',callout:'callout',highlight:'outline',image:'frame'}
const tools=[...$('tools').querySelectorAll('[data-mark]')]
const defaults={
  text:{x:.5,y:.82,u:.5,v:.82,text:'Add a label'},
  callout:{x:.38,y:.36,u:.65,v:.55,text:'Click here'},
  arrow:{x:.35,y:.6,u:.61,v:.35},
  highlight:{x:.31,y:.38,u:.69,v:.62}
}
const limit=n=>clamp(n,0,1)
const inBox=(x,y,b)=>x>=b.x && x<=b.x+b.w && y>=b.y && y<=b.y+b.h

// Drag a whole shape, the tail or tip of an arrow, a callout pin, or a corner.
function shifted(m,part,dx,dy) {
  let {x,y,u,v}=m
  if (part==='body' && (hasText(m.type)||m.type==='image')) {
    x=limit(x+dx)
    y=limit(y+dy)
  } else if (part==='body') {
    dx=clamp(dx,-Math.min(x,u),1-Math.max(x,u))
    dy=clamp(dy,-Math.min(y,v),1-Math.max(y,v))
    x+=dx; y+=dy; u+=dx; v+=dy
  } else if (m.type==='highlight') {
    if (part.includes('w')) x=clamp(x+dx,0,u-.01)
    else u=clamp(u+dx,x+.01,1)
    if (part.includes('n')) y=clamp(y+dy,0,v-.01)
    else v=clamp(v+dy,y+.01,1)
  } else if (part==='tail') {
    x=limit(x+dx); y=limit(y+dy)
  } else {
    u=limit(u+dx); v=limit(v+dy)
  }
  if (m.type==='arrow' && Math.hypot(x-u,y-v)<.01) return m
  return {...m,x:limit(x),y:limit(y),u:limit(u),v:limit(v)}
}

export function setupAnnotations({commit,seek,focus,returnToSource,brand}) {
  let clip,meta,frame,selected=0,editing=false,drag,boxes=[]
  const marks=()=>clip?.annotations || []
  const current=()=>marks()[selected]
  const canEdit=()=>!!meta && !!clip && !clip.card
  const inRange=()=>canEdit() && frame>=clip.first && frame<=clip.last
  const local=n=>clamp(Math.round(n),clip.first,clip.last)
  function paint() {
    const view=canEdit() && (editing || marks().length)
    stage.hidden=!view
    if (!view) return
    const w=stage.width,h=stage.height,ctx=stage.getContext('2d')
    ctx.clearRect(0,0,w,h)
    boxes=[]
    let handles=[]
    for (const [i,mark] of marks().entries()) {
      if (!activeAt(mark,frame)) continue
      const m=drag?.index===i?drag.value:mark
      const box=paintMark(ctx,m,w,h)
      boxes.push({i,box,m})
      if (!editing || selected!==i || !video.paused) continue
      const x=m.x*w,y=m.y*h,u=m.u*w,v=m.v*h
      if (m.type==='highlight') handles=[[x,y,'nw'],[u,y,'ne'],[x,v,'sw'],[u,v,'se']]
      else if (m.type==='arrow') handles=[[x,y,'tail'],[u,v,'tip']]
      else if (m.type==='callout') handles=[[u,v,'tip']]
      if (hasText(m.type)) {
        const scale=w/Math.max(1,stage.clientWidth)
        ctx.save()
        ctx.setLineDash([4*scale,3*scale])
        ctx.strokeStyle='#3d69cc'
        ctx.lineWidth=1.5*scale
        ctx.strokeRect(box.x,box.y,box.w,box.h)
        ctx.restore()
      }
    }
    const ratio=w/Math.max(1,stage.clientWidth)
    for (const [x,y,part] of handles) {
      ctx.beginPath()
      ctx.arc(x,y,(matchMedia('(pointer:coarse)').matches?8:5)*ratio,0,2*Math.PI)
      ctx.fillStyle='#fff'
      ctx.fill()
      ctx.lineWidth=2*ratio
      ctx.strokeStyle='#3464bc'
      ctx.stroke()
      boxes.push({i:selected,part,x,y})
    }
  }
  function resize() {
    if (!meta || !video.clientWidth || !video.clientHeight) return
    const scale=Math.min(video.clientWidth/meta.width,video.clientHeight/meta.height)
    stage.style.width=meta.width*scale+'px'
    stage.style.height=meta.height*scale+'px'
    const density=1800/Math.max(meta.width,meta.height)
    const width=Math.max(1,Math.round(meta.width*density)),height=Math.max(1,Math.round(meta.height*density))
    if (stage.width!==width || stage.height!==height) {stage.width=width;stage.height=height}
    paint()
  }
  new ResizeObserver(resize).observe(video)
  function hit(e) {
    const b=stage.getBoundingClientRect()
    const x=(e.clientX-b.left)*stage.width/b.width,y=(e.clientY-b.top)*stage.height/b.height
    const near=(e.pointerType==='touch'?22:14)*stage.width/b.width
    let handle,distance=near
    for (const item of [...boxes].reverse()) {
      const {m,box,i,part}=item
      if (part) {
        const delta=Math.hypot(x-item.x,y-item.y)
        if(delta<distance){handle=item;distance=delta}
      } else if(handle) {
        return handle
      } else if (m.type==='arrow') {
        const dx=box.w,dy=box.h,t=limit(((x-box.x)*dx+(y-box.y)*dy)/(dx*dx+dy*dy))
        if (Math.hypot(x-box.x-t*dx,y-box.y-t*dy)<near) return {i,part:'body'}
      } else if (inBox(x,y,box)) return {i,part:'body'}
    }
  }
  function clock(n) {
    frame=n
    if (!canEdit()) return
    const disabled=!inRange() || marks().length>=maxAnnotations
    for (const button of tools) button.disabled=disabled
    if($('image'))$('image').disabled=disabled
    $('in').disabled=$('out').disabled=!inRange()
    $('jump').disabled=current()?.first===frame
    for(const button of $('adjust').querySelectorAll('button'))button.disabled=!current()||!activeAt(current(),frame)
    const help=!inRange()?'Seek inside the selected trim to add an annotation.':
      !marks().length?'Choose a tool to add a mark at this frame.':
      current() && hasText(current().type) && !current().text.trim()?'Enter a label or remove this annotation to preview and export.':
      current() && offsetAt(clip,current().first)===offsetAt(clip,current().last+1)?'This speed skips the entire annotation. Extend its range or freeze this frame.':
      !current() || !activeAt(current(),frame)?'Use Go to start to see the selected mark.':
      current().type==='text'?'Drag the label on the video or use the arrow keys to position it.':
      current().type==='callout'?'Drag the label and its pin separately on the video.':
      'Drag on the video to move. Use the white handles to adjust the shape.'
    if ($('help').textContent!==help) $('help').textContent=help
    paint()
  }
  function refresh() {
    selected=clamp(selected,0,Math.max(0,marks().length-1))
    const mark=current()
    $('count').textContent=marks().length+' / '+maxAnnotations
    $('fields').hidden=!mark || !canEdit()
    $('list').replaceChildren(...marks().map((m,i)=>{
      const button=document.createElement('button')
      button.innerHTML=icon(symbols[m.type])+'<span></span><small></small>'
      button.firstElementChild.style.color=m.color
      button.querySelector('span').textContent=labelOf(m)
      button.querySelector('small').textContent=m.first+' – '+m.last
      button.setAttribute('aria-pressed',String(i===selected))
      button.onclick=()=>select(i,m.first)
      return button
    }))
    if (!canEdit()) {
      for (const b of tools) b.disabled=true
      $('help').textContent='Select a recording on the timeline to annotate it.'
      paint()
      return
    }
    if (mark) {
      $('label').hidden=!hasText(mark.type)
      $('color').closest('label').hidden=mark.type==='image'
      if ($('text').value!==(mark.text || '')) $('text').value=mark.text || ''
      $('color').value=mark.color
      $('size').value=mark.size
      $('percent').textContent=mark.size+'%'
      for (const edge of ['first','last']) {
        $(edge).min=clip.first
        $(edge).max=clip.last
        $(edge).value=mark[edge]
      }
    }
    clock(frame)
  }
  function select(i,n) {
    selected=i
    seek(n)
    refresh()
  }
  function change(fields,group) {
    if (!current()) return
    Object.assign(current(),fields)
    commit(group)
  }
  function panel(on) {
    editing=on
    if (on) {
      returnToSource()
      video.pause()
    }
    stage.tabIndex=on?0:-1
    stage.classList.toggle('moving',on)
    video.controls=!on
    resize()
    refresh()
  }
  for (const button of tools) button.onclick=()=>{
    if (!inRange() || marks().length>=maxAnnotations) return
    const type=button.dataset.mark
    seek(frame)
    const list=clip.annotations??=[]
    selected=list.length
    const pos=defaults[type]
    const shift=(list.filter(m=>m.type===type && activeAt(m,frame)).length%4)*.09
    list.push({...pos,y:pos.y-shift,v:pos.v-shift,type,first:frame,last:local(frame+89),color:brand() || '#d92d32',size:100})
    commit()
    if (hasText(type)) {
      $('text').focus({preventScroll:true})
      $('text').select()
    } else stage.focus({preventScroll:true})
    if (matchMedia('(max-width:1000px)').matches) stage.scrollIntoView({block:'center'})
  }
  $('text').oninput=()=>change({text:$('text').value},'annotation-'+selected)
  $('color').oninput=()=>change({color:$('color').value},'color-'+selected)
  $('size').oninput=()=>change({size:+$('size').value},'size-'+selected)
  function timing(edge,n) {
    const m=current(),value=local(n)
    seek(value)
    change(edge==='first'?{first:value,last:Math.max(value,m.last)}:{first:Math.min(value,m.first),last:value})
  }
  for (const edge of ['first','last']) $(edge).onchange=()=>timing(edge,+$(edge).value)
  $('in').onclick=()=>timing('first',frame)
  $('out').onclick=()=>timing('last',frame)
  $('jump').onclick=()=>seek(current().first)
  $('return').onclick=returnToSource
  $('remove').onclick=()=>{
    clip.annotations.splice(selected,1)
    if (!marks().length) delete clip.annotations
    commit()
  }
  stage.onpointerdown=e=>{
    if (!editing || !e.isPrimary || e.button!==0 || drag) return
    video.pause()
    const target=hit(e)
    if (!target) return
    selected=target.i
    drag={pointer:e.pointerId,index:selected,part:target.part,original:current(),value:current(),x:e.clientX,y:e.clientY}
    stage.setPointerCapture(e.pointerId)
    refresh()
  }
  stage.onpointermove=e=>{
    if (!drag) {stage.style.cursor=hit(e)?'move':'default';return}
    if (drag.pointer!==e.pointerId) return
    drag.value=shifted(drag.original,drag.part,(e.clientX-drag.x)/stage.clientWidth,(e.clientY-drag.y)/stage.clientHeight)
    paint()
  }
  stage.onpointerup=stage.onpointercancel=stage.onlostpointercapture=e=>{
    if (!drag || e.pointerId!==drag.pointer) return
    const d=drag
    drag=null
    if (e.type==='pointerup' && current()===d.original) change(d.value)
    else paint()
  }
  for(const button of $('adjust').querySelectorAll('button')){
    button.onclick=()=>{
      if(!current()||!activeAt(current(),frame)||drag||!canEdit())return
      const [x,y]=button.dataset.offset.split(',').map(Number)
      change(shifted(current(),'body',x/meta.width,y/meta.height))
    }
  }
  stage.onkeydown=e=>{
    const dir={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key]
    if (!dir || !current() || !activeAt(current(),frame)) return
    e.preventDefault()
    const speed=e.shiftKey?10:1
    change(shifted(current(),e.altKey && current().type!=='text'?'se':'body',
      dir[0]*speed/meta.width,dir[1]*speed/meta.height))
  }
  function draw(next,source,n) {
    if (clip!==next) {
      drag=null
      selected=0
    }
    clip=next
    meta=source
    frame=n
    resize()
    refresh()
  }
  return {panel,draw,clock,busy:()=>!!drag,
    image(asset){
      if(!inRange()||marks().length>=maxAnnotations)throw Error('Select a frame inside the clip with space for another overlay.')
      const list=clip.annotations??=[]
      selected=list.length
      list.push({type:'image',asset,x:.5,y:.5,u:.5,v:.5,size:100,color:'#5963bc',first:frame,last:local(frame+89)})
      commit()
    },
    async choose(i,j,value) {
      await focus(i,j,value)
      if (!canEdit() || !marks()[j]) return
      selected=j
      $('tab').click()
      refresh()
    }}
}

// Every clip gets one row per annotation. The same row can be reused in
// adjacent chapters because each range belongs to a single recording.
export function drawAnnotationLanes(clips,layout,choose) {
  const container=$('lanes')
  container.replaceChildren()
  clips.forEach((clip,i)=>clip.annotations?.forEach((mark,j)=>{
    if (!container.children[j]) container.append(document.createElement('div'))
    const bar=document.createElement('button')
    bar.className='ann-bar'
    bar.dataset.kind=mark.type
    bar.style.setProperty('--mark',mark.color)
    bar.innerHTML='<i data-edge="first"></i><span></span><i data-edge="last"></i>'
    bar.querySelector('span').textContent=labelOf(mark)
    const {left,scale}=layout[i]
    function place({first,last}) {
      const start=offsetAt(clip,first)
      const width=(offsetAt(clip,last+1)-start)*scale
      bar.style.left=left+Math.min(layout[i].width-scale,start*scale)+'px'
      bar.style.width=width+'px'
      bar.classList.toggle('narrow',width<38)
      bar.title=labelOf(mark)+' · Frames '+first+'–'+last+(width?'':' · Skipped at this speed')
      bar.setAttribute('aria-label',bar.title)
    }
    place(mark)
    let gesture
    bar.onpointerdown=e=>{
      if (!e.isPrimary || e.button!==0) return
      bar.setPointerCapture(e.pointerId)
      gesture={id:e.pointerId,edge:e.target.dataset.edge,x:e.clientX}
      bar.classList.add('ann-drag')
    }
    bar.onpointermove=e=>{
      if (gesture?.id!==e.pointerId) return
      const delta=Math.round((e.clientX-gesture.x)/scale)
      let {first,last}=mark
      if (gesture.edge==='first') first=clamp(dragFrames(clip,first,delta),clip.first,last)
      else if (gesture.edge==='last') last=clamp(dragFrames(clip,last,delta),first,clip.last)
      else {
        const n=clamp(dragFrames(clip,first,delta)-first,clip.first-first,clip.last-last)
        first+=n
        last+=n
      }
      gesture.range={first,last}
      place(gesture.range)
    }
    bar.onpointerup=bar.onpointercancel=bar.onlostpointercapture=e=>{
      if (gesture?.id!==e.pointerId) return
      const {range}=gesture
      gesture=null
      bar.classList.remove('ann-drag')
      if (e.type==='pointerup') choose(i,j,range)
      else place(mark)
    }
    bar.onclick=e=>{if (!e.detail) choose(i,j)}
    container.children[j].append(bar)
  }))
}
