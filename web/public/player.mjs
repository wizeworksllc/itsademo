import { defaultCaptions,writeSubtitles } from './caption-plan.mjs'
const $ = id=>document.getElementById(id)
const player = $('player')
const embedded = location.pathname === '/embed'
const token = location.hash.slice(1)
const url = '/view/'+token
const notes = []
const time = seconds=>Math.floor(seconds/60)+':'+String(Math.floor(seconds%60)).padStart(2,'0')+'.'+Math.floor(seconds*10)%10
let grant,checking=false,stopped=false,timer,sending=false
document.body.classList.toggle('embed',embedded)
document.querySelector('header').hidden = embedded
if(embedded){
  const zoom=$('magnify'), viewport=player.parentElement
  zoom.hidden=false
  zoom.onclick=()=>{
    const on=viewport.classList.toggle('zoomed')
    zoom.setAttribute('aria-pressed',String(on))
    zoom.textContent=on?'Fit video':'Zoom 2×'
    viewport.scrollTo((viewport.scrollWidth-viewport.clientWidth)/2,(viewport.scrollHeight-viewport.clientHeight)/2)
    if(on){viewport.tabIndex=0;viewport.focus({preventScroll:true})}
    else viewport.removeAttribute('tabindex')
  }
}
window.onhashchange = ()=>location.reload()

let trackId,cues=[],rows=[],current=-1,track,blob
function transcript(open) {
  document.body.classList.toggle('reading',open)
  $('read').setAttribute('aria-expanded',String(open))
  $('transcript').hidden=!open
  if (open) {
    $('search').focus({preventScroll:true})
    markLine(true)
  }
}
function markLine(force=false) {
  if ($('transcript').hidden) return
  const frame=Math.floor(player.currentTime*30+1e-6)
  const index=cues.findIndex(c=>c.start<=frame && frame<c.end)
  if (!force && index===current) return
  rows[current]?.removeAttribute('aria-current')
  current=index
  const row=rows[index]
  if (!row) return
  row.setAttribute('aria-current','true')
  const list=$('lines')
  if (row.hidden || $('search').value || list.matches(':hover,:focus-within')) return
  const y=row.getBoundingClientRect().top-list.getBoundingClientRect().top
  if (y<0 || y+row.offsetHeight>list.clientHeight) list.scrollTop+=y-list.clientHeight/3
}
function filter() {
  const query=$('search').value.trim()
  const pattern=query?new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'gi'):null
  let count=0
  rows.forEach((row,i)=>{
    const text=cues[i].text,span=row.lastElementChild
    span.replaceChildren()
    let pos=0
    if (pattern) for (const match of text.matchAll(pattern)) {
      const mark=document.createElement('mark')
      mark.textContent=match[0]
      span.append(text.slice(pos,match.index),mark)
      pos=match.index+match[0].length
    }
    row.hidden=!!pattern && !pos
    if (!row.hidden) count++
    span.append(text.slice(pos))
  })
  $('lines').scrollTop=0
  $('no-lines').hidden=!!count
  $('matches').textContent=query?count+' of '+rows.length:count+(count===1?' line':' lines')
  markLine(true)
}
$('read').onclick=()=>transcript($('transcript').hidden)
$('search').oninput=filter
function syncCC() {
  $('cc').setAttribute('aria-pressed',String(track?.track.mode==='showing'))
}
$('cc').onclick=()=>{
  track.track.mode=track.track.mode==='showing'?'disabled':'showing'
  syncCC()
}
player.textTracks.onchange=syncCC
function clearText() {
  transcript(false)
  $('text-controls').hidden=$('text-error').hidden=true
  $('search').value=$('matches').textContent=''
  $('lines').replaceChildren()
  track?.remove()
  if (blob) URL.revokeObjectURL(blob)
  trackId=track=blob=undefined
  current=-1
  cues=[]
  rows=[]
}
async function loadText(id) {
  if (trackId===id && $('text-error').hidden) return
  clearText()
  if (!id) return
  try {
    const response=await fetch(url+'/'+id+'.json',{cache:'no-store',credentials:'omit'})
    if (!response.ok) throw Error()
    const data=await response.json()
    if (stopped || grant.track!==id) return
    cues=data.cues
    if (!data.burned) {
      const vtt=writeSubtitles({...defaultCaptions(),cues},'vtt')
      blob=URL.createObjectURL(new Blob([vtt],{type:'text/vtt'}))
      track=document.createElement('track')
      track.kind='captions'
      track.label='Captions'
      track.src=blob
      player.append(track)
      track.track.mode='showing'
      syncCC()
    }
    trackId=id
    if (embedded) return
    $('cc').hidden=data.burned
    $('text-controls').hidden=false
    rows=cues.map(c=>{
      const row=document.createElement('button'),stamp=document.createElement('time')
      stamp.textContent=time(c.start/30)
      row.append(stamp,document.createElement('span'))
      row.onclick=()=>{player.currentTime=(c.start+.5)/30}
      return row
    })
    $('lines').replaceChildren(...rows)
    filter()
  } catch {
    clearText()
    $('text-error').hidden=embedded || stopped
  }
}

function markChapter() {
  if ($('chapters').hidden) return
  const index=grant.chapters.findLastIndex(c=>c.frame<=player.currentTime*30)
  const current=$('chapters').children[index]
  if (!current || current.hasAttribute('aria-current')) return
  $('chapters').querySelector('[aria-current]')?.removeAttribute('aria-current')
  current.setAttribute('aria-current','step')
}
function showChapters() {
  const chapters=embedded ? [] : grant.chapters || []
  $('chapters').hidden=!chapters.length
  $('chapters').replaceChildren(...chapters.map(({frame,title})=>{
    const item=document.createElement('button')
    const stamp=document.createElement('span')
    stamp.textContent=time(frame/30)
    item.append(stamp,title)
    item.onclick=()=>{ player.currentTime=(frame+.5)/30 }
    return item
  }))
  markChapter()
}

