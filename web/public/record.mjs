import { portable } from './brand-kit.mjs'
import { readDraft, toScenario, externalInputs } from './model.mjs'
import { checkMovie, checkReport, matchesTake, remember } from './evidence.mjs'
import { setupProfiles } from './profiles.mjs'
import { icon } from './ui.mjs'
import { maxAudioBytes } from './mix-plan.mjs'
import { captionPlan,captionWindow,subtitleFile } from './caption-plan.mjs'

const $ = id => document.getElementById(id)
const panel = $('capture')
const key = () => Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,'0')).join('')
const labels = {
  ready:'Scripted steps', starting:'Starting the local recorder', preparing:'Preparing the browser and media',
  recording:'Recording', rendering:'Rendering camera moves and title cards', finishing:'Checking output',
  paused:'Capture paused', waiting:'Waiting for Chrome focus', manual:'Recording in Chrome', discarded:'Take discarded',
  stopping:'Stopping the recorder', cancelled:'Recording stopped', failed:'Recording failed', complete:'Recording complete'
}
const terminal = phase => ['complete','discarded','cancelled','failed'].includes(phase)
function assemblyFilename(name,format='mp4') {
  const label=name?.normalize('NFC').replace(/[^\p{L}\p{N}\p{M}]+/gu,'-').replace(/^-|-$/g,'')
  return 'assembly'+(label?'-'+[...label].slice(0,55).join(''):'')+'.'+format
}
const duration = seconds => Math.floor(seconds/60) + ':' + String(Math.floor(seconds%60)).padStart(2,'0')

export async function request(id,action,body,approved=false,signal) {
  if (!/^[0-9a-f]{64}$/.test(id)) throw Error('Invalid take identifier.')
  const binary=action==='audio-import'?'application/octet-stream':action==='import'?'video/mp4':null
  const response = await fetch('/studio-api/'+id+'/'+action, {
    method:'POST', headers:{'Content-Type':binary || 'application/json','X-Itsademo':'studio',
      ...(approved ? {'X-Itsademo-Actions':'approved'} : {})},
    body:binary?body:JSON.stringify(body || {}), cache:'no-store', signal
  })
  if (!response.ok) {
    const reason = await response.json().catch(()=>null)
    throw Object.assign(Error(reason?.error || 'The local recorder is unavailable.'),{code:response.status})
  }
  return action === 'movie' || action === 'preview' ? response.blob() : response.json()
}

export function previewAssembly(payload,signal) {
  return request(key(),'preview',payload,false,signal)
}

export async function importAudio(file,signal) {
  if (!file.size || file.size>maxAudioBytes || !/\.(mp3|wav|m4a)$/i.test(file.name))
    throw Error('Choose a WAV, MP3 or M4A file up to 128 MiB.')
  const id=key()
  const report=await request(id,'audio-import',file,false,signal)
  if (report.kind!=='audio' || await checkMovie({output:report.source},file)!=='Hash matches')
    throw Error('The imported audio differs from the selected file.')
  signal.throwIfAborted()
  const {samples,sha256,peaks}=report
  return {id,samples,sha256,peaks}
}

