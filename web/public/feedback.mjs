import { reviewPosition,totalFrames } from './cut-plan.mjs'
const $ = id=>document.getElementById(id)
const stamp = at=>Math.floor(at/60)+':'+String(Math.floor(at%60)).padStart(2,'0')+'.'+Math.floor(at*10)%10
const element = (tag,text)=>{
  const node = document.createElement(tag)
  node.textContent = text
  return node
}
async function request(take,body) {
  if (!/^[a-f0-9]{64}$/.test(take)) throw Error('Invalid take.')
  const res = await fetch('/studio-api/'+take+'/feedback',{
    method:'POST',headers:{'X-Itsademo':'studio','Content-Type':'application/json'},
    cache:'no-store',body:JSON.stringify(body)
  })
  const result = await res.json()
  if (!res.ok) throw Error(result.error || 'Feedback is unavailable.')
  return result
}

export async function loadFeedbackCounts(counters) {
  const ids = [...counters.keys()]
  for (let i=0;i<ids.length;i+=60) {
    const takes = ids.slice(i,i+60)
    if (!counters.get(takes[0]).isConnected) break
    try {
      const {counts} = await request(takes[0],{action:'counts',takes})
      for (const {take,total,open} of counts) {
        if (!total) continue
        const node = counters.get(take)
        node.textContent = open ? open+' open '+(open===1?'note':'notes') : 'Feedback resolved'
        node.dataset.open = String(open>0)
        node.hidden = false
      }
    } catch { break } // The recording remains accessible if feedback is offline.
  }
}