function unavailable() {
  stopped = true
  clearTimeout(timer)
  clearText()
  player.pause()
  player.removeAttribute('src')
  player.load()
  $('video').hidden = true
  $('notice').hidden = false
  $('notice').textContent = 'Recording unavailable. The link may have expired or been revoked.'
  $('note-form').hidden = true
  $('handoff').hidden = true
  if (!notes.length) $('feedback').hidden = true
}

async function check() {
  if (checking || stopped) return
  checking = true
  clearTimeout(timer)
  try {
    if (!/^[a-f0-9]{64}$/.test(token)) return unavailable()
    const res = await fetch(url,{cache:'no-store',credentials:'omit'})
    if (!res.ok) return unavailable()
    const next = await res.json()
    if (stopped || (embedded && next.kind!=='approved')) return unavailable()
    const changed=grant?.revision!==next.revision
    grant=next
    if (changed) {
      clearText()
      const review = grant.kind==='review'
      $('notice').hidden = true
      $('video').hidden = false
      $('access').textContent = review ? 'Private review' : 'Approved video'
      $('title').textContent = grant.title
      document.title = grant.title+' • ItsaDemo!'
      $('until').textContent = grant.expires ? 'Expires '+new Date(grant.expires).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'}) : ''
      $('feedback').hidden = !review
      $('write-note').hidden=!review
      player.setAttribute('aria-label',grant.title)
      player.src = url+'/'+grant.revision+'.mp4'
      showChapters()
    }
    await loadText(grant.track)
    if (stopped) return
    const remaining = grant.expires ? grant.expires-Date.now() : 15000
    timer = setTimeout(check,Math.min(15000,Math.max(500,remaining)))
  } catch { unavailable() }
  finally { checking = false }
}
player.onerror = ()=>{ if (player.hasAttribute('src')) unavailable() }
player.onplay = check
document.onvisibilitychange = ()=>{ if (!document.hidden) check() }
window.onpageshow = check
check()

function renderNotes() {
  $('export-notes').disabled = !notes.length
  const count = notes.filter(n=>!n.sent).length
  $('handoff').hidden = !count || stopped
  $('handoff').inert = $('note-form').inert = sending
  $('send-notes').textContent = sending ? 'Sending…' : 'Send to Workspace'+(count>50?' (first 50)':'')
  $('list').replaceChildren(...notes.map((note,i)=>{
    const row = document.createElement('div')
    const jump = document.createElement('button')
    jump.textContent = time(note.at)
    jump.onclick = ()=>{ if (!stopped) { player.pause(); player.currentTime=note.at } }
    const label = document.createElement('span')
    label.textContent = note.text
    const remove = document.createElement('button')
    remove.textContent = 'Remove'
    remove.setAttribute('aria-label','Remove note '+(i+1))
    remove.onclick = ()=>{ notes.splice(i,1); renderNotes() }
    remove.disabled = sending
    const sent = document.createElement('span')
    sent.textContent = 'Sent'
    sent.className = 'sent'
    row.append(jump,label,note.sent?sent:remove)
    return row
  }))
}
player.ontimeupdate = ()=>{
  $('time').textContent = time(player.currentTime)
  markChapter()
  markLine()
}
player.onseeked=()=>markLine()
$('write-note').onclick=()=>{player.pause();$('note').focus()}
$('back-video').onclick=()=>{player.focus();player.scrollIntoView({block:'center'})}
$('note').onfocus = ()=>player.pause()
$('note-form').onsubmit = event=>{
  event.preventDefault()
  player.pause()
  const text = $('note').value.trim()
  if (!text || stopped || sending) return
  $('submission').textContent = ''
  notes.push({id:crypto.randomUUID().replaceAll('-',''),at:Math.round(player.currentTime*1000)/1000,text})
  notes.sort((a,b)=>a.at-b.at)
  $('note').value = ''
  renderNotes()
}
const serialize = note=>({id:note.id,at:note.at,text:note.text,author:note.author ?? $('reviewer').value.trim()})
$('send-notes').onclick = async ()=>{
  const batch = notes.filter(n=>!n.sent).slice(0,50)
  if (!batch.length || sending || stopped || grant?.kind!=='review') return
  sending = true
  $('submission').textContent = ''
  for (const note of batch) note.author ??= $('reviewer').value.trim()
  renderNotes()
  try {
    const response = await fetch(url+'/feedback',{method:'POST',credentials:'omit',
      headers:{'Content-Type':'application/json','X-Itsademo':'review'},
      body:JSON.stringify({revision:grant.revision,notes:batch.map(serialize)})})
    const result = await response.json()
    if (!response.ok || !result.accepted) throw Error(result.error || 'Delivery could not be confirmed.')
    for (const note of batch) note.sent = true
    $('submission').dataset.error = 'no'
    $('submission').textContent = batch.length+(batch.length===1?' note sent to Workspace.':' notes sent to Workspace.')
  } catch (error) {
    $('submission').dataset.error = 'yes'
    $('submission').textContent = error.message+' Your notes are still available to export.'
  } finally { sending = false; renderNotes() }
}
$('export-notes').onclick = ()=>{
  const data = {name:grant.title,revision:grant.revision,notes:notes.map(serialize)}
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([JSON.stringify(data,null,2)+'\n'],{type:'application/json'}))
  link.download = 'review-notes.json'
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),5000)
}
