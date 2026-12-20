import { icon } from './ui.mjs'
import { maskLimit,validatePlan } from './mask-plan.mjs'
import { request } from './record.mjs'

const $ = id=>document.getElementById('mask-'+id)
const dialog = document.getElementById('masks')
const video = $('video'), surface = $('surface')
const submit = document.getElementById('render-masks')
const exportPlan = document.getElementById('export-masks')
const clamp = (n,min,max)=>Math.min(max,Math.max(min,Math.round(n)))
const pct = value=>value*100+'%'
const fps = 30
const fields = ['x','y','width','height','color']
const empty = ()=>({x:0,y:0,width:1,height:1,color:'#191a1f'})

export function setupMasks({save,download,mask,canLeave,copy,present=panel=>panel.showModal()}) {
  let active,plan,selected,frame,drag,animation
  if (copy) {
    exportPlan.hidden=true
    $('warning').textContent='The copy is silent. Check every frame where private details appear, including captions. The original stays in your workspace unchanged.'
  }
  const range = ()=>plan.ranges[selected]
  const box = ()=>range().boxes[0]
  function warn(message='') {
    $('notice').textContent = message
    $('notice').hidden = !message
  }
  function paint() {
    $('split').disabled=!!drag||!range()||plan.ranges.length>=maskLimit||frame<=range().first||frame>range().last
    surface.replaceChildren(...plan.ranges.flatMap(({first,last,boxes:[b]},i)=>{
      if (frame<first || frame>last) return []
      const el = document.createElement('div')
      el.dataset.index = i
      el.className = 'mask-box'
      Object.assign(el.style,{left:pct(b.x/plan.width),top:pct(b.y/plan.height),
        width:pct(b.width/plan.width),height:pct(b.height/plan.height),background:b.color})
      if (i===selected && video.paused) {
        el.classList.add('selected')
        el.append(document.createElement('span'))
      }
      return [el]
    }))
    const marker = $('track').firstElementChild
    marker.hidden = !range()
    if (range()) {
      marker.style.left = pct(range().first/plan.frames)
      marker.style.width = pct((range().last-range().first+1)/plan.frames)
    }
  }
  function clock(next) {
    frame = clamp(next,0,plan.frames-1)
    $('scrub').value = frame
    if (document.activeElement!==$('frame')) $('frame').value = frame
    $('time').textContent = Math.floor(frame/1800)+':'+((frame%1800)/fps).toFixed(2).padStart(5,'0')
    $('prev').disabled = frame===0
    $('next').disabled = frame===plan.frames-1
    paint()
  }
  function seek(next) {
    video.pause()
    clock(next)
    $('frame').value = frame
    video.currentTime = (frame+.5)/fps
  }
  function playback() {
    cancelAnimationFrame(animation)
    const paused = video.paused
    $('play').innerHTML = icon(paused?'play':'pause')
    $('play').setAttribute('aria-label',paused?'Play':'Pause')
    paint()
    function tick() {
      if (!active || video.paused) return
      const next = Math.floor(video.currentTime*fps)
      if (next!==frame) clock(next)
      animation = requestAnimationFrame(tick)
    }
    if (!paused) tick()
  }
  function draw() {
    const count = plan.ranges.length
    $('count').textContent = 'Masks · '+count
    $('empty').hidden = !!count
    $('fields').hidden = !count
    $('copy').disabled = $('add').disabled = count>=maskLimit
    submit.disabled = exportPlan.disabled = !count || !!drag
    $('rows').replaceChildren(...plan.ranges.map((r,i)=>{
      const item = document.createElement('button')
      item.setAttribute('aria-pressed',String(i===selected))
      const color = document.createElement('span')
      color.style.background = r.boxes[0].color
      const frames = document.createElement('small')
      frames.textContent = r.first===0 && r.last===plan.frames-1?'Full video':r.first+' – '+r.last
      item.append(color,'Mask '+(i+1),frames)
      item.onclick = ()=>{ selected=i; seek(r.first); draw() }
      return item
    }))
    if (count) {
      const rows = $('rows'), item = rows.children[selected]
      if (item.offsetTop<rows.scrollTop) rows.scrollTop = item.offsetTop
      else if (item.offsetTop+item.offsetHeight>rows.scrollTop+rows.clientHeight)
        rows.scrollTop = item.offsetTop+item.offsetHeight-rows.clientHeight
      for (const key of fields) $(key).value = box()[key]
      for (const key of ['first','last']) $(key).value = range()[key]
      $('x').max = plan.width-box().width
      $('y').max = plan.height-box().height
      $('width').max = plan.width-box().x
      $('height').max = plan.height-box().y
      $('first').max = range().last
      $('last').min = range().first
    }
    paint()
  }
  function commit() {
    draw()
    if (plan.ranges.length) active.run.maskPlan = validatePlan(plan)
    else delete active.run.maskPlan
    $('save').textContent = copy?'In this tab only':save()?'Saved locally':'Unsaved · export your plan'
    if (plan.ranges.length) $('empty').hidden = true
  }
  function add(b) {
    selected = plan.ranges.push({first:0,last:plan.frames-1,boxes:[b]})-1
  }
  $('add').onclick = ()=>{
    video.pause()
    const w = Math.round(plan.width*.3), h = Math.round(plan.height*.1)
    add({...empty(),x:Math.floor((plan.width-w)/2),y:Math.floor((plan.height-h)/2),width:w,height:h})
    commit()
  }
  $('copy').onclick = ()=>{
    video.pause()
    const copy = structuredClone(range())
    const b = copy.boxes[0]
    b.y = b.y+b.height*2+10<=plan.height ? b.y+b.height+10 : Math.max(0,b.y-b.height-10)
    selected = plan.ranges.push(copy)-1
    seek(copy.first)
    commit()
  }
  $('remove').onclick = ()=>{
    plan.ranges.splice(selected,1)
    selected = Math.max(0,Math.min(selected,plan.ranges.length-1))
    commit()
  }
  for (const key of fields) $(key).onchange = ()=>{
    const input = $(key)
    box()[key] = key==='color'?input.value:clamp(Number(input.value),+input.min,+input.max)
    commit()
  }
  function boundary(key,value) {
    const r = range()
    const next = clamp(value,0,plan.frames-1)
    r[key] = next
    if (r.first>r.last) r[key==='first'?'last':'first'] = next
    seek(next)
    commit()
  }
  for (const key of ['first','last']) $(key).onchange = ()=>boundary(key,Number($(key).value))
  for(const edge of ['first','last'])$('see-'+edge).onclick=()=>{
    if(!range()||drag)return
    seek(range()[edge])
    $('frame').focus({preventScroll:true})
    $('video').scrollIntoView({block:'center'})
  }
  $('in').onclick = ()=>boundary('first',frame)
  $('out').onclick = ()=>boundary('last',frame)
  $('full').onclick = ()=>{range().first=0; range().last=plan.frames-1; commit()}
  $('split').onclick = ()=>{
    video.pause()
    const before=range()
    if(!before||drag||plan.ranges.length>=maskLimit||frame<=before.first||frame>before.last)return
    const after=structuredClone(before)
    after.first=frame
    before.last=frame-1
    plan.ranges.splice(selected+1,0,after)
    selected++
    commit()
    $('x').focus()
  }
  $('frame').onchange = ()=>seek(+$('frame').value)
  $('prev').onclick = ()=>seek(frame-1)
  $('next').onclick = ()=>seek(frame+1)
  $('scrub').oninput = ()=>seek(+$('scrub').value)
  $('play').onclick = ()=>{
    if (!video.paused) return video.pause()
    if (frame===plan.frames-1) seek(0)
    video.play().catch(()=>warn('Could not play this recording.'))
  }
  video.onplay = video.onpause = ()=>{if (active && plan) playback()}
  video.onended = ()=>{if (active) clock(plan.frames-1)}
  function point(e) {
    const bounds = surface.getBoundingClientRect()
    return {x:clamp((e.clientX-bounds.left)/bounds.width*plan.width,0,plan.width),
      y:clamp((e.clientY-bounds.top)/bounds.height*plan.height,0,plan.height)}
  }
  surface.onpointerdown = e=>{
    if (drag || e.button!==0 || !e.isPrimary) return
    video.pause()
    const p = point(e)
    const el = e.target.closest('.mask-box')
    if (el) selected = Number(el.dataset.index)
    else {
      if (plan.ranges.length>=maskLimit) return warn('Up to '+maskLimit+' masks per copy.')
      add({...empty(),x:Math.min(plan.width-1,p.x),y:Math.min(plan.height-1,p.y)})
    }
    drag = {id:e.pointerId,p,initial:{...box()},mode:!el?'draw':e.target===el?'move':'size'}
    surface.setPointerCapture(e.pointerId)
    draw()
  }
  surface.onpointermove = e=>{
    if (drag?.id!==e.pointerId) return
    const {initial:b,p,mode} = drag
    const {x,y} = point(e)
    if (mode==='draw') {
      Object.assign(box(),{x:Math.min(plan.width-1,p.x,x),y:Math.min(plan.height-1,p.y,y),
        width:Math.max(1,Math.abs(p.x-x)),height:Math.max(1,Math.abs(p.y-y))})
    } else if (mode==='move') {
      box().x = clamp(b.x+x-p.x,0,plan.width-b.width)
      box().y = clamp(b.y+y-p.y,0,plan.height-b.height)
    } else {
      box().width = clamp(b.width+x-p.x,1,plan.width-b.x)
      box().height = clamp(b.height+y-p.y,1,plan.height-b.y)
    }
    paint()
    for (const key of fields) $(key).value = box()[key]
  }
  surface.onpointerup = surface.onpointercancel = surface.onlostpointercapture = e=>{
    if (drag?.id!==e.pointerId) return
    if (drag.mode==='draw' && (e.type!=='pointerup' || box().width<3 || box().height<3)) {
      plan.ranges.pop()
      selected = Math.max(0,plan.ranges.length-1)
    } else if (e.type!=='pointerup') Object.assign(box(),drag.initial)
    drag = null
    commit()
  }
  exportPlan.onclick = ()=>download('privacy.masks.json',JSON.stringify(validatePlan(plan),null,2)+'\n')
  submit.onclick = ()=>{
    if (!active || drag || !canLeave()) return
    try {
      if (copy) {
        video.pause()
        return copy.render(active.take,validatePlan(plan))
      }
      mask(active.version,active.take,validatePlan(plan))
      dialog.close()
      document.getElementById('review').close()
    } catch (error) { warn(error.message) }
  }
  dialog.onclose = ()=>{
    active?.stop?.abort()
    cancelAnimationFrame(animation)
    active = plan = drag = null
    video.pause()
    video.removeAttribute('src')
    video.load()
    surface.replaceChildren()
  }
  return async ({take,version,report,movie})=>{
    movie.pause()
    const run = version.runs.find(r=>r.take===take)
    if (!run) return
    const item = active = {run,take,version,stop:copy?new AbortController():null}
    warn()
    dialog.querySelector('.mask-work').hidden = true
    submit.disabled = exportPlan.disabled = true
    $('save').textContent = 'Checking frames…'
    present(dialog)
    try {
      const meta = copy?await copy.inspect(take,report.output.sha256,item.stop.signal):
        await request(take,'mask-info',{sha256:report.output.sha256})
      if (active!==item || !dialog.open) return
      const {width,height,frames,sha256} = meta
      if (sha256!==report.output.sha256 || meta.finishedAt!==report.finishedAt) throw Error('Source changed. Reopen Review.')
      plan = {width,height,frames,sha256,ranges:[]}
      if (run.maskPlan) {
        if (Object.keys(plan).some(k=>k!=='ranges' && plan[k]!==run.maskPlan[k]))
          throw Error('The saved plan belongs to a different video.')
        plan = validatePlan(run.maskPlan)
      }
      selected = 0
      $('save').textContent = copy?'In this tab only':plan.ranges.length?'Saved locally':''
      $('size').textContent = width+' × '+height+' · 30 fps'
      $('stage').style.setProperty('--aspect',String(width/height))
      $('total').textContent = 'of '+(frames-1)
      $('scrub').max = $('frame').max = $('last').max = frames-1
      $('last').min = 0
      video.src = movie.currentSrc || movie.src
      dialog.querySelector('.mask-work').hidden = false
      seek(Math.floor(movie.currentTime*fps))
      playback()
      draw()
    } catch (error) {
      if (active===item) { $('save').textContent=''; warn(error.message) }
    }
  }
}