export function setupRecorder({draft,snapshot,entries,save,review,download,onFinish}) {
  let take, polling, visible, lastResult
  const profiles = setupProfiles(request,render)
  // Imported footage and edits can belong to a draft without a playable script.
  function savedScript(version) {
    try { return toScenario(version.draft) }
    catch { return {scenes:[]} }
  }
  async function importMovie(file,signal,progress=()=>{}) {
    if (take) throw Error('Wait for the current recording or render to finish.')
    if (!file.size || file.size>256*1024*1024 || !/\.mp4$/i.test(file.name))
      throw Error('Choose a nonempty MP4 up to 256 MiB.')
    if (!save()) throw Error('Reload Workspace before importing. The project could not be saved.')
    const original=draft(),id=key()
    progress(1,'Preparing a 30 fps editing copy. Keep this window open.')
    const report=checkReport(await request(id,'import',file,false,signal))
    progress(2,'Checking the original file against the imported source.')
    if (report.kind!=='imported' || await checkMovie({output:report.source},file)!=='Hash matches')
      throw Error('The selected file differs from the imported source.')
    progress(3,'Loading and verifying the editing copy.')
    const movie=await request(id,'movie',null,false,signal)
    if (await checkMovie(report,movie)!=='Hash matches') throw Error('The editing copy could not be verified.')
    signal.throwIfAborted()
    if (original!==draft() || take) throw Error('The active project changed. Reopen Assemble to continue.')
    const version=snapshot()
    remember(version,report,true)
    const run=version.runs.find(r=>r.at===Date.parse(report.finishedAt))
    run.take=id
    if (!save()) {
      version.runs.splice(version.runs.indexOf(run),1)
      throw Error('Browser storage changed or is full. Reload Workspace and try again.')
    }
    onFinish()
    return {id,movie,sha256:report.output.sha256}
  }
  function header() {
    const live = take && ['manual','recording'].includes(take.state.phase) && !take.disconnected
    $('record').dataset.active = live ? 'yes' : 'no'
    $('record').querySelector('b').textContent = take ? live ? 'Recording' : 'View status' : lastResult ? 'View take' : 'Record'
  }
  function message(text) {
    $('capture-alert').hidden = !text
    $('capture-alert').textContent = text || ''
  }
  function show(item) {
    visible = item
    const {draft,script} = item
    $('capture-heading').textContent = item.cutName || draft.name
    $('capture-url').textContent = script.scenes[0]?.steps[0]?.url || ''
    $('capture-scenes').replaceChildren(...script.scenes.map((scene,i)=>{
      const row = document.createElement('details')
      const label = document.createElement('summary')
      label.innerHTML = '<span></span><b></b><small></small>'
      label.querySelector('b').textContent = scene.name
      label.querySelector('small').textContent = scene.steps.length + (scene.steps.length===1?' instruction':' instructions')
      row.append(label)
      const list = document.createElement('ol')
      for (const step of scene.steps) {
        const li = document.createElement('li')
        const target = step.target
        const name = target ? target.name || Object.values(target)[0] : ''
        li.textContent = [step.action,name,step.label,step.text,step.duration ? step.duration+' ms' : ''].filter(Boolean).join(' · ')
        list.append(li)
      }
      row.append(list)
      return row
    }))
    document.querySelector('#screen video').pause()
    if (item.state.phase === 'ready') profiles.open(item,key())
    else render(item)
    if (!panel.open) panel.showModal()
  }

  function render(item) {
    if (visible !== item) return
    const {state,draft,report} = item
    const {phase,started,finished,scene} = state
    const ready = phase === 'ready'
    const mode = state.mode || item.mode || 'start'
    const manual = mode === 'supervise'
    const masked = mode === 'mask'
    const assembled = mode === 'assemble'
    const imported = mode === 'import'
    const editing = masked || assembled || imported
    const saved = mode.includes('profile')
    const windowed = ready ? $('include-window').checked : mode.endsWith('-window')
    const total = draft.scenes.reduce((n,scene)=> n+scene.steps.length,0)
    const summary = imported ? ['Imported MP4','30 fps',...(report ? [report.width+' × '+report.height,report.audio?'Audio on':'No audio']:[])] :
      assembled ? ['Assembly',...(report ? [report.clips.length+' chapters',
      report.width+' × '+report.height,report.audio?'Audio on':'No audio']:[])] :
      masked ? ['Masked copy','No audio',...(report ? [report.plan.width+' × '+report.plan.height,
      report.plan.ranges.length===1?'1 mask':report.plan.ranges.length+' masks'] : [])] :
      manual ? ['Supervised','1920 × 1080','Address bar visible'] : [
      ...(saved ? ['Saved profile'] : []), ...(windowed ? ['Address bar visible'] : []),
      draft.scenes.length+(draft.scenes.length===1?' scene':' scenes'), total+(total===1?' step':' steps'),'1440 × 810',
      draft.brand?.name || 'Default style',draft.voice ? 'Voice on' : 'Voice off'
    ]
    $('capture-summary').replaceChildren(...summary.map(text=>{const el=document.createElement('span'); el.textContent=text; return el}))
    $('capture-options').hidden = !ready
    $('capture-url').hidden = editing
    $('capture-scenes').hidden = manual || editing
    const expand=$('expand-scenes'),scenes=$('capture-scenes')
    expand.hidden=scenes.hidden
    const updateLabel=()=>{expand.textContent=scenes.querySelector('details:not([open])')?'Expand all scenes':'Collapse all scenes'}
    expand.onclick=()=>{
      const open=!!scenes.querySelector('details:not([open])')
      for(const detail of scenes.children)detail.open=open
      updateLabel()
    }
    for(const detail of scenes.children)detail.ontoggle=updateLabel
    updateLabel()
    $('manual-guide').hidden = !manual || terminal(phase)
    const count = draft.scenes.length
    const current = phase === 'recording' && Number.isInteger(scene)
    const end = terminal(phase)
    const movie = !!state.movie
    const failed = report?.steps?.findIndex(step=>step.status==='failed') ?? -1
    const failedScene = failed < 0 ? -1 : item.script.scenes.flatMap((s,i)=>s.steps.map(()=>i))[failed]
    $('capture-phase').textContent = assembled ? 'Video assembly' : masked ? 'Privacy masks' : ready ? item.revision || 'Local recording' : end ? 'Local take' : 'Recorder running'
    $('action-check').hidden = !ready || manual || !externalInputs(draft,location.origin)
    if (!$('action-check').hidden) {
      $('action-check').querySelector('span').textContent =
        'I reviewed the steps and approve the clicks and form entries on '+new URL(draft.url).host+
        ' for this take. I checked for changes from any earlier runs.'
    }
    $('capture-label').textContent = item.disconnected ? 'Status unavailable' :
      imported && movie ? 'MP4 imported' :
      assembled ? ({starting:'Preparing assembly',preparing:'Checking clips',rendering:'Rendering chapters',
        complete:'Assembly saved',failed:'Could not create assembly',cancelled:'Render cancelled',
        stopping:'Cancelling render'})[phase] || labels[phase] :
      masked ? ({starting:'Preparing masked copy',preparing:'Checking source',rendering:'Applying masks',
        complete:'Masked copy saved',failed:'Could not create masked copy',cancelled:'Render cancelled',
        stopping:'Cancelling render'})[phase] || labels[phase] :
      manual && ready ? 'How to record' : manual && phase === 'preparing' ? 'Opening Chrome and the capture panel' :
      current ? 'Recording scene '+(scene+1)+' of '+count : labels[phase]
    $('clock').textContent = movie && report?.output ? report.output.seconds.toFixed(1)+'s video' :
      manual ? (phase === 'paused' && state.recorded != null ? duration(state.recorded)+' captured' : '') :
      started ? duration(Math.max(0,(finished || Date.now())-started)/1000) : ''
    const meter = $('capture-meter')
    meter.hidden = manual || ready || phase==='failed' || phase==='cancelled'
    meter.max = count+1
    if (current || movie) meter.value = movie ? count+1 : scene+1
    else meter.removeAttribute('value')
    const rows = manual || editing ? [] : [...$('capture-scenes').children]
    for (const [i,row] of rows.entries()) {
      const done = movie || phase === 'rendering' || (current && i<scene) || (failedScene >= 0 && i<failedScene)
      row.dataset.state = done ? 'done' : i===failedScene ? 'failed' : current && i===scene ? 'active' : ''
      row.querySelector('span').innerHTML = done ? icon('check') : i===failedScene ? icon('close') : String(i+1).padStart(2,'0')
    }
    $('start-run').hidden = !ready
    $('stop-run').hidden = manual || ready || end || item !== take || !state.mode
    $('stop-run').textContent = editing?'Cancel render':'Stop recording'
    $('get-movie').lastChild.textContent = assembled?'Save assembly MP4':masked?'Save masked MP4':'Save MP4'
    $('stop-run').disabled = ['stopping','finishing'].includes(phase) || item.submitting
    $('get-report').hidden = !report
    $('get-movie').hidden = !movie
    $('capture-captions').hidden=true
    if (assembled && movie && report) {
      // Separate captions live in local take history. Use only the rendered time range.
      const lines=item.version.runs.find(run=>run.take===item.id)?.captions
      try {
        const track=captionWindow(captionPlan(lines),0,report.frames)
        if (track) {
          $('capture-captions').hidden=false
          $('capture-lines').textContent=(track.burn?'Burned-in captions':'Separate captions')+' · '+track.cues.length+(track.cues.length===1?' line':' lines')
          for (const format of ['srt','vtt']) $('get-'+format).onclick=()=>
            download(assemblyFilename(item.cutName,format),subtitleFile(track,format))
        }
      } catch { item.warning ||= 'Could not read the saved caption track. Check the captions in Assemble.' }
    }
    $('inspect-run').hidden = !report
    $('inspect-run').innerHTML = (movie ? 'Review take ' : 'Inspect failure ') + icon('arrow')
    $('reconnect').hidden = !item.disconnected
    $('forget-run').hidden = !item.disconnected
    $('capture-hint').textContent = imported ? 'This is the local editing copy. Review the picture and audio before sharing.' : assembled ? (
      movie ? 'Review the cuts, chapter titles and audio before sharing. Your approval and links are unchanged.' :
      end ? 'Your clips are unchanged. Reopen Assemble to adjust the sequence.' :
      'Keep this server running. Your source recordings are unchanged.') : masked ? (
      movie ? 'Check each mask and its first and last frames before sharing. Existing links still point to their previous video.' :
        end ? 'The original is unchanged. Reopen it in Review to adjust the masks.' :
        'Creating a silent copy. Keep the local server running. The original and its links are unchanged.') : manual ? (
      ready ? 'Close other dedicated Chrome windows first. This take skips the script, branding and effects.' :
      end ? (movie ? 'Review every frame for personal details before sharing. ' : '')+'Close the dedicated Chrome window before another take.' :
      (phase === 'paused' && state.reason ? state.reason+' ' : '')+'Check the floating panel for live status. Keep this server running.') :
      ready ? 'Expand scenes to review all instructions, including automatic navigation and narration. '+(saved ? 'Chrome will perform real actions with this profile. Use Supervised for sign-in or provider popups.' :
      'A fresh browser will perform real actions without a saved sign-in.')+
      (windowed ? ' Keep private URLs out of view.' : '')+(draft.voice ? ' Voice can download a local speech model.' : '') :
      !end ? 'You can close this panel and keep editing. Leave the local server running.' :
      movie ? 'Saved on this computer. Open Review to verify the video or save a copy.' :
      'Check which actions already ran before starting a new recording.'
    message(item.warning || state.error || state.warning || (ready && item.retryWarning))
  }

  function disconnected(item,error) {
    item.disconnected = true
    item.warning = 'Status unavailable. '+error.message+' Checking status will never start another recording.'
    header()
    render(item)
  }
  function clearPending(version) {
    delete version.pending
    delete version.pendingCuts
    delete version.pendingMix
    delete version.pendingCaptions
    delete version.pendingCutName
  }
  function finish(item) {
    clearTimeout(polling)
    take = null
    clearPending(item.version)
    if (!save()) item.warning = 'Could not update browser history. Save the result before closing.'
    onFinish()
    if (visible!==item || !panel.open) lastResult = item
    render(item)
    header()
  }
  async function poll(item) {
    if (take !== item || item.checking) return
    item.checking = true
    try {
      const state = await request(item.id,'status')
      if (take !== item) return
      item.state = state
      item.disconnected = false
      item.warning = ''
      header()
      if (!terminal(state.phase)) {
        render(item)
        polling = setTimeout(()=>poll(item),650)
        return
      }
      if (state.report) {
        const report = await request(item.id,'report')
        if (take !== item) return
        if (!await matchesTake(report,item.version,state.mode,item.version.pendingCuts,item.version.pendingMix,item.version.pendingCaptions)) throw Error('The returned report differs from this take.')
        item.report = report
        remember(item.version,report)
        const run=item.version.runs.find(run=>run.at===Date.parse(report.finishedAt))
        run.take=item.id
        if (item.cutName) run.cutName=item.cutName
      } else {
        item.version.runs.push({at:state.finished || Date.now(),status:state.phase,seconds:0,manual:state.mode==='supervise',masked:state.mode==='mask',assembled:state.mode==='assemble',...(item.cutName?{cutName:item.cutName}:{})})
      }
      finish(item)
    } catch (error) {
      if (take === item) disconnected(item,error)
    } finally { item.checking = false }
  }

  function preflight(version, revision) {
    if (take) return show(take)
    if (!version && lastResult) {
      const result = lastResult
      lastResult = null
      header()
      return show(result)
    }
    try {
      const current = structuredClone(version ? version.draft : draft())
      const {brand,...base} = current
      readDraft(base)
      const prior = version?.runs.at(-1)
      const retryWarning = version?.runs.some(run=>run.masked || run.maskPlan) ?
        'This records a new original. Check the steps for side effects and apply privacy masks again after recording.' :
        prior && prior.status !== 'complete' ?
        'The previous attempt was '+prior.status+'. Check which steps took effect before repeating them.' : ''
      show({draft:current,script:toScenario(current),state:{phase:'ready'},source:version,revision,retryWarning})
    } catch (error) {
      if (version) throw error
      $('script').click()
      $('json').textContent = error.message
      $('json').classList.add('invalid')
      $('json').focus()
    }
  }
  $('record').onclick = () => preflight()
  $('start-run').onclick = async () => {
    const item = visible
    if (take || item.state.phase !== 'ready' || $('start-run').disabled) return
    const mode = profiles.options()
    const approved = !$('action-check').hidden && $('allow-actions').checked
    if (mode !== 'supervise' && externalInputs(item.draft,location.origin) && !approved) return
    profiles.clear()
    item.warning = ''
    item.state = {phase:'starting',mode}
    item.submitting = true
    take = item
    header()
    render(item)
    let submitted = false
    try {
      const payload = mode === 'supervise' ? {url:item.draft.url} : await portable(item.draft)
      if (item.source && !entries().some(meta=>meta?.versions.includes(item.source)))
        throw Error('This version is no longer available.')
      if (JSON.stringify(item.source ? item.source.draft : draft()) !== JSON.stringify(item.draft))
        throw Error('The draft changed. Reopen Record to review it.')
      item.version = item.source || snapshot()
      item.id = key()
      item.version.pending = item.id
      if (!save()) throw Error('Save or export your draft and reload Workspace before recording. Browser storage changed or is full.')
      submitted = true
      item.state = await request(item.id,mode,payload,approved)
      item.submitting = false
      render(item)
      poll(item)
    } catch (error) {
      item.submitting = false
      if (submitted && !error.code) return disconnected(item,error)
      if (item.version) { delete item.version.pending; save() }
      take = null
      item.state = {phase:'ready'}
      if (item === visible && panel.open) profiles.open(item,key())
      item.warning = error.message
      render(item)
      header()
    }
  }
  function mask(version,source,plan) {
    if (take || version.pending) throw Error('Wait for the current recording or render to finish.')
    const run = version.runs.find(r=>r.take===source && !r.masked && r.status==='complete')
    if (!run || !entries().some(meta=>meta?.versions.includes(version)) || (run.video && run.video!==plan.sha256))
      throw Error('Open the original verified recording in Review.')
    run.video = plan.sha256
    renderEdit(version,'mask',{source,plan})
  }
  function renderEdit(version,mode,payload,cutName) {
    if (take || version.pending) throw Error('Wait for the current recording or render to finish.')
    const item = {id:key(),version,cutName,draft:version.draft,script:savedScript(version),
      state:{mode,phase:'starting'},submitting:true}
    version.pending = item.id
    if (mode==='assemble') {
      version.pendingCuts = payload.clips
      version.pendingMix = structuredClone(payload.mix)
      version.pendingCaptions = structuredClone(payload.captions)
      // Keep the author's label in browser history, outside the render request and report.
      if (cutName) version.pendingCutName=cutName
    }
    if (!save()) {
      clearPending(version)
      throw Error('Reload Workspace before rendering. The project could not be saved.')
    }
    take = item
    header()
    show(item)
    request(item.id,mode,payload).then(state=>{
      item.submitting = false
      item.state = state
      render(item)
      poll(item)
    }).catch(error=>{
      item.submitting = false
      if (!error.code) return disconnected(item,error)
      item.state = {mode,phase:'failed',error:error.message}
      finish(item)
    })
  }
  $('stop-run').onclick = async () => {
    const item = take
    if (!item || !confirm(['mask','assemble'].includes(item.state.mode)?'Cancel this render? Source recordings stay in History.':
      'Stop this recording? Actions already performed cannot be undone.')) return
    $('stop-run').disabled = true
    try {
      await request(item.id,'cancel')
      if (take === item && item.disconnected) poll(item)
    } catch (error) { if (take === item) disconnected(item,error) }
  }
  $('reconnect').onclick = () => { if (take) poll(take) }
  $('forget-run').onclick = () => {
    if (!take || !confirm('Stop tracking this run? It may still be running. Check the local server before recording again.')) return
    const item = take
    item.state = {phase:'failed'}
    finish(item)
    panel.close()
  }
  $('get-report').onclick = () => download('movie.run.json',JSON.stringify(visible.report,null,2)+'\n')
  async function withMovie(button,handler) {
    const item = visible
    button.disabled = true
    try {
      const file = item.state.movie ? await request(item.id,'movie') : null
      const saved = item.version.runs.find(run=>run.take===item.id)
      if (button === $('get-movie') && saved?.video && await checkMovie(item.report,file) !== 'Hash matches')
        throw Error('This video differs from the verified take. Check the local recording files.')
      if (item === visible && panel.open) handler(item,file)
    } catch (error) {
      if (item === visible) message(error.message)
    } finally { button.disabled = false }
  }
  $('get-movie').onclick = () => withMovie($('get-movie'),(item,file)=>download(item.state.mode==='assemble'?assemblyFilename(item.cutName):item.state.mode==='mask'?'masked.mp4':'movie.mp4',file))
  $('inspect-run').onclick = () => withMovie($('inspect-run'),(item,file)=>{
    panel.close()
    review(item.version,item.report,file,item.id)
  })
  panel.onclose = () => { profiles.clear(); visible = null }
  // Reconnect after a reload by polling the original id. Never resubmit actions.
  for (const meta of entries()) {
    const version = meta?.versions.find(v=>v.pending)
    if (!version) continue
    take = {id:version.pending, version, cutName:version.pendingCutName, draft:version.draft,script:savedScript(version),state:{phase:'starting'}}
    header()
    poll(take)
    break
  }
  async function showTake(version,id) {
    if (lastResult?.id === id) { lastResult=null; header() }
    const item = {version,id,cutName:version.runs.find(run=>run.take===id)?.cutName,draft:version.draft,script:savedScript(version),state:{phase:'finishing'}}
    show(item)
    try {
      const state = await request(id,'status')
      const report = await request(id,'report')
      const saved = version.runs.find(run=>run.take===id)
      if (!saved || saved.at !== Date.parse(report.finishedAt) || saved.status !== report.status ||
          (saved.video && saved.video !== report.output?.sha256) || !await matchesTake(report,version,state.mode,saved.clips,saved.mix,saved.captions))
        throw Error('This report does not match the saved take. Check the local recording files.')
      Object.assign(item,{state,report})
    } catch (error) { item.state = {phase:'failed',error:error.message} }
    render(item)
  }
  return {showTake,importMovie,mask,assemble:(version,clips,brand,mix,captions,name)=>renderEdit(version,'assemble',{clips,brand,mix,captions},name),rerun:preflight,running:()=>!!take}
}
