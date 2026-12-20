import { lengthOf,totalFrames } from './cut-plan.mjs'
import { tracks,trackLabel } from './mix-plan.mjs'
import { setupCutPlayback } from './cut-playback.mjs'
import { setupChapterReuse } from './chapter-reuse.mjs'
import { setupChapterSelection } from './chapter-selection.mjs'

const $=id=>document.getElementById('saved-'+id)
const dialog=$('cuts')
const stamp=at=>new Date(at).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})
const time=n=>Math.floor(n/1800)+':'+((n%1800)/30).toFixed(2).padStart(5,'0')
const count=(n,unit)=>n+' '+unit+(n===1?'':'s')
const summary=cut=>[time(totalFrames(cut.clips)),count(cut.clips.length,'chapter'),count(cut.subtitles?.cues.length || 0,'caption')].join(' · ')
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
const hasContent=cut=>!!(cut.clips.length || cut.mix || cut.subtitles?.cues.length)
function changes(a,b) {
  const fields=[]
  if (!equal(a.clips,b.clips)) fields.push('Chapters')
  if (!equal(a.subtitles,b.subtitles)) fields.push('Captions')
  if (!equal(a.mix,b.mix)) fields.push('Audio')
  if (!equal(a.review,b.review)) fields.push('Feedback source')
  return fields
}
function element(tag,text) {
  const el=document.createElement(tag)
  if (text!==undefined) el.textContent=text
  return el
}
function action(label,handler) {
  const el=element('button',label)
  el.type='button'
  el.onclick=handler
  return el
}
function breakdown(cut,title) {
  const section=element('section')
  section.append(element('h3',title))
  const list=element('ol')
  for (const clip of cut.clips) {
    const row=element('li')
    const title=element('span',clip.title || 'Untitled')
    const notes=[clip.card && 'Title card',clip.speed && clip.speed+'×',clip.mute && 'Muted',
      clip.freezes?.length && count(clip.freezes.length,'freeze')].filter(Boolean)
    if (notes.length) title.append(element('small',notes.join(' · ')))
    row.append(title,element('time',time(lengthOf(clip))))
    list.append(row)
  }
  const settings=[cut.mix?.voice && 'Voiceover',cut.mix?.music && 'Music',
    cut.subtitles?.cues.length && (cut.subtitles.burn?'Burned captions':'Separate captions')]
  section.append(list,element('small',settings.filter(Boolean).join(' · ') || 'No added tracks'))
  return section
}
function captionChanges(section,cut,other) {
  const track=cut.subtitles
  if (!track?.cues.length) return section.append(element('small','No captions'))
  section.append(element('small',[track.burn?'Burned in':'Separate',track.theme,track.position,track.size+'%'].join(' · ')))
  const key=c=>[c.start,c.end,c.text].join('/')
  const unchanged=new Set(other.subtitles?.cues.map(key))
  const lines=track.cues.filter(c=>!unchanged.has(key(c)))
  if (!lines.length) section.append(element('small','All lines match the other cut.'))
  for (const line of lines) {
    const text=element('div',line.text || 'Untitled caption')
    text.prepend(element('time',time(line.start)+' – '+time(line.end)))
    section.append(text)
  }
}
function audioChanges(section,cut,other) {
  section.append(element('small','Recording volume · '+(cut.mix?.original??100)+'%'))
  for (const key of tracks) {
    const track=cut.mix?.[key]
    if (!track) continue
    const prior=other.mix?.[key]
    const info=[trackLabel[key],time(track.start),track.volume+'%',track.loop && 'Loop',
      track.fadeIn && 'Fade in '+time(track.fadeIn),track.fadeOut && 'Fade out '+time(track.fadeOut),
      prior && prior.sha256!==track.sha256 && 'Different file']
    section.append(element('div',info.filter(Boolean).join(' · ')))
  }
}
function compareTracks(label,render,current,saved,heading='Saved cut') {
  const details=element('details')
  details.className='saved-tracks'
  details.append(element('summary',label))
  details.ontoggle=()=>{
    if (!details.open || details.childElementCount>1) return
    const columns=element('div')
    columns.className='saved-compare'
    for (const cut of [current,saved]) {
      const section=element('section')
      section.append(element('h3',cut===current?'Current edit':heading))
      render(section,cut,cut===current?saved:current)
      columns.append(section)
    }
    details.append(columns)
  }
  return details
}

