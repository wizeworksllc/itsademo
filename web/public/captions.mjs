import { defaultCaptions,maxCues,missingLines,paintCaption,readSubtitles,subtitleFile,timestamp,validText } from './caption-plan.mjs'

const $=id=>document.getElementById('cap-'+id)
const seconds=n=>Number((n/30).toFixed(3))
const clamp=(v,min,max)=>Math.min(max,Math.max(min,v))
const label=n=>timestamp(n).slice(n>=108000?0:3,-1)
const currentAt=(cues,n)=>cues.findIndex(c=>n>=c.start && n<c.end)

export function setupCaptions({commit,seek,edit,suggest}) {
  let track=defaultCaptions(),selected=0,position=0,frames=0,active=-1,painted,revision=0
  const stage=$('stage'),lane=$('lane')
  const picked=()=>track.cues[selected]
  const status=text=>{
    $('status').hidden=!text
    $('status').textContent=text
  }
  const invalid=()=>track.cues.findIndex(c=>!validText(c.text))
  let timingKey,cutKey,requestId=0,suggestions,available=[]
  function showLines() {
    if (!suggestions || $('panel').hidden) return
    const {lines,estimated,unavailable}=suggestions
    available=missingLines(lines,track.cues)
    const count=available.length
    $('scenes').hidden=!count && !unavailable && (!!track.cues.length || !frames)
    $('use').hidden=$('preview').hidden=!count
    $('use').textContent='Add '+count+' scene '+(count===1?'caption':'captions')
    $('lines').replaceChildren(...available.map(c=>{
      const row=document.createElement('li'),time=document.createElement('small')
      time.textContent=label(c.start)
      row.append(time,c.text)
      return row
    }))
    const notes=[]
    if (count) {
      notes.push(track.cues.length?'Only scenes without captions will be added.':
        'Use the lines saved with each take, timed to this cut.')
      if (estimated) notes.push('Older takes use estimated times.')
    } else if (!unavailable && !track.cues.length) {
      notes.push('For automatic timing, use an original recording with scene lines and no masks or burned captions.')
    }
    if (unavailable) notes.push('Some scene times could not be verified. Reopen Captions to retry.')
    $('hint').textContent=notes.join(' ')
  }
  async function loadLines() {
    if ($('panel').hidden) return
    if (timingKey===cutKey) return showLines()
    const id=++requestId
    timingKey=cutKey
    suggestions=undefined
    available=[]
    $('scenes').hidden=true
    $('preview').open=false
    const result=await suggest()
    if (id!==requestId) return
    suggestions=result
    showLines()
  }
  $('use').onclick=()=>{
    if (!available.length) return
    const cues=[...track.cues,...available].sort((a,b)=>a.start-b.start)
    selected=cues.indexOf(available[0])
    change({...track,cues})
    choose(selected)
  }
  function message() {
    const bad=invalid()
    if (bad>=0) return status('Caption '+(bad+1)+' needs 1 to 3 lines of text without blank lines.')
    if (track.cues.at(-1)?.end>frames) return status('Some captions extend past the video. The MP4 stops at the end of the sequence. Subtitle files keep all lines.')
    status('')
  }
  function change(next,group) {
    edit()
    commit(next.cues.length?next:undefined,group)
  }
  function update(fields,group) {
    const cues=track.cues.slice()
    cues[selected]={...picked(),...fields}
    change({...track,cues},group)
  }
  function choose(i) {
    if (!track.cues[i]) return
    const at=track.cues[i].start
    selected=i
    $('tab').click()
    if (frames) seek(Math.min(frames-1,at))
    refresh()
  }
  function clock(n) {
    position=n
    const i=currentAt(track.cues,n)
    if (i!==active) {
      $('list').children[active]?.classList.remove('active')
      $('list').children[i]?.classList.add('active')
      active=i
    }
    const cue=track.burn && frames?track.cues[i]:undefined
    if (cue!==painted) {
      painted=cue
      stage.hidden=!cue
      if (cue) {
        const ctx=stage.getContext('2d')
        ctx.clearRect(0,0,stage.width,stage.height)
        paintCaption(ctx,track,cue.text,stage.width,stage.height)
      }
    }
    const split=i>=0 && n>track.cues[i].start && validText(track.cues[i].text)
    const action=split?'Split caption':'Add at playhead'
    if ($('add').lastElementChild.textContent!==action) $('add').lastElementChild.textContent=action
    $('add').disabled=!frames || track.cues.length>=maxCues || (i>=0 && !split)
    $('add').title=split?'Start a new line here and keep the current end time.':
      i>=0?'Seek further into this caption to split it.':'Add up to three seconds at this time.'
    const c=picked()
    if (!c) return
    $('in').disabled=!frames || n<(track.cues[selected-1]?.end || 0) || n>=c.end
    $('out').disabled=!frames || n<c.start || n>=(track.cues[selected+1]?.start??Infinity)
  }
  function refresh() {
    const {cues}=track
    selected=clamp(selected,0,Math.max(0,cues.length-1))
    const c=picked(),bad=invalid()
    $('empty').hidden=!!c
    $('fields').hidden=!c
    $('count').textContent=cues.length+' / '+maxCues
    $('import').disabled=!frames
    $('srt').disabled=$('vtt').disabled=bad>=0
    $('list').replaceChildren(...cues.map((item,i)=>{
      const button=document.createElement('button')
      const time=document.createElement('small'),text=document.createElement('span')
      time.textContent=label(item.start)
      text.textContent=item.text.trim() || 'Enter caption text'
      button.append(time,text)
      button.title=timestamp(item.start)+' – '+timestamp(item.end)
      button.classList.toggle('outside',item.end>frames)
      button.setAttribute('aria-pressed',String(i===selected))
      button.onclick=()=>choose(i)
      return button
    }))
    active=-1
    if (c) {
      const list=$('list'),row=list.children[selected]
      const y=row.offsetTop-list.firstElementChild.offsetTop
      if (y<list.scrollTop || y+row.offsetHeight>list.scrollTop+list.clientHeight) list.scrollTop=Math.max(0,y-40)
      if ($('text').value!==c.text) $('text').value=c.text
      for (const edge of ['start','end']) $(edge).value=seconds(c[edge])
      for (const key of ['position','theme','size']) $(key).value=track[key]
      $('burn').checked=track.burn
      $('note').textContent=track.burn?'Use Follow edits on the timeline to move captions with footage. Check the result with Play all.':
        'Captions stay out of the video and report. Download SRT or VTT to use them separately.'
    }
    message()
    clock(position)
    for (const [i,bar] of [...lane.children].entries()) bar.classList.toggle('chosen',i===selected)
  }
  $('add').onclick=()=>{
    if ($('add').disabled) return
    const cues=track.cues.slice()
    const at=cues.findIndex(c=>c.start>position)
    selected=at<0?cues.length:at
    const previous=cues[selected-1]
    const split=previous && previous.end>position
    const end=split?previous.end:Math.min(position+90,cues[selected]?.start??frames,frames)
    if (split) cues[selected-1]={...previous,end:position}
    cues.splice(selected,0,{start:position,end,text:''})
    change({...track,cues})
    $('text').focus()
  }
  $('text').oninput=()=>update({text:$('text').value},'caption-'+selected)
  $('remove').onclick=()=>change({...track,cues:track.cues.filter((_,i)=>i!==selected)})
  $('in').onclick=()=>update({start:position})
  $('out').onclick=()=>update({end:position+1})
  for (const edge of ['start','end']) $(edge).onchange=()=>{
    const n=Math.round($(edge).valueAsNumber*30),c=picked()
    const min=edge==='start'?track.cues[selected-1]?.end || 0:c.start+1
    const max=edge==='start'?c.end-1:track.cues[selected+1]?.start??10800000
    if (!Number.isSafeInteger(n) || n<min || n>max) {
      $(edge).value=seconds(c[edge])
      return status('Choose a time inside the gap between neighboring captions. End must be after start.')
    }
    update({[edge]:n})
    if (frames) seek(Math.min(frames-1,edge==='start'?n:n-1))
  }
  for (const key of ['theme','position','size','burn']) $(key).onchange=()=>{
    const value=key==='burn'?$(key).checked:key==='size'?+$(key).value:$(key).value
    change({...track,[key]:value})
  }
  $('import').onclick=()=>$('file').click()
  $('file').onchange=async()=>{
    const file=$('file').files[0],ticket=revision
    $('file').value=''
    if (!file) return
    try {
      if (file.size>1048576 || !/\.(srt|vtt)$/i.test(file.name)) throw Error('Choose a UTF-8 SRT or VTT file up to 1 MiB.')
      const cues=readSubtitles(new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer()))
      if (revision!==ticket || !document.getElementById('assembly').open) return
      const replaced=track.cues.length
      selected=0
      change({...track,cues})
      choose(0)
      if (replaced && cues.at(-1).end<=frames) status('Imported '+cues.length+' captions. Undo restores the previous track.')
    } catch (error) { status(error.message) }
  }
  for (const format of ['srt','vtt']) $(format).onclick=()=>{
    try {
      const link=document.createElement('a')
      link.href=URL.createObjectURL(subtitleFile(track,format))
      link.download='captions.'+format
      link.click()
      setTimeout(()=>URL.revokeObjectURL(link.href),30000)
    } catch (error) {status(error.message)}
  }
  function drawLane(pixel,layout) {
    lane.replaceChildren()
    lane.hidden=!track.cues.length || track.cues[0].start>=frames
    lane.classList.toggle('off',!track.burn)
    if (lane.hidden) return
    function tick(e) {
      const x=clamp(e.clientX-lane.getBoundingClientRect().left,0,pixel(frames))
      const p=layout.findLast(p=>p.left<=x) || layout[0]
      return Math.round(p.start+(x-p.left)/p.scale)
    }
    for (const [i,c] of track.cues.entries()) {
      if (c.start>=frames) break
      const bar=document.createElement('button')
      bar.className='cap-bar'
      bar.classList.toggle('chosen',i===selected)
      bar.innerHTML='<i data-edge="start"></i><span></span><i data-edge="end"></i>'
      bar.querySelector('span').textContent=c.text || 'Caption'
      const min=track.cues[i-1]?.end || 0,max=Math.min(frames,track.cues[i+1]?.start??frames)
      function place({start,end}) {
        const width=pixel(Math.min(end,frames))-pixel(start)
        bar.style.left=pixel(start)+'px'
        bar.style.width=width+'px'
        bar.classList.toggle('small',width<36)
        bar.title=timestamp(start)+' – '+timestamp(end)+' · '+c.text
        bar.setAttribute('aria-label',bar.title)
      }
      place(c)
      let gesture
      bar.onpointerdown=e=>{
        if (!e.isPrimary || e.button!==0) return
        bar.setPointerCapture(e.pointerId)
        gesture={id:e.pointerId,from:tick(e),edge:e.target.dataset.edge}
        bar.classList.add('cap-drag')
      }
      bar.onpointermove=e=>{
        if (gesture?.id!==e.pointerId) return
        const delta=tick(e)-gesture.from
        let {start,end}=c
        if (gesture.edge==='start') start=clamp(start+delta,min,Math.min(end,frames)-1)
        else if (gesture.edge==='end') end=clamp(Math.min(end,frames)+delta,start+1,max)
        else {
          const shift=clamp(delta,min-start,Math.max(0,max-end))
          start+=shift
          end+=shift
        }
        gesture.range=delta?{start,end}:undefined
        place(gesture.range || c)
      }
      bar.onpointerup=bar.onpointercancel=bar.onlostpointercapture=e=>{
        if (gesture?.id!==e.pointerId) return
        const {range}=gesture
        gesture=null
        bar.classList.remove('cap-drag')
        if (e.type!=='pointerup') return place(c)
        selected=i
        if (range) update(range)
        choose(i)
      }
      bar.onclick=e=>{if (!e.detail) choose(i)}
      lane.append(bar)
    }
  }
  return {clock,drawLane,
    get selected() {return selected},
    set selected(index) {selected=index},
    panel() {
      timingKey=undefined
      refresh()
      loadLines()
    },
    draw(next,total,meta,clips) {
      revision++
      if (next!==track) {
        if (!next) selected=0
        track=next || defaultCaptions()
      }
      frames=total
      const ratio=meta?meta.width/meta.height:16/9
      const width=Math.max(1,Math.round(1440*Math.min(1,ratio))),height=Math.max(1,Math.round(1440*Math.min(1,1/ratio)))
      if (stage.width!==width || stage.height!==height) {stage.width=width;stage.height=height}
      painted=null
      refresh()
      cutKey=JSON.stringify(clips.map(c=>[c.take,c.sha256,c.finishedAt,c.first,c.last,c.speed,c.freezes,c.frames]))
      loadLines()
    }
  }
}