// Feedback belongs to the reviewed take, even when the author edits a new cut.
// Keep text in memory and re-read it when reopening the assembly.
export function setupRevisionFeedback(seek) {
  const ui=id=>$('revision-'+id)
  let view,clips=[],pixel
  const current=()=>view.notes.find(n=>n.id===view.selected) || view.notes[0]
  const position=note=>reviewPosition(view.original,clips,note.at)
  function expand(show) {
    ui('fold').setAttribute('aria-expanded',String(show))
    ui('body').hidden=!show
  }
  function jump() {
    const note=current()
    const frame=note && position(note)
    if (frame==null) return false
    seek(frame)
    return true
  }
  function choose(note) {
    view.selected=note.id
    expand(true)
    render()
    jump()
  }
  function drawMarks() {
    const rail=ui('marks')
    rail.hidden=true
    rail.replaceChildren()
    if (!pixel || !clips.length || ui('body').hidden) return
    const width=pixel(totalFrames(clips))
    const marks=view.notes.map((note,i)=>({note,i,frame:position(note)})).filter(m=>m.frame!=null)
      .sort((a,b)=>a.frame-b.frame)
    const groups=[],selected=current()
    for (const item of marks) {
      const x=Math.min(pixel(item.frame),Math.max(0,width-31))
      if (groups.length && x-groups.at(-1).x<32) groups.at(-1).items.push(item)
      else groups.push({x,items:[item]})
    }
    rail.hidden=!groups.length
    for (const {x,items} of groups) {
      const index=items.findIndex(m=>m.note===selected)
      const first=items[0],many=items.length>1
      const button=element('button',many?items.length+'×':String(first.i+1))
      button.style.left=x+'px'
      button.title=many?'Cycle through '+items.length+' nearby notes':first.note.text
      button.setAttribute('aria-label',many?button.title:'Note '+(first.i+1)+' at '+stamp(first.frame/30))
      button.setAttribute('aria-pressed',String(index>=0))
      button.classList.toggle('done',items.every(m=>m.note.resolved))
      button.onclick=()=>choose(items[(index+1)%items.length].note)
      rail.append(button)
    }
  }
  function render() {
    if (!view) return
    const note=current(),notes=view.notes
    ui('panel').hidden=false
    const open=notes.filter(n=>!n.resolved).length
    ui('open').textContent=open+' open'
    ui('pending').hidden=!notes.some(n=>n!==note && !n.resolved)
    ui('count').textContent=notes.length?(notes.indexOf(note)+1)+' / '+notes.length:''
    ui('prev').disabled=ui('next').disabled=notes.length<2
    ui('note').hidden=!note
    ui('status').textContent=view.error || (note?'':view.loaded?'No feedback on this take.':'Loading feedback…')
    ui('status').hidden=!ui('status').textContent
    if (note) {
      const frame=position(note)
      ui('author').textContent=note.author || 'Reviewer'
      ui('text').textContent=note.text
      ui('at').textContent='Reviewed at '+stamp(note.at)+' · '+view.label+(note.resolved?' · Resolved':'')
      ui('jump').disabled=frame==null
      ui('jump').textContent=frame==null?'Outside cut':stamp(frame/30)
      ui('jump').title=frame==null?'This frame is absent from the current cut.':'Jump to this frame in the current cut'
      ui('resolve').textContent=note.resolved?'Reopen':'Resolve'
    }
    drawMarks()
  }
  async function update(action='list') {
    const state=view
    if (!state || state.saving) return
    clearTimeout(state.timer)
    const token=++state.token
    state.saving=action!=='list'
    ui('resolve').disabled=state.saving
    try {
      const result=await request(state.take,{action,sha256:state.sha256,id:state.saving?current().id:undefined})
      if (view!==state || token!==state.token) return
      const changed=!state.loaded || state.error || JSON.stringify(result.notes)!==JSON.stringify(state.notes)
      state.loaded=true
      state.error=''
      state.notes=result.notes
      if (!state.notes.some(n=>n.id===state.selected))
        state.selected=(state.notes.find(n=>!n.resolved) || state.notes[0])?.id
      if (changed) render()
    } catch (error) {
      if (view!==state || token!==state.token) return
      state.error=error.message+' Refresh to check the latest feedback.'
      render()
    } finally {
      if (view===state && token===state.token) {
        ui('resolve').disabled=state.saving=false
        state.timer=setTimeout(()=>update(),10000)
      }
    }
  }
  ui('jump').onclick=jump
  ui('resolve').onclick=()=>update(current().resolved?'reopen':'resolve')
  ui('refresh').onclick=()=>{expand(true);render();update()}
  ui('pending').onclick=()=>{
    const {notes}=view
    const start=notes.indexOf(current())+1
    const next=notes.slice(start).concat(notes.slice(0,start)).find(n=>!n.resolved)
    if (next) choose(next)
  }
  ui('fold').onclick=()=>{expand(ui('body').hidden);drawMarks()}
  for (const [id,delta] of [['prev',-1],['next',1]]) ui(id).onclick=()=>{
    const {notes}=view
    choose(notes[(notes.indexOf(current())+delta+notes.length)%notes.length])
  }
  function reset() {
    clearTimeout(view?.timer)
    view=pixel=undefined
    clips=[]
    ui('marks').replaceChildren()
    ui('text').textContent=ui('author').textContent=''
    ui('panel').hidden=ui('marks').hidden=true
  }
  return {jump,reset,
    open(source,run,context) {
      reset()
      if (!source || !run?.clips) return
      const label=new Date(run.at).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})+' take'
      view={...source,original:run.clips,label,notes:context?.notes || [],selected:context?.note.id,token:0}
      expand(true)
      update()
    },
    draw(plan,scale) {
      if (!view) return
      clips=plan
      pixel=scale
      render()
    }
  }
}