// A cut contains a detached editing plan and local media references only.
// Selection and playhead are restored, but do not make two cuts different.
export function setupSavedCuts({snapshot,stored,commit,restore,unmasked,verify,settings,createVideo}) {
  const input=$('name')
  const playback=setupCutPlayback(unmasked)
  const compare=(draft,next)=>compareTracks('Review caption changes',captionChanges,draft,next,'Proposed edit')
  const reuse=setupChapterReuse({playback,unmasked,verify,settings,apply:load,compare})
  const selection=setupChapterSelection({playback,unmasked,compare,apply(next,mode,count,name) {
    if (mode==='save') {
      if (!valid(name) || !update([{...next,name,at:Date.now()},...stored()])) throw Error($('status').textContent)
      selection.close()
      input.value=''
      dialog.showModal()
      render('Selection saved. Your current edit is unchanged.',name)
      dialog.scrollTop=0
    } else load(next,null,mode,count)
  }})
  let current,checking
  function stopCheck() {
    checking?.abort()
    checking=null
    $('form').inert=$('list').inert=false
    $('checking').hidden=true
  }
  dialog.onclose=()=>{if (!dialog.open) stopCheck()}
  dialog.oncancel=()=>stopCheck()
  dialog.querySelector('.close').onclick=()=>{stopCheck();dialog.close()}
  $('stop').onclick=()=>checking?.abort()
  async function exportCut(cut,button) {
    if (checking) return
    const task=checking=new AbortController()
    status()
    $('form').inert=$('list').inert=true
    $('checking').hidden=false
    $('progress').textContent='Checking “'+cut.name+'”…'
    $('stop').focus()
    try {
      await createVideo(cut,task.signal,(i,n)=>{
        $('progress').textContent='Checking “'+cut.name+'” · Chapter '+i+' of '+n
      })
    } catch (e) {
      if (!task.signal.aborted) status('“'+cut.name+'” · '+e.message,true)
    } finally {
      if (checking===task) {
        stopCheck()
        if (!$('status').hidden) $('status').scrollIntoView({block:'nearest'})
        button.focus({preventScroll:true})
      }
    }
  }
  const matches=cut=>!changes(cut,current).length
  function status(message='',error=false) {
    $('status').hidden=!message
    $('status').textContent=message
    $('status').classList.toggle('failed',error)
  }
  function update(list,next) {
    if (commit(list,next)) return true
    status('Could not save. Check browser storage or reload if this project changed in another tab. Your edit is unchanged.',true)
    return false
  }
  function valid(name,except) {
    if (!name) status('Enter a name for this cut.',true)
    else if (stored().some(c=>c!==except && c.name.toLowerCase()===name.toLowerCase()))
      status('A cut with this name already exists. Choose another name.',true)
    else return true
    return false
  }
  function load(cut,loaded,mode,count) {
    let list=stored()
    const recovery={replace:'Before replacement',remove:'Before removal'}[mode] || (!mode && 'Before restore')
    if (recovery && hasContent(current) && !list.some(matches)) {
      const at=Date.now(),base=recovery+' · '+stamp(at)
      let name=base
      for (let i=2;list.some(c=>c.name===name);i++) name=base+' ('+i+')'
      list=[{...current,name,at},...list]
    }
    if (!update(list,cut)) {
      if (mode) throw Error($('status').textContent)
      return
    }
    reuse.close()
    selection.close()
    dialog.close()
    restore(cut,current,loaded,mode,count)
  }
  function row(cut) {
    const item=element('article'),details=element('details'),head=element('summary')
    const diff=changes(cut,current)
    head.append(element('strong',cut.name),element('small',summary(cut)))
    const state=diff.length?action('Restore',()=>load(cut)):element('span','Current')
    if (diff.length) state.setAttribute('aria-label','Restore '+cut.name)
    const buttons=element('div')
    const use=index=>reuse.open(cut,current,index)
    const preview=action('Preview',()=>playback.open(cut,diff.length?current:null,{use}))
    preview.setAttribute('aria-label','Preview '+cut.name)
    const create=action('Create video',()=>exportCut(cut,create))
    create.setAttribute('aria-label','Create video from '+cut.name)
    create.className='saved-render'
    buttons.append(preview,state,create)
    const meta=element('p','Saved '+stamp(cut.at))
    const compare=element('div')
    compare.className='saved-compare'
    if (diff.length) {
      meta.append(element('span','Changes · '+diff.join(', ')))
      compare.append(breakdown(current,'Current edit'))
    }
    compare.append(breakdown(cut,'Saved cut'))
    const controls=element('div')
    controls.className='saved-actions'
    const chapter=action('Use chapter',()=>use(0))
    chapter.hidden=!cut.clips.length
    buttons.append(chapter)
    const rename=action('Rename',()=>{
      const form=element('form'),field=element('input'),save=element('button','Save name')
      field.value=cut.name
      field.maxLength=80
      field.setAttribute('aria-label','New cut name')
      form.append(field,save,action('Cancel',reset))
      form.onsubmit=e=>{
        e.preventDefault()
        const name=field.value.trim()
        if (!valid(name,cut)) return field.focus()
        if (update(stored().map(c=>c===cut?{...cut,name}:c))) render('Cut renamed.',name)
      }
      controls.replaceChildren(form)
      field.select()
    })
    const remove=action('Delete',()=>{
      const yes=action('Delete cut',()=>{
        if (update(stored().filter(c=>c!==cut))) render('Saved cut deleted. Your current edit is unchanged.')
      })
      const cancel=action('Cancel',reset)
      controls.replaceChildren(element('span','Delete this saved cut?'),yes,cancel)
      cancel.focus()
    })
    function reset() {
      controls.replaceChildren(rename,remove)
      status()
      head.focus()
    }
    details.ontoggle=()=>{if (!details.open) controls.replaceChildren(rename,remove)}
    controls.append(rename,remove)
    details.append(head,meta,compare)
    if (diff.includes('Captions')) details.append(compareTracks('Caption changes',captionChanges,current,cut))
    if (diff.includes('Audio')) details.append(compareTracks('Audio changes',audioChanges,current,cut))
    details.append(controls)
    item.append(details,buttons)
    return item
  }
  function render(message='',focus) {
    const list=stored()
    $('info').textContent=summary(current)
    input.disabled=$('add').disabled=!hasContent(current)
    input.placeholder=input.disabled?'Add a chapter to save a cut':'Name this cut'
    $('list').replaceChildren(...list.map(row))
    $('help').hidden=!list.length
    status(message)
    if (focus) $('list').children[list.findIndex(c=>c.name===focus)].querySelector('summary').focus()
    else (input.disabled?dialog.querySelector('.close'):input).focus()
  }
  $('form').onsubmit=e=>{
    e.preventDefault()
    const name=input.value.trim()
    if (input.disabled || !valid(name)) return input.focus()
    if (!update([{...current,name,at:Date.now()},...stored()])) return
    input.value=''
    render('Cut saved.',name)
  }
  return {
    open() {
      current=snapshot()
      input.value=''
      dialog.showModal()
      render()
      dialog.scrollTop=0
    },
    editChapters() {
      current=snapshot()
      selection.open(current,settings().follow)
    },
    active:()=>dialog.open || selection.active(),
    close() {stopCheck();playback.close();reuse.close();selection.close();dialog.close()}
  }
}
