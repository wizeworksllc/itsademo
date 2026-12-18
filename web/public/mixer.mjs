import { tracks,trackLabel,trackRange,samplesPerFrame } from './mix-plan.mjs'
import { icon } from './ui.mjs'

const $=id=>document.getElementById('mix-'+id)
const seconds=frames=>Number((frames/30).toFixed(2))
const duration=samples=>Number((samples/48000).toFixed(2))+' s'

export function setupMixer({upload,position,change,onPanel}) {
  let mix={original:100},frames=0
  const tabs=[...document.querySelectorAll('.mix-tabs button')]
  function show(mode) {
    for (const tab of tabs) {
      const selected=tab.id===mode
      tab.setAttribute('aria-pressed',String(selected))
      document.getElementById(tab.getAttribute('aria-controls')).hidden=!selected
    }
    onPanel(mode)
  }
  for (const tab of tabs) tab.onclick=()=>show(tab.id)
  function update(key,fields) {
    change({...mix,[key]:{...mix[key],...fields}})
  }
  function bindLevel(input,commit) {
    input.oninput=()=>input.previousElementSibling.textContent=input.value+'%'
    input.onchange=()=>commit(input.valueAsNumber)
  }
  function level(input,volume) {
    input.value=volume
    input.oninput()
  }
  bindLevel($('original'),original=>change({...mix,original}))
  for (const key of tracks) {
    const label=trackLabel[key]
    const row=document.createElement('section')
    row.className='mix-row '+key
    row.innerHTML=`
      <div class="mix-head">
        <h4>${icon(key)}${label}</h4>
        <button id="mix-${key}-add"></button>
        <input type="file" id="mix-${key}-file" accept=".wav,.mp3,.m4a" hidden>
      </div>
      <div id="mix-${key}-options" hidden>
        <div class="mix-info"><span id="mix-${key}-info"></span>
          <button id="mix-${key}-remove" aria-label="Remove ${label}">Remove</button>
        </div>
        <div class="mix-level">
          <label for="mix-${key}-volume">Volume</label><output for="mix-${key}-volume"></output>
          <input id="mix-${key}-volume" aria-label="${label} volume" type="range" min="0" max="100">
        </div>
        <div class="mix-times">
          ${[['start','Start'],['fadeIn','Fade in'],['fadeOut','Fade out']].map(([field,name])=>
            `<label>${name} (s)<input id="mix-${key}-${field}" aria-label="${label} ${name.toLowerCase()} in seconds" type="number" min="0" max="${field==='start'?86400:60}" step="0.01"></label>`).join('')}
        </div>
        <div class="mix-actions">
          <button id="mix-${key}-here">Start at playhead</button>
          ${key==='music'?'<label><input type="checkbox" id="mix-loop"> Loop music</label>':''}
        </div>
        <small id="mix-${key}-warning" role="status" hidden></small>
      </div>`
    $('tracks').append(row)
    const file=$(key+'-file')
    $(key+'-add').onclick=()=>file.click()
    file.onchange=()=>{
      if (file.files[0]) upload(key,file.files[0])
      file.value=''
    }
    $(key+'-remove').onclick=()=>{
      const next={...mix}
      delete next[key]
      change(next)
      $(key+'-add').focus()
    }
    bindLevel($(key+'-volume'),volume=>update(key,{volume}))
    for (const field of ['start','fadeIn','fadeOut']) {
      const input=$(key+'-'+field)
      input.onchange=()=>{
        const value=Math.max(0,Math.min(+input.max,+input.value))
        update(key,{[field]:Math.round(30*value)})
      }
    }
    $(key+'-here').onclick=()=>update(key,{start:position()})
  }
  $('loop').onchange=()=>update('music',{loop:$('loop').checked})
  function attach(key,asset) {
    const music=key==='music'
    const settings=mix[key] || {volume:music?20:100,start:0,fadeIn:music?15:0,fadeOut:music?30:0,loop:music}
    change({...mix,[key]:{...settings,...asset}})
  }
  function draw(current,total,available) {
    mix=current || {original:100}
    frames=total
    $('tab').disabled=!available
    $('tab').title=available?'Adjust recording volume, voiceover and music':'Add a recording to mix audio.'
    if (!available && !$('panel').hidden) show('mix-chapters')
    level($('original'),mix.original)
    for (const key of tracks) {
      const t=mix[key]
      const action=t?'Replace':'Add'
      $(key+'-add').textContent=action
      $(key+'-add').setAttribute('aria-label',action+' '+trackLabel[key])
      $(key+'-options').hidden=!t
      if (!t) continue
      const {samples}=trackRange(t,frames)
      const note=!samples?'Starts after the video ends. Move the start earlier.':
        !t.volume?'Muted at 0% volume.':samples<t.samples?'The video ends before this track finishes.':''
      $(key+'-warning').textContent=note
      $(key+'-warning').hidden=!note
      $(key+'-info').textContent=duration(t.samples)+(t.loop && samples>t.samples?' · Looping to end':
        samples<t.samples?' · '+duration(samples)+' used':' · Plays once')
      level($(key+'-volume'),t.volume)
      for (const field of ['start','fadeIn','fadeOut']) $(key+'-'+field).value=seconds(t[field])
      if (key==='music') $('loop').checked=t.loop
    }
  }
  return {draw,attach,chapters:()=>show('mix-chapters')}
}

