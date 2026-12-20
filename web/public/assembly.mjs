import { request,importAudio } from './record.mjs'
import { mixPlan,trackLabel } from './mix-plan.mjs'
import { setupCaptions } from './captions.mjs'
import { captionPlan,validText,sceneLines,projectLines } from './caption-plan.mjs'
import { setupMixer } from './mixer.mjs'
import { setupAnnotations } from './annotations.mjs'
import { setupCamera } from './camera.mjs'
import { trimAnnotations,hasText } from './annotation-plan.mjs'
import { checkSource,movieURL,matchesTake } from './evidence.mjs'
import { icon } from './ui.mjs'
import { cuts,maxClips,lengthOf,totalFrames,typeOfTake,brandOf,joinFrames,sourceAt,sourceLength,trimFreezes } from './cut-plan.mjs'
import { builtin,storeKit,loadKit } from './brand-kit.mjs'
import { paintCard } from './title-card.mjs'
import { previewJoin } from './join-preview.mjs'
import { setupSequence } from './sequence.mjs'
import { setupRevisionFeedback } from './feedback.mjs'
import { setupReplacement } from './replacement.mjs'
import { followEdit } from './follow-edits.mjs'
import { setupSavedCuts } from './saved-cuts.mjs'

const $ = id=>document.getElementById('cut-'+id)
const dialog = document.getElementById('assembly')
const video = $('video')
const clock = frames=>Math.floor(frames/1800)+':'+((frames%1800)/30).toFixed(2).padStart(5,'0')
const clamp = (n,max)=>Math.min(max,Math.max(0,Math.round(n)))
const date = at=>new Date(at).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit',second:'2-digit'})
const name = item=>item.label || 'V'+(item.index+1)+' · '+typeOfTake(item.run)+' · '+date(item.run.at)

