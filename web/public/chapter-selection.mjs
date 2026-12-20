import { totalFrames,maxClips } from './cut-plan.mjs'
import { buildChapterList,linesIn,copyLines } from './chapter-reuse.mjs'
import { followEdit } from './follow-edits.mjs'
import { tracks,trackLabel } from './mix-plan.mjs'

const clock=n=>Math.floor(n/1800)+':'+((n%1800)/30).toFixed(2).padStart(5,'0')
const modes={
  save:['Save cut','Save the selected chapters in order. Your current edit stays open and unchanged.'],
  move:['Move chapters','Move the selected chapters together in their current order.'],
  duplicate:['Duplicate','Add copies in the selected order. Feedback stays on the originals.'],
  remove:['Remove','Remove chapters from the timeline. Original recordings stay in the project.']
}

function copy(clip) {
  const next=structuredClone(clip)
  delete next.reviewIndex
  next.title=next.title.trimEnd().slice(0,73).replace(/[\uD800-\uDBFF]$/,'')+' (copy)'
  return next
}

// Order is always expressed in original chapter indices. A take can appear
// multiple times, including identical trims with different review anchors.
export function planSelection(current,{mode,indices,after=-1,captions,audio={}}) {
  const before=current.clips
  const selected=[...new Set(indices)].sort((a,b)=>a-b)
  if (!selected.length || selected.some(i=>!Number.isInteger(i) || !before[i])) throw Error('Select at least one chapter.')
  const all=before.map((_,i)=>i),remaining=all.filter(i=>!selected.includes(i))
  const group=selected.map(i=>before[i])
  if (mode==='save') {
    const cues=captions==='include'?linesIn(current,selected):[]
    const subtitles=cues.length?{...current.subtitles,cues}:undefined
    const mix={original:current.mix?.original??100}
    for (const key of tracks) if (current.mix?.[key] && audio[key]==='include')
      mix[key]={...current.mix[key],start:0}
    const next={...current,clips:group,subtitles,index:0,offset:0,selection:0,
      mix:mix.original!==100 || mix.music || mix.voice?mix:undefined}
    const notice=mix.music || mix.voice?'Added audio starts at 0:00 and plays continuously.':''
    return {next,order:selected,notice,at:0}
  }
  const duplicate=mode==='duplicate',remove=mode==='remove'
  const order=duplicate?all:remaining
  if (duplicate && order.length+group.length>maxClips)
    throw Error('This would exceed '+maxClips+' chapters. Choose fewer chapters to duplicate.')
  if (!remove && after!==-1 && !order.includes(after)) throw Error('Choose where to put the selected chapters.')
  if (remove && !remaining.length) {
    return {next:{...current,clips:[],index:-1,offset:0},order,at:0,
      notice:'This clears the timeline. Captions and added audio stay available. Undo restores the chapters.'}
  }
  const index=remove?Math.min(selected[0],remaining.length-1):order.indexOf(after)+1
  const clips=order.map(i=>before[i])
  if (!remove) {
    order.splice(index,0,...selected)
    clips.splice(index,0,...(duplicate?group.map(copy):group))
  }
  if (mode==='move' && order.every((i,j)=>i===j)) throw Error('Choose a different position to move these chapters.')
  const at=totalFrames(clips.slice(0,index))
  const edit=duplicate?{type:'insert',index,added:selected.length}:{type:'arrange',order}
  const follow={captions:captions==='follow',voice:audio.voice==='follow',music:audio.music==='follow'}
  const result=followEdit({before,after:clips,edit,follow,mix:current.mix,subtitles:current.subtitles,selection:current.selection})
  const next={...current,clips,index,offset:0,mix:result.mix,subtitles:result.subtitles,selection:result.selection}
  if (duplicate && captions==='copy') {
    const copied=copyLines(current,current,linesIn(current,selected),at,0,totalFrames(group))
    next.subtitles=copied.subtitles
    next.selection=copied.selection
  }
  const changes=[result.notice]
  for (const key of tracks) if (next.mix?.[key] && current.mix[key].start!==next.mix[key].start)
    changes.push(trackLabel[key]+' moves to '+clock(next.mix[key].start)+'.')
  return {next,at,order,notice:changes.filter(Boolean).join(' ')}
}

