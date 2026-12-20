import { brandOf,lengthOf,totalFrames,maxClips,cuts } from './cut-plan.mjs'
import { maxCues,validText } from './caption-plan.mjs'
import { tracks,trackLabel } from './mix-plan.mjs'
import { followEdit } from './follow-edits.mjs'

const startAt=(cut,index)=>totalFrames(cut.clips.slice(0,index))
const clock=n=>Math.floor(n/1800)+':'+((n%1800)/30).toFixed(2).padStart(5,'0')
const title=(clip,i)=>(i+1)+' · '+(clip.title || 'Untitled')
// Keep one line when the same cue crosses several selected chapters. Two
// different cues with identical text remain distinct.
export function linesIn(cut,indices) {
  const lines=[]
  let offset=0,last
  for (const index of indices) {
    const start=startAt(cut,index),frames=lengthOf(cut.clips[index])
    for (const cue of cut.subtitles?.cues || []) {
      if (cue.end<=start || cue.start>=start+frames) continue
      const end=offset+Math.min(frames,cue.end-start)
      if (cue===last) lines.at(-1).end=end
      else lines.push({start:offset+Math.max(0,cue.start-start),end,text:cue.text})
      last=cue
    }
    offset+=frames
  }
  return lines
}

// Work on the edited clock. Keep the portions of crossing cues on both
// sides, even when inserting into the middle of a continuous sentence.
export function copyLines(current,saved,lines,at,removed,added) {
  if (!lines.length || lines.some(c=>!validText(c.text))) throw Error('Choose a chapter with finished caption text.')
  const left=[],right=[],end=at+removed,delta=added-removed
  let affected=0
  for (const cue of current.subtitles?.cues || []) {
    if (cue.start<at) left.push({...cue,end:Math.min(at,cue.end)})
    if (cue.end>end) right.push({...cue,start:Math.max(end,cue.start)+delta,end:cue.end+delta})
    if (cue.start<end && cue.end>at) affected++
  }
  const middle=lines.map(c=>({...c,start:c.start+at,end:c.end+at}))
  const cues=[...left,...middle,...right]
  if (cues.length>maxCues) throw Error('This would exceed the limit of '+maxCues+' captions.')
  if (cues.at(-1).end>10800000) throw Error('Caption timing would exceed the editor limit.')
  return {subtitles:{...(current.subtitles || saved.subtitles),cues},selection:left.length,affected}
}

export function reuseChapter(current,saved,{from,index,through=index,mode,captions,follow,brand}) {
  const indices=Array.isArray(from)?[...new Set(from)].sort((a,b)=>a-b):[from]
  if (!indices.length) throw Error('Select at least one saved chapter.')
  const replace=mode==='replace'
  if (indices.some(i=>!Number.isInteger(i) || !saved.clips[i]) || !Number.isInteger(index) ||
      index<0 || index>current.clips.length || (replace && (!Number.isInteger(through) || through<index || !current.clips[through])))
    throw Error('Choose a chapter and a destination.')
  const prior=replace?current.clips.slice(index,through+1):[]
  const count=current.clips.length-prior.length+indices.length
  if (count>maxClips) throw Error('This edit has '+count+' chapters. The limit is '+maxClips+'. Select fewer chapters or replace a longer range.')
  const transition=current.clips[0]?.transition || 'cut'
  const artwork=brandOf(current.clips) || brand || brandOf(saved.clips)
  const incoming=indices.map((source,i)=>{
    const clip=structuredClone(saved.clips[source])
    // Feedback belongs to the destination review. Only one-to-one
    // replacements of the same recording keep a target's identity.
    delete clip.reviewIndex
    const target=prior.length===indices.length?prior[i]:null
    if (!clip.card && target?.take===clip.take && target.sha256===clip.sha256 && target.reviewIndex!==undefined)
      clip.reviewIndex=target.reviewIndex
    if (transition==='cut') delete clip.transition
    else clip.transition=transition
    if (clip.card || transition!=='cut') clip.brand=artwork
    else delete clip.brand
    if (!clip.card) cuts([clip])
    return clip
  })
  const clips=current.clips.slice()
  clips.splice(index,prior.length,...incoming)
  if (prior.some(c=>!c.card) && !clips.some(c=>!c.card))
    throw Error('Keep at least one recording. Insert the cards instead.')
  const at=startAt(current,index)
  const edit={type:mode,index,removed:prior.length,added:incoming.length}
  const result=followEdit({before:current.clips,after:clips,edit,
    mix:current.mix,subtitles:current.subtitles,selection:current.selection,
    follow:{...follow,captions:captions==='follow'}})
  if (result.notice) throw Error(result.notice)
  const next={...current,clips,index,offset:0,mix:result.mix,subtitles:result.subtitles,selection:result.selection}
  let affected=0
  if (captions==='copy') {
    const copy=copyLines(current,saved,linesIn(saved,indices),at,totalFrames(prior),totalFrames(incoming))
    next.subtitles=copy.subtitles
    next.selection=copy.selection
    affected=copy.affected
  }
  return {next,at,affected,incoming,removed:prior.length}
}