const cardName = {opening:'Opening',divider:'Divider',closing:'Closing'}
const transitions = [...$('transitions').querySelectorAll('button')]
const types = [...$('cards').querySelectorAll('[data-card]')]
export function setupAssembly({entry,projectDraft,save,recorder,listTakes,present=panel=>panel.showModal()}) {
  const viewport=dialog.querySelector('.cut-viewport'),pan=$('pan').querySelector('input')
  const narrow=matchMedia('(max-width:1000px)')
  function positionPreview(){
    viewport.scrollLeft=(viewport.scrollWidth-viewport.clientWidth)*Number(pan.value)/100
  }
  function enlarge(on){
    viewport.classList.toggle('enlarged',on)
    $('enlarge').setAttribute('aria-pressed',String(on))
    $('enlarge').textContent=on?'Fit preview':'Enlarge preview'
    $('pan').hidden=!on
    pan.value=50
    positionPreview()
  }
  $('enlarge').onclick=()=>enlarge(!viewport.classList.contains('enlarged'))
  pan.oninput=positionPreview
  narrow.onchange=()=>enlarge(false)
  dialog.addEventListener('close',()=>enlarge(false))
  $('current-chapter').onclick=()=>{
    const chapter=$('list').querySelector('[aria-pressed=true]')
    chapter?.focus({preventScroll:true})
    chapter?.scrollIntoView({block:'center'})
  }
  $('controls').onclick=()=>{
    dialog.querySelector('.mix-tabs [aria-pressed=true]').focus({preventScroll:true})
    dialog.querySelector('.cut-side').scrollIntoView({block:'start'})
  }
  $('to-preview').onclick=()=>{
    $('enlarge').focus({preventScroll:true})
    viewport.scrollIntoView({block:'center'})
  }
  const saving=recorder.workspace?'Saving…':'Saved locally'
  let project,clips,items,active,meta,objectURL,session=0,playing=false,raf,frame
  let kit,art,id,currentBrand,preview,loading=0
  const past=[],future=[]
  let typing,openedByLink,importing,mix,subtitles,clipLoad
  const captions=setupCaptions({
    suggest:sceneSuggestions,
    seek:n=>sequence.seek(n),
    edit() {video.pause();sequence.returnToSource()},
    commit(track,group) {
      subtitles=track
      persist(group)
      draw()
    }
  })
  const annotations=setupAnnotations({
    brand:()=>kit?.accent,seek,
    returnToSource:()=>sequence.returnToSource(),
    commit(group) {
      persist(group)
      draw()
    },
    async focus(i,j,range) {
      const c=clips[i],mark=c.annotations[j]
      sequence.edit()
      if (range) {
        Object.assign(mark,range)
        persist()
      }
      if (i===active && meta) {
        seek(mark.first)
        draw()
      } else await openClip(i,false,mark.first-c.first)
    }
  })
  const camera=setupCamera({
    seek,returnToSource:()=>sequence.returnToSource(),
    commit() {persist();draw()},
    async focus(i,j,next) {
      sequence.edit()
      const c=clips[i],key=c.camera[j]
      if (next!==undefined && next!==key.frame) {
        key.frame=next
        persist()
      }
      if (i===active && meta) {seek(key.frame);draw()}
      else await openClip(i,false,key.frame-c.first)
    }
  })
  const mixer=setupMixer({
    onPanel(mode) {
      annotations.panel(mode==='ann-tab')
      camera.panel(mode)
      if (mode==='cap-tab') {
        video.pause()
        sequence.returnToSource()
        captions.panel()
      }
    },
    upload:(key,file)=>addFile(file,key),
    position:()=>sequence.position(),
    change(next) {
      sequence.returnToSource()
      mix=mixPlan(next)
      persist()
      draw()
    }
  })
  const effect = ()=>clips[0]?.transition || 'cut'
  const firstVideo = ()=>clips.find(c=>!c.card)
  const selected = ()=>clips[active]
  const source = clip=>items.find(item=>item.run.take===clip.take)
  const timings=new Map()
  async function readLines({version,run},clip) {
    const report=await request(run.take,'report')
    if (report.status!=='complete' || Date.parse(report.finishedAt)!==run.at ||
        report.finishedAt!==clip.finishedAt || report.output?.sha256!==clip.sha256 ||
        (run.video && run.video!==clip.sha256) || !await matchesTake(report,version,'start'))
      throw Error('Recording differs from the saved take.')
    const {draft}=version
    const brand=!report.sceneTiming && draft.brand?await loadKit(draft.brand):undefined
    return {lines:sceneLines(report,draft,brand),estimated:!report.sceneTiming}
  }
  async function sceneSuggestions() {
    const cut=structuredClone(clips),lines=new Map()
    let estimated=false,unavailable=false
    const unique=new Map(cut.filter(c=>!c.card).map(c=>[c.take,c]))
    await Promise.all([...unique.values()].map(async clip=>{
      const item=source(clip),run=item?.run
      if (!run || run.imported || run.manual || run.masked || run.maskPlan || item.version.draft.captions) return
      const key=[clip.take,clip.sha256,clip.finishedAt].join('/')
      if (!timings.has(key)) timings.set(key,readLines(item,clip))
      try {
        const result=await timings.get(key)
        estimated ||= result.estimated && result.lines.length>0
        lines.set(clip.take,result.lines)
      } catch {
        timings.delete(key)
        unavailable=true
      }
    }))
    return {lines:projectLines(cut,lines),estimated,unavailable}
  }
  function highlight(index) {
    const list=$('list')
    for (const [i,row] of [...list.children].entries())
      row.firstElementChild.setAttribute('aria-pressed',String(i===index))
    const row=list.children[index]
    if (!row) return
    const box=row.getBoundingClientRect(),view=list.getBoundingClientRect()
    if (box.bottom>view.bottom) list.scrollTop+=box.bottom-view.bottom
    else if (box.top<view.top) list.scrollTop-=view.top-box.top
  }
  const feedback=setupRevisionFeedback(n=>{video.pause();sequence.edit();sequence.seek(n)})
  const sequence=setupSequence({
    feedback,
    captions,
    annotate:annotations.choose,
    keyframe:camera.choose,
    retime(change) {
      if (!meta || !selected() || selected().card) return
      video.pause()
      sequence.edit()
      change(selected())
      persist(null,{type:'resize',index:active})
      draw()
    },
    known:clip=>!!source(clip),
    highlight,
    pauseSource() {
      video.pause()
      if (preview) showStyle(clips.length>=maxClips)
    },
    lock(busy) { $('render').inert=$('saved').inert=$('batch').inert=busy },
    select(i,offset) {
      const c=clips[i]
      if (c.card) return openClip(i)
      const n=sourceAt(c,offset)
      if (i===active && meta) seek(n)
      else openClip(i,false,n-c.first)
    },
    move(from,to) {
      const current=selected()
      clips.splice(to,0,clips.splice(from,1)[0])
      active=clips.indexOf(current)
      persist(null,{type:'move',from,to})
      draw()
    },
    inspect:seek,
    split(index,offset) {
      const c=clips[index]
      if (!c || c.card || offset<=0 || offset>=lengthOf(c) || clips.length>=maxClips) return
      const prior=selected(),first=sourceAt(c,offset)
      const title=c.title.trimEnd().slice(0,72).replace(/[\uD800-\uDBFF]$/,'')+' (cont.)'
      clips.splice(index+1,0,{...structuredClone(c),first,title})
      c.last=first-1
      trimAnnotations(c)
      trimAnnotations(clips[index+1])
      trimFreezes(c)
      trimFreezes(clips[index+1])
      persist()
      showPosition(index+1,0,prior)
    },
    trim:(edge,value)=>{
      if (selected().card) {
        selected().frames=value
        persist(null,{type:'resize',index:active})
        draw()
      } else trim(edge,value)
    }
  })
  function error(text='') {
    $('error').hidden=!text
    $('error').textContent=text
  }
  function updateHistory() {
    $('undo').disabled=!past.length
    $('redo').disabled=!future.length
  }
  function savePlan() {
    project.assembly=structuredClone(clips)
    project.mix=structuredClone(mix)
    project.subtitles=structuredClone(subtitles)
    $('save').textContent=save()?saving:'Unsaved · reload Workspace'
    updateHistory()
  }
  // The saved draft is detached from the working array. Keep only plan
  // snapshots and the playhead, never source files or rendered previews.
  function snapshot() {
    return {clips:project.assembly || [],mix:project.mix,subtitles:project.subtitles,review:project.assemblyReview,
      selection:captions.selected,...sequence.playhead()}
  }
  function planFields(saved) {
    return {assembly:saved.clips,mix:saved.mix,subtitles:saved.subtitles,assemblyReview:saved.review}
  }
  async function verifyChapters(incoming,signal,progress,forEditor=false) {
    // Repeated recordings share verification metadata but each trim must fit.
    const checked=new Map(),brands=new Map()
    let first
    for (const [i,clip] of incoming.entries()) {
      signal.throwIfAborted()
      progress(i+1,incoming.length)
      try {
        if (clip.brand && !brands.has(clip.brand)) brands.set(clip.brand,await loadKit({id:clip.brand}))
        if (clip.card) continue
        if (!checked.has(clip.take)) {
          const loaded=await readSource(source(clip),null,signal)
          if (forEditor && i===0) first=loaded
          checked.set(clip.take,loaded.details)
        }
        const details=checked.get(clip.take)
        if (details.sha256!==clip.sha256 || details.finishedAt!==clip.finishedAt || clip.last>=details.frames)
          throw Error('The selected range no longer matches this recording.')
      } catch (e) {
        if (incoming.length===1 || signal.aborted) throw e
        throw Error('Could not verify “'+clip.title+'”. '+e.message)
      }
    }
    signal.throwIfAborted()
    return {first,brand:brands.get(brandOf(incoming))}
  }
  function originalWarning(plan) {
    const exposed=plan.flatMap((clip,i)=>source(clip)?.run.maskPlan?[i+1]:[])
    return exposed.length?'Unmasked originals in chapters '+exposed.join(', ')+'. Choose masked copies to keep private details covered.':''
  }
  const savedCuts=setupSavedCuts({
    unmasked:clip=>!!source(clip)?.run.maskPlan,
    settings:()=>({brand:id,follow:project.follow}),
    verify:async(...args)=>(await verifyChapters(...args,true)).first,
    async createVideo(cut,signal,progress) {
      if (recorder.running()) throw Error('Wait for the current recording or render to finish.')
      const plan=cuts(cut.clips),sound=mixPlan(cut.mix),lines=captionPlan(cut.subtitles)
      const warning=originalWarning(plan)
      if (warning && !confirm(warning+' Render with these originals?')) return
      const {brand}=await verifyChapters(plan,signal,progress)
      signal.throwIfAborted()
      if (!dialog.open || project!==entry() || !project.savedCuts?.includes(cut)) throw Error('Reopen the project to continue.')
      const {version}=source(plan.find(c=>!c.card))
      recorder.assemble(version,plan,brand,sound,lines,cut.name)
    },
    snapshot,stored:()=>project.savedCuts || [],
    commit(list,next) {
      if (entry()!==project || !dialog.open) return false
      // Store the recovery copy and the restored plan in one local write.
      const prior={savedCuts:project.savedCuts,...(next?planFields(snapshot()):{})}
      if (list.length || project.savedCuts) project.savedCuts=list
      if (next) Object.assign(project,planFields(next))
      if (!save()) {
        Object.assign(project,prior)
        return false
      }
      $('save').textContent='Saved locally'
      return true
    },
    restore(saved,prior,loaded,mode,count) {
      past.push(prior)
      if (past.length>100) past.shift()
      future.length=0
      loadSnapshot(saved,prior,loaded)
      const action={insert:'inserted',replace:'replaced',move:'moved',remove:'removed',duplicate:'duplicated'}[mode]
      $('save').textContent=(mode?(count>1?'Chapters ':'Chapter ')+action:'Cut restored')+' · Saved locally'
    }
  })
  $('batch').onclick=$('saved').onclick=event=>{
    if (sequence.busy() || annotations.busy() || camera.busy()) return
    video.pause()
    sequence.edit()
    if (preview) showStyle(clips.length>=maxClips)
    if (event.currentTarget===$('batch')) savedCuts.editChapters()
    else savedCuts.open()
  }
  const links=['captions','voice','music'].map(key=>[key,document.getElementById('follow-'+key)])
  const followStatus=document.getElementById('follow-status')
  function notice(text='') {
    followStatus.textContent=text
    followStatus.hidden=!text
  }
  function showLinks() {
    for (const [key,input] of links) {
      input.checked=!!project.follow?.[key]
      input.parentElement.hidden=key==='captions'?!subtitles?.cues.length:!mix?.[key]
    }
    document.getElementById('seq-follow').hidden=links.every(([,input])=>input.parentElement.hidden)
    document.getElementById('follow-help').hidden=!project.follow?.captions || !subtitles?.cues.length
  }
  for (const [,input] of links) input.onchange=()=>{
    const enabled=links.filter(([,box])=>box.checked)
    project.follow=enabled.length?Object.fromEntries(enabled.map(([key])=>[key,true])):undefined
    $('save').textContent=save()?saving:'Unsaved · reload Workspace'
    showLinks()
  }
  function persist(field,edit) {
    notice()
    let selection
    if (edit && project.follow) {
      const result=followEdit({before:project.assembly,after:clips,edit,subtitles,mix,follow:project.follow,selection:captions.selected})
      subtitles=result.subtitles
      mix=result.mix
      selection=result.selection
      notice(result.notice)
    }
    if (JSON.stringify(project.assembly || [])===JSON.stringify(clips) && JSON.stringify(project.mix)===JSON.stringify(mix) &&
        JSON.stringify(project.subtitles)===JSON.stringify(subtitles)) return
    if (!field || field!==typing) {
      past.push(snapshot())
      if (past.length>100) past.shift()
    }
    if (selection!==undefined) captions.selected=selection
    typing=field
    future.length=0
    savePlan()
  }
  function showPosition(index,offset,prior) {
    const c=clips[index]
    if (!clips.length) return empty()
    if (meta && c && !c.card && prior?.take===c.take && prior.sha256===c.sha256 && prior.finishedAt===c.finishedAt) {
      sequence.edit()
      active=index
      seek(sourceAt(c,clamp(offset,lengthOf(c)-1)))
      draw(true)
    } else openClip(index,false,c.card?0:sourceAt(c,offset)-c.first)
    highlight(index)
  }
  function restore(from,to) {
    if (!from.length || sequence.busy() || annotations.busy() || camera.busy()) return
    const prior=snapshot(),saved=from.at(-1)
    Object.assign(project,planFields(saved))
    if (!save()) {
      Object.assign(project,planFields(prior))
      error('Could not save the edit. Check browser storage or reload if the project changed in another tab.')
      return
    }
    to.push(prior)
    from.pop()
    $('save').textContent=saving
    loadSnapshot(saved,prior)
  }
  function loadSnapshot(saved,prior,loaded) {
    notice()
    typing=null
    const previous=selected()
    clips=structuredClone(saved.clips)
    mix=structuredClone(saved.mix)
    subtitles=structuredClone(saved.subtitles)
    captions.selected=saved.selection
    if (JSON.stringify(saved.review)!==JSON.stringify(prior.review)) openFeedback()
    const brand=brandOf(clips) || currentBrand?.id
    if (brand!==id || !kit) {
      kit=id=art=null
      $('brand').textContent='Loading brand…'
      prepareStyle()
    }
    error()
    updateHistory()
    if (loaded) {
      release()
      active=saved.index
      showSource(loaded,0)
      highlight(active)
    } else showPosition(clamp(saved.index,clips.length-1),saved.offset,previous)
  }
  $('undo').onclick=()=>restore(past,future)
  $('redo').onclick=()=>restore(future,past)
  dialog.addEventListener('focusout',()=>{typing=null})
  document.addEventListener('keydown',event=>{
    if (!dialog.open || replacement.active() || savedCuts.active() || $('importing').open || event.defaultPrevented || event.isComposing || event.altKey || sequence.busy() || annotations.busy() || camera.busy()) return
    if (recorder.workspace && !dialog.contains(event.target)) return
    if (event.target.closest('input:not([type=range]):not([type=checkbox]),textarea,select,[contenteditable]')) return
    const key=event.key.toLowerCase()
    if (event.ctrlKey || event.metaKey) {
      if (key!=='z' && key!=='y') return
      event.preventDefault()
      $(key==='y' || event.shiftKey?'redo':'undo').click()
    } else if (!event.shiftKey && !event.repeat && clips.length) {
      if (key==='s') sequence.split()
      else if (meta && sequence.editing() && (key==='i' || key==='o')) $(key==='i'?'in':'out').click()
      else return
      event.preventDefault()
    }
  })
  function applyStyle(transition) {
    for (const clip of clips) {
      if (clip.card || transition!=='cut') clip.brand=id
      else delete clip.brand
      if (transition==='cut') delete clip.transition
      else clip.transition=transition
    }
  }
  async function prepareStyle(replace=false) {
    const ticket=++loading
    try {
      const ref=projectDraft().brand || await storeKit(await builtin())
      if (ticket!==loading) return
      currentBrand=ref
      const target=replace?ref.id:brandOf(clips) || ref.id
      const next=await loadKit({id:target})
      const images={}
      for (const key of ['logo','mark']) if (next[key]) {
        const img=new Image()
        img.src=next[key]
        await img.decode()
        images[key]=img
      }
      await Promise.all([700,next.font==='Montserrat'?800:700].map(weight=>document.fonts.load(weight+' 48px '+next.font)))
      if (ticket!==loading || !dialog.open) return
      kit=next
      id=target
      art=images
      const style=$('cards').style
      style.setProperty('--card-ink',kit.ink)
      style.setProperty('--card-accent',kit.accent)
      style.setProperty('--card-logo','url("'+kit.logo+'")')
      style.setProperty('--card-mark','url("'+(kit.mark||kit.logo)+'")')
      $('brand').textContent=kit.name
      if (replace) {
        applyStyle(effect())
        persist()
        error()
      }
      draw()
    } catch (e) {
      if (ticket!==loading) {
        $('brand').textContent='Brand unavailable'
        draw()
        error(e.message)
      }
    }
  }
  function previewCard() {
    const c=selected()
    if (!c?.card || !kit) return
    $('placeholder').hidden=true
    $('canvas').hidden=false
    paintCard($('canvas').getContext('2d'),kit,art,c,active)
    $('meta').textContent=kit.name+' · '+c.frames+' frames · Silent'
  }
  function showStyle(full) {
    stopPreview()
    const i=Math.min(active,clips.length-2)
    $('preview').hidden=i<0
    $('preview').disabled=!kit
    if (i>=0) {
      $('preview').innerHTML=icon('play')+' Preview '+(i+1)+' → '+(i+2)
      $('preview').title='Preview using the last and first frames of these chapters'
    }
    $('cards').hidden=!items.length
    $('effects').hidden=!clips.length
    $('rebrand').hidden=!currentBrand || currentBrand.id===id
    types.forEach(button=>button.disabled=full || !kit || (!firstVideo() && clips.length>=maxClips-1))
    for (const button of transitions) {
      button.disabled=!kit
      button.setAttribute('aria-pressed',String(effect()===button.dataset.transition))
      if (kit?.transition===button.dataset.transition) button.title='Brand default'
      else button.removeAttribute('title')
    }
    const short=clips.some((c,i)=>i && !joinFrames(clips[i-1],c))
    $('explain').textContent=effect()==='cut'?'Go straight to the next chapter.'+
      (kit && kit.transition!=='cut'?' Your brand uses '+kit.transition+'.':''):
      (effect()==='fade'?'Fade through the brand background.':'Wipe with the brand accent color.')+
      ' Up to 0.6 s per join. Audio timing stays the same.'+
      (short?' Joins next to clips under three frames stay cuts.':'')
  }
  function stopPreview() {
    preview?.abort()
    preview=null
    $('join-canvas').hidden=true
  }
  $('preview').onclick=async ()=>{
    sequence.edit()
    if (preview) return showStyle(clips.length>=maxClips)
    video.pause()
    error()
    const job=preview=new AbortController()
    $('preview').textContent='Stop preview'
    try {
      await previewJoin($('join-canvas'),clips,Math.min(active,clips.length-2),kit,art,job.signal)
    } catch (e) {
      if (!job.signal.aborted) error(e.message)
    } finally {
      if (job===preview) showStyle(clips.length>=maxClips)
    }
  }
  function release() {
    clipLoad?.abort()
    sequence.edit()
    $('start').hidden=true
    stopPreview()
    session++
    playing=false
    cancelAnimationFrame(raf)
    video.pause()
    video.removeAttribute('src')
    video.load()
    if (objectURL) URL.revokeObjectURL(objectURL)
    objectURL=meta=null
    $('edit').hidden=video.hidden=true
    $('canvas').hidden=true
    $('placeholder').hidden=false
    $('meta').textContent=''
    $('play').innerHTML=icon('play')+' Play trim'
  }
  function updateClock(next) {
    if (!meta) return
    frame=clamp(next,meta.frames-1)
    annotations.clock(frame)
    camera.clock(frame)
    sequence.sourceFrame(frame)
    $('scrub').value=frame
    if(document.activeElement!==$('seconds-at'))$('seconds-at').value=Number((frame/30).toFixed(3))
    if (document.activeElement!==$('frame')) $('frame').value=frame
    $('prev').disabled=frame===0
    $('next').disabled=frame===meta.frames-1
  }
  function seek(next) {
    if (preview) showStyle(clips.length>=maxClips)
    video.pause()
    updateClock(next)
    $('frame').value=frame
    video.currentTime=(frame+.5)/30
  }
  function bounds() {
    const c=selected()
    // Artwork can finish loading while a frame number is still being typed.
    // Keep uncommitted input until change, just as we do for the playhead.
    for (const key of ['first','last']) {
      if (document.activeElement!==$(key)) $(key).value=c[key]
    }
    const bar=$('track').firstElementChild
    bar.style.left=c.first/meta.frames*100+'%'
    bar.style.width=sourceLength(c)/meta.frames*100+'%'
    $('mute').disabled=!meta.audio
    $('mute').checked=c.mute
    video.muted=c.mute
  }
  function draw(snap=false) {
    const c=selected()
    const full=clips.length>=maxClips
    showStyle(full)
    $('add').disabled=!items.length || full
    $('import').disabled=full
    $('source').disabled=!items.length
    $('copy').disabled=full
    $('order').hidden=!clips.length
    $('details').hidden=!c
    $('replace').hidden=!c || !!c.card
    $('replace').disabled=!!clipLoad
    $('total').textContent=clips.length+' / '+maxClips+' · '+clock(totalFrames(clips))
    const incomplete=subtitles?.cues.some(cue=>!validText(cue.text))
    $('play').disabled=!!(subtitles?.burn && incomplete)
    const unlabeled=clips.findIndex(clip=>clip.annotations?.some(m=>hasText(m.type) && !m.text.trim()))
    $('render').disabled=!c || !firstVideo() || (!meta && !c.card) || !!(brandOf(clips) && !kit) ||
      incomplete || unlabeled>=0 || clips.some(clip=>(!clip.card && !source(clip)) || !clip.title.trim())
    annotations.draw(c,meta,frame)
    camera.draw(c,meta,frame)
    mixer.draw(mix,totalFrames(clips),!!firstVideo())
    captions.draw(subtitles,totalFrames(clips),meta,clips)
    showLinks()
    sequence.draw({clips,mix,subtitles,active,meta,src:objectURL,kit,art,ready:!$('render').disabled,frame:frame??0,snap})
    $('heading').textContent=c?.card?cardName[c.card]+' card':c?'Clip '+(active+1)+' · '+(source(c)?typeOfTake(source(c).run):'Unavailable'):'Source preview'
    $('note').textContent=c?'The first recording sets the video size and version in History. Viewers can see chapter names. Check them before sharing.':
      'Import an MP4 up to 256 MiB and one hour long. Workspace makes a 30 fps editing copy on this computer. Your original file stays unchanged.'
    if (c && !firstVideo()) $('note').textContent='Add at least one recording to create your video.'
    if (recorder.workspace) $('note').textContent=c?'Edits leave the original recordings unchanged. Chapter names appear in the exported MP4.':'Choose a completed recording from this project.'
    if (unlabeled>=0) $('note').textContent='Open Annotate in chapter '+(unlabeled+1)+' to fill in or remove the empty label.'
    if (incomplete) $('note').textContent='Open Captions to finish or remove the incomplete line.'
    $('warning').textContent=originalWarning(clips)
    $('warning').hidden=!$('warning').textContent
    $('card-editor').hidden=!c?.card
    $('canvas').hidden=!c?.card || !kit
    $('name-field').hidden=$('sound').hidden=!!c?.card
    if (c?.card) {
      if (document.activeElement!==$('headline')) $('headline').value=c.title
      if (document.activeElement!==$('subtitle')) $('subtitle').value=c.subtitle
      $('seconds').value=c.frames/30
      previewCard()
    } else if (c) {
      if (document.activeElement!==$('title')) $('title').value=c.title
      $('mute').disabled=true
      if (meta) bounds()
    }
    let offset=0
    $('current-chapter').hidden=clips.length<2
    $('list').replaceChildren(...clips.map((clip,i)=>{
      const row=document.createElement('div')
      row.className='cut-row'
      const select=document.createElement('button')
      select.setAttribute('aria-pressed',String(i===active))
      const index=document.createElement('span')
      index.textContent=String(i+1).padStart(2,'0')
      const label=document.createElement('div')
      const title=document.createElement('b')
      title.textContent=clip.title.trim() || 'Name this chapter'
      const detail=document.createElement('small')
      const item=source(clip)
      detail.textContent=clock(offset)+' · '+(clip.card?cardName[clip.card]+' card · '+clip.frames/30+' s':
        (item?(Number.isInteger(item.index)?'V'+(item.index+1)+' ':'')+typeOfTake(item.run):'Unavailable')+
        ' · '+lengthOf(clip)+' frames'+(clip.speed?' · '+clip.speed+'×':'')+(clip.freezes?' · Freeze':'')+(clip.mute?' · Muted':''))
      offset+=lengthOf(clip)
      label.append(title,detail)
      select.append(index,label)
      select.onclick=()=>openClip(i)
      row.append(select)
      for (const move of [-1,1]) {
        const button=document.createElement('button')
        const dir=move===1?'down':'up'
        button.innerHTML=icon(dir)
        button.setAttribute('aria-label','Move chapter '+(i+1)+' '+dir)
        button.disabled=!clips[i+move]
        button.onclick=()=>{
          const current=selected()
          clips.splice(i+move,0,clips.splice(i,1)[0])
          active=clips.indexOf(current)
          persist(null,{type:'move',from:i,to:i+move})
          draw()
          $('list').children[i+move].firstElementChild.focus()
        }
        row.append(button)
      }
      return row
    }))
  }
  async function readSource(item,imported,signal) {
    if (!item) throw Error('This recording is unavailable. Remove the clip or restore the local take.')
    const {run,version}=item
    const report=await request(run.take,'report',null,false,signal)
    const sha256=report.output?.sha256
    const mode=run.masked?'mask':run.imported?'import':run.manual?'supervise':'start'
    if (report.status!=='complete' || Date.parse(report.finishedAt)!==run.at ||
        (run.video && run.video!==sha256) || !await matchesTake(report,version,mode))
      throw Error('Recording differs from the saved take.')
    signal.throwIfAborted()
    const details=await request(run.take,'clip-info',{sha256},false,signal)
    signal.throwIfAborted()
    // Reuse the exact blob verified just before committing the import.
    let file
    if (imported?.id===run.take && imported.sha256===sha256) file=imported.movie
    else {
      file=await request(run.take,'movie',null,false,signal)
      await checkSource(report,file)
      signal.throwIfAborted()
    }
    if (details.finishedAt!==report.finishedAt || details.sha256!==sha256)
      throw Error('Recording changed during verification.')
    return {run,report,sha256,file,details}
  }
  function showSource({details,file},offset) {
    const c=selected()
    meta=details
    video.classList.toggle('portrait',meta.height>meta.width)
    $('meta').textContent=meta.width+' × '+meta.height+' · 30 fps · '+(meta.audio?'Audio':'Silent')
    $('placeholder').hidden=true
    $('edit').hidden=video.hidden=false
    $('end').textContent='of '+(meta.frames-1)
    for (const field of ['scrub','frame','first','last']) $(field).max=meta.frames-1
    video.src=objectURL=movieURL(file)
    seek(Math.min(c.last,c.first+offset))
    draw(true)
  }
  async function openClip(i,add=false,offset=0,imported) {
    release()
    const token=session
    error()
    const item=add?items[i]:source(clips[i])
    if (!add) active=i
    draw(true)
    if (!add && selected().card) {
      $('message').textContent=kit?'':'Loading brand artwork…'
      return
    }
    $('message').textContent='Verifying recording…'
    $('render').disabled=$('add').disabled=$('import').disabled=true
    const controller=clipLoad=new AbortController()
    $('batch').disabled=$('saved').disabled=true
    $('replace').disabled=true
    try {
      const loaded=await readSource(item,imported,controller.signal)
      if (token!==session) return
      const {run,report,sha256,details}=loaded
      if (add) {
        const style=effect()
        active=clips.length
        while (active>0 && clips[active-1].card==='closing') active--
        clips.splice(active,0,{take:run.take,sha256,finishedAt:report.finishedAt,first:0,last:details.frames-1,
          title:'Chapter '+(active+1),mute:false})
        if (style!=='cut') Object.assign(selected(),{transition:style,brand:brandOf(clips)})
        persist(null,{type:'insert',index:active})
      }
      const c=selected()
      if (c.sha256!==sha256 || c.finishedAt!==report.finishedAt || c.last>=details.frames)
        throw Error('The selected range no longer matches this recording.')
      showSource(loaded,offset)
      if (add) $('list').scrollTop=$('list').scrollHeight
    } catch (e) {
      if (token!==session) return
      $('message').textContent='Preview unavailable'
      draw()
      error(e.message)
    } finally {
      if (clipLoad===controller) {
        clipLoad=null
        $('batch').disabled=$('saved').disabled=false
        $('replace').disabled=false
      }
    }
  }
  function empty() {
    release()
    active=-1
    draw()
    $('message').textContent=items.length?'Choose a recording and select Add clip.':recorder.workspace?
      'Save a recording in this workspace to start editing.':'Record a walkthrough or import an MP4 to start editing.'
    $('start').hidden=!!items.length
  }
  $('record').onclick=()=>{
    dialog.close()
    document.getElementById('record').click()
  }
  function loadSources() {
    items=listTakes(project).filter(item=>item.run.status==='complete' && !item.run.assembled)
    $('source').replaceChildren(...items.map((item,i)=>new Option(name(item)+(item.run.maskPlan?' · Unmasked':''),i)))
    if (!items.length) $('source').add(new Option('No recordings'))
  }
  $('import-first').onclick=$('import').onclick=()=>$('file').click()
  function cancelImport() {
    importing?.abort()
    importing=null
    $('importing').close()
  }
  $('cancel-import').onclick=cancelImport
  $('importing').oncancel=cancelImport
  if(recorder.importImage){
    const tools=document.getElementById('ann-tools')
    const file=document.createElement('input')
    file.type='file'
    file.accept='image/png,image/jpeg,image/webp'
    file.hidden=true
    const button=document.createElement('button')
    button.id='ann-image'
    button.innerHTML=icon('frame')+'Image'
    button.onclick=()=>file.click()
    file.onchange=()=>{addFile(file.files[0],'image');file.value=''}
    tools.append(button,file)
    document.getElementById('ann-tab').lastChild.textContent='Overlays'
    const notice=document.createElement('small')
    notice.textContent='Added media is uploaded to this workspace. Use WAV, MP3 or M4A up to 2 min 54 s per track.'
    document.getElementById('mix-tracks').before(notice)
  }
  $('file').onchange=()=>{
    addFile($('file').files[0])
    $('file').value=''
  }
  async function addFile(file,track,forReplacement=false) {
    if (!file || importing || !dialog.open || (!forReplacement && !track && clips.length>=maxClips)) return
    const job=importing=new AbortController()
    video.pause()
    sequence.returnToSource()
    if (preview) showStyle(clips.length>=maxClips)
    error()
    $('import-heading').textContent='Importing '+(track==='image'?'image':track?trackLabel[track].toLowerCase():'MP4')
    $('import-status').textContent=recorder.workspace?'Preparing and uploading media to your workspace. Keep this window open.':track?'Preparing and checking the audio on this computer. Keep this window open.':
      'Preparing and checking a 30 fps editing copy on this computer. Keep this window open.'
    $('cancel-import').textContent='Cancel import'
    const progress=$('importing').querySelector('progress')
    progress.hidden=false
    progress.removeAttribute('value')
    const began=performance.now()
    const elapsed=()=>{
      $('import-time').textContent=(file.size/1048576).toFixed(2)+' MiB · '+Math.floor((performance.now()-began)/1000)+' s elapsed'
    }
    elapsed()
    const timer=setInterval(elapsed,1000)
    job.signal.addEventListener('abort',()=>clearInterval(timer),{once:true})
    $('importing').showModal()
    try {
      if(track==='image'){
        const asset=await recorder.importImage(file,job.signal)
        if(job!==importing)return
        annotations.image(asset)
        cancelImport()
        return
      }
      if (track) {
        const asset=await importAudio(file,job.signal)
        if (job!==importing) return
        mixer.attach(track,asset)
        cancelImport()
        return
      }
      const result=await recorder.importMovie(file,job.signal,(stage,message)=>{
        if(importing!==job)return
        progress.max=3
        progress.value=stage-1
        $('import-status').textContent='Step '+stage+' of 3 · '+message
      })
      if (job!==importing) return
      loadSources()
      const index=items.findIndex(item=>item.run.take===result.id)
      $('source').selectedIndex=index
      importing=null
      $('importing').close()
      if (forReplacement) return result
      await openClip(index,true,0,result)
    } catch (e) {
      if (job!==importing) return
      importing=null
      $('import-heading').textContent=(track==='image'?'Image':track?'Audio':'MP4')+' import failed'
      $('import-status').textContent=e.message
      $('importing').querySelector('progress').hidden=true
      $('cancel-import').textContent='Close'
    } finally {clearInterval(timer)}
  }
  const replacement=setupReplacement({
    readSource,name,items:()=>items,importFile:file=>addFile(file,null,true),
    kit:()=>kit,
    commit(original,next,loaded,offset,timing) {
      if (entry()!==project || selected()!==original || !dialog.open || !save())
        throw Error('The draft changed or could not be saved. Reopen Workspace before replacing footage.')
      clips[active]=next
      mix=timing.mix
      subtitles=timing.subtitles
      persist()
      release()
      showSource(loaded,offset)
    }
  })
  $('replace').onclick=()=>{
    video.pause()
    sequence.edit()
    if (preview) showStyle(clips.length>=maxClips)
    replacement.open(selected(),objectURL,meta,active,selected()===firstVideo(),{clips,mix,subtitles,follow:project.follow})
  }
  function openFeedback(context) {
    const reviewed=project.assemblyReview
    const run=reviewed && listTakes(project).find(({run})=>run.assembled && run.take===reviewed.take &&
      (!run.video || run.video===reviewed.sha256))?.run
    feedback.open(reviewed,run,context)
    return run
  }
  function open(context,addTake) {
    timings.clear()
    openedByLink=location.hash==='#assemble'
    project=entry()
    notice()
    past.length=future.length=0
    typing=null
    updateHistory()
    kit=id=art=currentBrand=null
    $('brand').textContent='Loading brand…'
    loadSources()
    clips=structuredClone(project.assembly || [])
    mix=structuredClone(project.mix)
    subtitles=structuredClone(project.subtitles)
    captions.selected=0
    const run=openFeedback(context)
    mixer.chapters()
    document.querySelector('#screen video')?.pause()
    document.getElementById('history')?.close()
    $('save').textContent=clips.length?(recorder.workspace?'Saved in workspace':'Saved locally'):''
    error()
    present(dialog)
    const index=addTake?items.findIndex(item=>item.run.take===addTake):-1
    if (index>=0 && clips.length<maxClips) {
      $('source').selectedIndex=index
      openClip(index,true)
    } else if (!clips.length) empty()
    else if (context && run?.clips) {
      release()
      active=0
      draw(true)
      if (!feedback.jump()) openClip(0)
    } else openClip(0)
    prepareStyle()
  }
  dialog.onclose=()=>{
    // A queued close can arrive after the next navigation or reopen.
    if (dialog.open) return
    savedCuts.close()
    replacement.close()
    cancelImport()
    if (openedByLink && location.hash==='#assemble') history.replaceState(null,'',location.pathname+location.search)
    release()
    feedback.reset()
    sequence.reset()
    past.length=future.length=0
    loading++
    kit=id=art=currentBrand=null
    $('cards').removeAttribute('style')
  }
  $('rebrand').onclick=()=>prepareStyle(true)
  for (const button of transitions) button.onclick=()=>{
    applyStyle(button.dataset.transition)
    persist()
    draw()
  }
  for (const button of types) button.onclick=()=>{
    const card=button.dataset.card
    const at=card==='opening'?0:card==='closing'?clips.length:active+1
    const title=card==='opening'?kit.title.trim() || projectDraft().name.trim() || kit.name:
      card==='closing'?kit.outro.trim() || kit.name:'New section'
    const transition=effect()
    clips.splice(at,0,{card,title:title.slice(0,80),subtitle:card==='opening'?kit.subtitle:'',
      frames:card==='opening'?72:60,brand:id})
    applyStyle(transition)
    persist(null,{type:'insert',index:at})
    openClip(at)
    $('list').children[at].firstElementChild.focus({preventScroll:true})
    $('list').scrollTop=$('list').children[at].offsetTop-$('list').firstElementChild.offsetTop
  }
  for (const key of ['headline','subtitle']) $(key).oninput=()=>{
    selected()[key==='headline'?'title':'subtitle']=$(key).value
    persist(key)
    draw()
  }
  $('seconds').onchange=()=>{
    selected().frames=Math.max(30,clamp(+$('seconds').value*30,300))
    persist(null,{type:'resize',index:active})
    draw()
  }
  for(const button of document.querySelectorAll('#assemble,#assemble-history'))button.onclick=()=>open()
  $('add').onclick=()=>openClip($('source').selectedIndex,true)
  $('copy').onclick=()=>{
    clips.splice(active+1,0,{...structuredClone(selected()),title:(selected().title.slice(0,73)+' (copy)')})
    delete clips[active+1].reviewIndex
    persist(null,{type:'insert',index:active+1})
    openClip(active+1)
  }
  $('remove').onclick=()=>{
    clips.splice(active,1)
    persist(null,{type:'remove',index:active})
    if (clips.length) openClip(Math.min(active,clips.length-1))
    else empty()
  }
  $('title').oninput=()=>{
    selected().title=$('title').value
    persist('title')
    draw()
  }
  $('mute').onchange=()=>{
    selected().mute=$('mute').checked
    persist()
    draw()
  }
  function trim(key,value) {
    const c=selected()
    c[key]=clamp(value,meta.frames-1)
    $(key).value=c[key]
    if (c.first>c.last) c[key==='first'?'last':'first']=c[key]
    trimAnnotations(c)
    trimFreezes(c)
    seek(c[key])
    persist(null,{type:'trim',index:active})
    draw()
  }
  $('in').onclick=()=>trim('first',frame)
  $('out').onclick=()=>trim('last',frame)
  $('first').onchange=()=>trim('first',+$('first').value)
  $('last').onchange=()=>trim('last',+$('last').value)
  $('reset').onclick=()=>{
    selected().first=0
    trim('last',meta.frames-1)
    seek(0)
  }
  $('seconds-at').onchange=()=>{
    const field=$('seconds-at')
    if(meta&&Number.isFinite(field.valueAsNumber))seek(field.valueAsNumber*30)
    field.value=Number((frame/30).toFixed(3))
  }
  $('frame').onchange=()=>seek(+$('frame').value)
  $('prev').onclick=()=>seek(frame-1)
  $('next').onclick=()=>seek(frame+1)
  $('scrub').oninput=()=>seek(+$('scrub').value)
  video.onseeked=()=>updateClock(Math.floor(video.currentTime*30))
  video.onplay=()=>{
    sequence.edit()
    if (preview) showStyle(clips.length>=maxClips)
    function tick() {
      if (!meta || video.paused) return
      const now=Math.floor(video.currentTime*30)
      if (playing && now>selected().last) return seek(selected().last)
      updateClock(now)
      raf=requestAnimationFrame(tick)
    }
    cancelAnimationFrame(raf)
    tick()
  }
  video.onpause=()=>{
    playing=false
    $('play').innerHTML=icon('play')+' Play trim'
  }
  $('play').onclick=async ()=>{
    if (!video.paused) return video.pause()
    if (selected().speed || selected().freezes || subtitles?.burn) return sequence.previewTrim()
    seek(selected().first)
    playing=true
    $('play').innerHTML=icon('pause')+' Pause'
    try { await video.play() } catch { if (meta) error('Unable to play the clip.') }
  }
  $('render').onclick=async()=>{
    try {
      if (project!==entry()) throw Error('Reopen the project to continue.')
      const plan=cuts(clips)
      if (!$('warning').hidden && !confirm($('warning').textContent+' Render with these originals?')) return
      const result=recorder.assemble(source(firstVideo()).version,plan,brandOf(plan)?kit:undefined,mixPlan(mix),captionPlan(subtitles))
      if (recorder.workspace) await result
      dialog.close()
    } catch (e) { error(e.message) }
  }
  function restoreAssembly(sequence,sound,lines,context) {
    const next=cuts(sequence)
    const nextMix=mixPlan(sound)
    const nextCaptions=captionPlan(lines)
    const target=entry()
    const prior=target.assembly
    const priorMix=target.mix
    const priorCaptions=target.subtitles
    const priorReview=target.assemblyReview
    // Re-enter an in-progress revision without resetting edits made since the review.
    if (context && priorReview?.take===context.take && priorReview.sha256===context.sha256) {
      open(context)
      return true
    }
    let same=false
    // Compare normalized sequences. Object key order can change when applying a style.
    if (prior?.length) {
      try { same=JSON.stringify(cuts(prior))===JSON.stringify(next) && JSON.stringify(mixPlan(priorMix))===JSON.stringify(nextMix) &&
        JSON.stringify(captionPlan(priorCaptions))===JSON.stringify(nextCaptions) }
      catch { /* An unfinished draft still needs a replacement confirmation. */ }
    }
    if ((prior?.length || priorMix || priorCaptions) && !same &&
        !confirm('Replace your current assembly draft with this sequence? Rendered videos, approvals and links will stay unchanged.')) return
    if (context) next.forEach((c,i)=>{c.reviewIndex=i})
    target.assemblyReview=context?{take:context.take,sha256:context.sha256}:undefined
    target.assembly=next
    target.mix=nextMix
    target.subtitles=nextCaptions
    if (!save()) {
      target.assembly=prior
      target.mix=priorMix
      target.subtitles=priorCaptions
      target.assemblyReview=priorReview
      throw Error('Unable to save this sequence. Reload Workspace before trying again.')
    }
    open(context)
    return true
  }
  return Object.assign(restoreAssembly,{open})
}