export function setupChapterSelection({playback,unmasked,compare,apply}) {
  const dialog=document.getElementById('chapter-selection')
  const $=key=>document.getElementById('batch-'+key)
  let current,follow,proposal
  const boxes=()=>[...$('list').querySelectorAll('input')]
  const picked=()=>boxes().flatMap((box,i)=>box.checked?[i]:[])
  const error=message=>{
    $('error').textContent=message
    $('error').hidden=!message
  }
  function draw() {
    const indices=picked(),mode=$('mode').value
    $('apply').textContent=mode==='remove' && indices.length===current.clips.length?'Remove all chapters':modes[mode][0]
    const frames=totalFrames(indices.map(i=>current.clips[i]))
    $('count').textContent=indices.length+' selected · '+clock(frames)
    $('compare').replaceChildren()
    $('result').hidden=$('check').disabled=$('apply').disabled=$('preview').disabled=true
    proposal=null
    error('')
    try {
      const audio=Object.fromEntries(tracks.map(key=>[key,$(key).value]))
      proposal=planSelection(current,{indices,mode,after:Number($('target').value),captions:$('captions').value,audio})
      const {next,order,notice}=proposal
      $('total').textContent='Result · '+order.length+(order.length===1?' chapter':' chapters')+' · '+clock(totalFrames(next.clips))
      $('order').replaceChildren(...order.map((i,j)=>{
        const li=document.createElement('li')
        li.textContent=i+1
        const added=mode==='duplicate' && j>=next.index && j<next.index+indices.length
        li.classList.toggle('chosen',added || (mode!=='duplicate' && indices.includes(i)))
        li.title=next.clips[j].title
        li.setAttribute('aria-label','Chapter '+(i+1)+' · '+li.title)
        return li
      }))
      $('note').textContent=notice
      $('note').hidden=!notice
      $('result').hidden=$('check').disabled=$('apply').disabled=false
      $('preview').disabled=!next.clips.some(c=>!c.card)
      if (JSON.stringify(current.subtitles)!==JSON.stringify(next.subtitles))
        $('compare').append(compare(current,next))
    } catch (e) {error(e.message)}
  }
  function destinations(reset=false) {
    const mode=$('mode').value,indices=picked()
    const target=$('target'),old=target.value
    target.parentElement.hidden=mode!=='move' && mode!=='duplicate'
    const options=current.clips.flatMap((c,i)=>mode==='move' && indices.includes(i)?[]:
      [new Option('After '+(i+1)+' · '+c.title,i)])
    target.replaceChildren(new Option('At the beginning',-1),...options)
    if (!reset && [...target.options].some(o=>o.value===old)) target.value=old
    else if (mode==='duplicate') target.value=String(indices.at(-1)??-1)
    else if (mode==='move' && indices[0]===0 && options.length) target.value=options.at(-1).value
    draw()
  }
  function changeMode() {
    const mode=$('mode').value,save=mode==='save'
    $('help').textContent=modes[mode][1]
    $('name').parentElement.hidden=!save
    for (const key of ['captions',...tracks]) {
      const text=key==='captions'
      const select=$(key)
      select.parentElement.hidden=text?!current.subtitles?.cues.length:!current.mix?.[key]
      if (save) {
        select.replaceChildren(new Option('Leave out','omit'),new Option(text?'Selected lines':'Play from start','include'))
        select.value=text?'include':'omit'
      } else {
        select.replaceChildren(new Option('Keep timing','fixed'),new Option('Follow edits','follow'))
        if (text && mode==='duplicate') select.add(new Option('Copy lines','copy'))
        select.value=follow?.[key]?'follow':'fixed'
      }
    }
    $('tracks').hidden=[...$('tracks').children].every(label=>label.hidden)
    destinations(true)
  }
  $('mode').onchange=changeMode
  $('check').onclick=()=>{
    const target=$('result')
    target?.focus({preventScroll:true})
    target?.scrollIntoView({block:'center'})
  }
  $('list').onchange=()=>destinations()
  $('all').onclick=$('clear').onclick=e=>{
    for (const box of boxes()) box.checked=e.currentTarget===$('all')
    destinations()
  }
  for (const key of ['target','captions',...tracks]) $(key).onchange=draw
  $('preview').onclick=()=>{
    const {next,at}=proposal
    const name=$('mode').value==='save'?$('name').value.trim():''
    playback.open({...next,name:name || 'Preview chapter edits'},current,
      {start:at,back:'Back to chapters',label:'Proposed edit'})
  }
  $('apply').onclick=()=>{
    try { apply(proposal.next,$('mode').value,picked().length,$('name').value.trim()) }
    catch (e) {
      error(e.message)
      $('error').scrollIntoView({block:'nearest'})
    }
  }
  function close() {
    dialog.close()
    current=proposal=null
  }
  $('cancel').onclick=$('close').onclick=close
  dialog.oncancel=e=>{e.preventDefault();close()}
  return {active:()=>dialog.open,close,open(draft,preferences) {
    current=draft
    follow=preferences
    $('name').value=''
    $('mode').value='save'
    buildChapterList($('list'),current.clips,Math.max(0,current.index),unmasked)
    changeMode()
    dialog.showModal()
    dialog.scrollTop=0
    $('list').querySelector(':checked')?.scrollIntoView({block:'nearest'})
  }}
}