export function setupFeedback({movie,download}) {
  let active
  const status = (value,error=false)=>{
    $('inbox-status').textContent = value
    $('inbox-status').dataset.error = String(error)
  }
  function select(inbox) {
    $('inbox').hidden = !inbox
    $('run-details').hidden = inbox
    $('show-inbox').setAttribute('aria-pressed',String(inbox))
    $('show-run').setAttribute('aria-pressed',String(!inbox))
  }
  function reset() {
    clearTimeout(active?.timer)
    active = null
    select(false)
    $('review-tabs').hidden = $('jump-feedback').hidden = true
    $('details-heading').hidden = false
    $('feedback-filter').value = 'all'
    $('feedback-count').textContent = ''
    $('feedback-list').replaceChildren()
    $('export-feedback').disabled = true
    $('inbox').inert = false
    status('')
  }
  function render() {
    const notes = active.notes
    const open = notes.filter(n=>!n.resolved).length
    const filter = $('feedback-filter').value
    $('feedback-count').textContent = String(open)
    $('feedback-count').hidden = !open
    $('export-feedback').disabled = !notes.length
    const rows = notes.filter(n=>filter==='all' || n.resolved===(filter==='resolved')).map(note=>{
      const row = document.createElement('article')
      row.dataset.state = note.resolved?'resolved':'open'
      const jump = element('button',stamp(note.at))
      jump.setAttribute('aria-label','Jump to '+stamp(note.at))
      jump.onclick = ()=>{
        movie.pause()
        movie.currentTime = note.at
        if (movie.getBoundingClientRect().top<0) movie.scrollIntoView({block:'center'})
      }
      const author = element('b',note.author || 'Reviewer')
      author.title = 'Received '+new Date(note.received).toLocaleString()
      const state = element('span',note.resolved?'Resolved':'Open')
      const body = element('p',note.text)
      const toggle = element('button',note.resolved?'Reopen':'Resolve')
      toggle.onclick = ()=>update(note.resolved?'reopen':'resolve',{id:note.id})
      const remove = element('button','Delete')
      remove.onclick = ()=>{
        if (confirm('Delete this note from Workspace?')) update('remove',{id:note.id})
      }
      row.append(jump,author,state,body)
      if (active.editAt) {
        const edit=element('button','Edit here')
        edit.className='feedback-edit'
        edit.title='Open this frame in Assemble'
        edit.onclick=()=>active.editAt(note,notes)
        row.append(edit)
      }
      row.append(toggle,remove)
      return row
    })
    if (!rows.length) rows.push(element('p',notes.length?'No '+filter+' notes.':
      'Notes sent from a private review link will appear here. You can also import a notes file for this take.'))
    $('feedback-list').replaceChildren(...rows)
  }
  async function update(action='list',extra={},background=false) {
    const view = active
    if (!view || view.saving) return
    clearTimeout(view.timer)
    const seq = ++view.sequence
    const write = action!=='list'
    if (write) {
      view.saving = true
      $('inbox').inert = true
    }
    if (!background) status(write?'Saving…':'Checking feedback…')
    try {
      const result = await request(view.take,{sha256:view.sha256,action,...extra})
      if (view!==active || seq!==view.sequence) return
      const first = !view.loaded
      const changed = first || JSON.stringify(result.notes)!==JSON.stringify(view.notes)
      view.loaded = true
      view.notes = result.notes
      if (changed) render()
      if (first && !view.selected && view.notes.some(n=>!n.resolved)) select(true)
      if (action==='import') status(result.added ? 'Added '+result.added+(result.added===1?' note.':' notes.') : 'These notes are already here.')
      else if (!background || changed || view.failed) status('')
      view.failed = false
    } catch (error) {
      if (view!==active || seq!==view.sequence) return
      status(error.message,true)
      view.failed = true
    } finally {
      if (view===active && seq===view.sequence) {
        view.saving = false
        $('inbox').inert = false
        view.timer = setTimeout(()=>update('list',{},true),10000)
      }
    }
  }
  $('show-run').onclick = ()=>{active.selected=true; select(false)}
  $('show-inbox').onclick = ()=>{active.selected=true; select(true); update()}
  $('feedback-filter').onchange = render
  $('refresh-feedback').onclick = ()=>update()
  $('import-feedback').onclick = ()=>$('feedback-file').click()
  $('feedback-file').onchange = async event=>{
    const view = active
    const file = event.target.files[0]
    event.target.value = ''
    if (!file || !view) return
    if (file.size>1_000_000) return status('Select a notes file under 1 MB.',true)
    try {
      const payload = JSON.parse(await file.text())
      if (view===active) await update('import',{payload})
    } catch { if (view===active) status('Choose a valid review notes JSON file.',true) }
  }
  $('export-feedback').onclick = ()=>{
    const data = {videoSha256:active.sha256,notes:active.notes}
    download('feedback.json',JSON.stringify(data,null,2)+'\n')
  }
  return {reset,open(take,sha256,editAt) {
    reset()
    active = {take,sha256,notes:[],sequence:0,editAt}
    $('review-tabs').hidden = $('jump-feedback').hidden = false
    $('details-heading').hidden = true
    render()
    update()
  }}
}