export function buildChapterList(list,clips,active,unmasked) {
  list.replaceChildren(...clips.map((clip,i)=>{
    const row=document.createElement('label'),box=document.createElement('input')
    const text=document.createElement('span'),length=document.createElement('time')
    box.type='checkbox'
    box.checked=i===active
    text.textContent=title(clip,i)
    if (unmasked(clip)) {
      const warning=document.createElement('small')
      warning.textContent='Unmasked original'
      text.append(warning)
    }
    length.textContent=clock(lengthOf(clip))
    row.append(box,text,length)
    return row
  }))
}

export function setupChapterReuse({playback,unmasked,settings,verify,apply,compare}) {
  const dialog=document.getElementById('chapter-reuse')
  const $=key=>document.getElementById('reuse-'+key)
  let saved,current,proposal,job
  const boxes=()=>[...$('list').querySelectorAll('input')]
  const selected=()=>$('selection').hidden?[$('source').selectedIndex]:
    boxes().flatMap((box,i)=>box.checked?[i]:[])
  function multiple(on) {
    if (on) buildChapterList($('list'),saved.clips,$('source').selectedIndex,unmasked)
    else if (!$('selection').hidden && selected().length) $('source').selectedIndex=selected()[0]
    $('source').hidden=on
    $('selection').hidden=!on
    $('multiple').setAttribute('aria-expanded',String(on))
    $('multiple').textContent=on?'Select one':'Select multiple'
    $('heading').textContent=on?'Use chapters':'Use chapter'
    $('label').textContent=on?'Saved chapters':'Saved chapter'
  }
  function selectionChanged() {
    $('original').checked=false
    draw()
  }
  $('multiple').onclick=()=>{
    multiple($('selection').hidden)
    selectionChanged()
    $('list').querySelector(':checked')?.scrollIntoView({block:'nearest'})
  }
  $('all').onclick=$('clear').onclick=e=>{
    for (const box of boxes()) box.checked=e.currentTarget===$('all')
    selectionChanged()
  }
  $('list').onchange=$('source').onchange=selectionChanged
  function error(message='') {
    $('error').hidden=!message
    $('error').textContent=message
  }
  function busy(value) {
    for (const control of dialog.querySelectorAll('select,input,#reuse-multiple,#reuse-all,#reuse-clear')) control.inert=value
    $('preview').disabled=$('apply').disabled=value
    const action=$('mode').value==='insert'?'Insert':'Replace'
    const batch=selected().length>1 || ($('mode').value==='replace' && $('through').selectedIndex>0)
    $('apply').textContent=value?'Checking…':action+(batch?' chapters':' chapter')
  }
  function draw() {
    if (job) return
    const from=selected()
    const index=$('target').selectedIndex,mode=$('mode').value
    const through=mode==='replace'?index+$('through').selectedIndex:index
    const origin=from.length===1?'Saved chapter '+(from[0]+1):from.length+' saved chapters'
    const destination=mode==='insert'?(index===0?'at the beginning':'after chapter '+index):
      'replacing chapter '+(index+1)+(through>index?' through '+(through+1):'')
    $('route').textContent=from.length?origin+' → Current edit, '+destination+'.':'Choose at least one saved chapter.'
    $('count').textContent=from.length+' selected · '+clock(totalFrames(from.map(i=>saved.clips[i])))
    const lines=linesIn(saved,from)
    const captions=$('captions'),copy=captions.querySelector('[value=copy]')
    copy.disabled=!lines.length
    copy.textContent=lines.length?'Use saved captions ('+lines.length+')':'No saved captions here'
    if (!lines.length && captions.value==='copy') captions.value='fixed'
    $('lines').hidden=!lines.length && !current.subtitles?.cues.length
    $('caption-note').hidden=captions.value!=='copy'
    const exposed=from.filter(i=>unmasked(saved.clips[i])).map(i=>i+1)
    $('risk').hidden=!exposed.length
    $('risk-text').textContent='Use unmasked footage from saved '+(exposed.length===1?'chapter ':'chapters ')+exposed.join(', ')+'. Private details may be visible.'
    $('result').hidden=true
    $('compare').replaceChildren()
    error()
    busy(false)
    proposal=null
    try {
      const follow=Object.fromEntries(tracks.map(key=>[key,$(key).checked]))
      proposal=reuseChapter(current,saved,{from,index,through,mode,captions:captions.value,follow,brand:settings().brand})
      const {next,at,affected,removed}=proposal
      const changes=[]
      if (from.length>1 || removed>1) {
        const location=removed>1?'Replaces chapters '+(index+1)+'–'+(through+1):
          removed?'Replaces chapter '+(index+1):'Inserts '+from.length+' chapters'
        changes.push(location+' at '+clock(at)+'. '+next.clips.length+(next.clips.length===1?' chapter':' chapters')+' in the new cut.')
        if (captions.value==='follow' && removed>0 && removed!==from.length)
          changes.push('Current lines scale across the full replacement.')
      } else changes.push('Starts at '+clock(at)+'.')
      $('duration').textContent='Duration '+clock(totalFrames(current.clips))+' → '+clock(totalFrames(next.clips))
      if (captions.value==='copy') {
        const impact=!affected?'':mode==='insert'?'The line at the insertion point splits. ':
          'The saved text replaces the overlapping parts of '+affected+(affected===1?' line. ':' lines. ')
        $('caption-note').textContent=impact+(current.subtitles?'Later lines shift with the edit and keep your caption style.':'The saved caption style comes with the lines.')
      }
      if (JSON.stringify(current.subtitles)!==JSON.stringify(next.subtitles)) $('compare').append(compare(current,next))
      for (const key of tracks) if (next.mix?.[key] && current.mix[key].start!==next.mix[key].start)
        changes.push(trackLabel[key]+' moves to '+clock(next.mix[key].start)+'.')
      changes.push('The current brand, transitions and audio mix stay in use.')
      $('impact').textContent=changes.join(' ')
      $('result').hidden=false
      $('preview').disabled=!next.clips.some(c=>!c.card)
      $('apply').disabled=!$('risk').hidden && !$('original').checked
    } catch (e) {
      $('apply').disabled=$('preview').disabled=true
      $('caption-note').hidden=true
      error(e.message)
    }
  }
  function destinations() {
    const insert=$('mode').value==='insert'
    const options=current.clips.map((c,i)=>new Option((insert?'After ':'')+title(c,i)))
    if (insert) options.unshift(new Option('At the beginning'))
    $('target').replaceChildren(...options)
    $('target').selectedIndex=Math.min(options.length-1,Math.max(0,current.index+(insert?1:0)))
    range()
  }
  function range() {
    const start=$('target').selectedIndex
    $('range').hidden=$('mode').value==='insert' || start>=current.clips.length-1
    $('destination').textContent=$('range').hidden?'In the current edit':'Replace from'
    $('through').replaceChildren(new Option('Only this chapter'),...current.clips.slice(start+1).map((c,i)=>new Option(title(c,start+i+1))))
    draw()
  }
  $('mode').onchange=destinations
  $('target').onchange=range
  for (const key of ['through','captions','original',...tracks]) $(key).onchange=draw
  function close() {
    job?.abort()
    job=saved=current=proposal=null
    dialog.close()
  }
  $('cancel').onclick=$('close').onclick=close
  dialog.oncancel=e=>{e.preventDefault();close()}
  $('preview').onclick=()=>{
    const {next,at}=proposal
    playback.open({...next,name:'Preview chapter change'},current,{label:'Proposed edit',start:at,back:'Back to chapter'})
  }
  $('apply').onclick=async()=>{
    if (job || !proposal) return
    const {next,incoming}=proposal,task=job=new AbortController()
    busy(true)
    error()
    try {
      const loaded=await verify(incoming,task.signal,(i,n)=>{
        if (job===task && n>1) $('apply').textContent='Checking '+i+' of '+n+'…'
      })
      if (job!==task) return
      apply(next,loaded,$('mode').value,incoming.length)
    } catch (e) {
      if (job===task) {
        job=null
        busy(false)
        error(e.message)
        $('error').scrollIntoView({block:'nearest'})
      }
    }
  }
  return {close,open(cut,draft,from=0) {
    saved=cut
    current=draft
    multiple(false)
    $('multiple').hidden=cut.clips.length<2
    const {follow}=settings()
    $('from').textContent=cut.name
    $('source').replaceChildren(...cut.clips.map((c,i)=>new Option(title(c,i)+' · '+clock(lengthOf(c)))))
    $('source').selectedIndex=from
    $('mode').value=current.clips.length>=maxClips?'replace':'insert'
    $('mode').querySelector('[value=replace]').disabled=!current.clips.length
    $('captions').value=follow?.captions?'follow':'fixed'
    $('original').checked=false
    $('audio').hidden=!tracks.some(key=>current.mix?.[key])
    for (const key of tracks) {
      $(key).parentElement.hidden=!current.mix?.[key]
      $(key).checked=!!follow?.[key]
    }
    destinations()
    dialog.showModal()
    dialog.scrollTop=0
  }}
}