// Map each waveform column back through the chapter layout. Short chapters
// can occupy more space than their duration suggests at Fit zoom.
export function drawLanes(container,mix,frames,pixel,layout) {
  container.replaceChildren()
  for (const key of tracks) {
    const t=mix?.[key]
    if (!t) continue
    const {samples,fadeIn,fadeOut}=trackRange(t,frames)
    if (!samples) continue
    const left=pixel(t.start),width=pixel(t.start+samples/samplesPerFrame)-left
    const lane=document.createElement('button')
    lane.className='mix-lane '+key
    lane.style.marginLeft=left+'px'
    lane.style.width=width+'px'
    lane.title=trackLabel[key]+' · '+seconds(t.start)+' s · '+t.volume+'%'
    lane.setAttribute('aria-label','Edit '+lane.title)
    let gesture,moved=false
    lane.onpointerdown=e=>{
      if(!e.isPrimary||e.button!==0)return
      lane.setPointerCapture(e.pointerId)
      gesture={id:e.pointerId,x:e.clientX}
      moved=false
    }
    lane.onpointermove=e=>{
      if(gesture?.id!==e.pointerId)return
      const delta=e.clientX-gesture.x
      if(!moved&&Math.abs(delta)<4)return
      moved=true
      const x=left+delta
      const p=layout[Math.max(0,layout.findLastIndex(p=>p.left<=x))]
      const start=Math.min(frames-1,Math.max(0,Math.round(p.start+(x-p.left)/p.scale)))
      gesture.start=start
      lane.style.marginLeft=pixel(start)+'px'
      lane.style.width=pixel(Math.min(frames,start+samples/samplesPerFrame))-pixel(start)+'px'
    }
    lane.onpointerup=lane.onpointercancel=lane.onlostpointercapture=e=>{
      if(gesture?.id!==e.pointerId)return
      const {start}=gesture
      gesture=null
      lane.style.marginLeft=left+'px'
      lane.style.width=width+'px'
      if(moved&&e.type==='pointerup'){
        const field=$(key+'-start')
        field.value=seconds(start)
        field.onchange()
      }
    }
    lane.onclick=e=>{
      if(moved&&e.detail)return
      $('tab').click()
      $(key+'-volume').focus({preventScroll:true})
      if (matchMedia('(max-width:1000px)').matches) $('tab').scrollIntoView({block:'center'})
    }
    const canvas=document.createElement('canvas')
    const columns=Math.min(4096,Math.ceil(width/3))
    canvas.width=columns*3
    canvas.height=32
    const ctx=canvas.getContext('2d')
    lane.append(canvas)
    container.append(lane)
    ctx.fillStyle=getComputedStyle(lane).color
    let chapter=0
    for(let i=0;i<columns;i++) {
      const x=left+width*(i+.5)/columns
      while (chapter+1<layout.length && layout[chapter+1].left<=x) chapter++
      const p=layout[chapter]
      const sample=(p.start+(x-p.left)/p.scale-t.start)*samplesPerFrame
      const idx=Math.floor((sample%t.samples)*256/t.samples)
      const peak=parseInt(t.peaks?.[idx] || '0',16)
      const fade=Math.min(1,sample/Math.max(1,fadeIn),(samples-sample)/Math.max(1,fadeOut))
      const height=Math.max(1,Math.round(peak*fade*Math.sqrt(t.volume/100)))
      ctx.fillRect(i*3,16-height,2,height*2)
    }
    if (width>90) {
      const title=document.createElement('span')
      title.textContent=trackLabel[key]
      lane.append(title)
    }
  }
}
