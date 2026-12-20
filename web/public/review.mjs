import { example } from './sample-review.mjs'
import { checkMovie, checkReport, findVersion, offsets, remember } from './evidence.mjs'
import { icon } from './ui.mjs'
import { setupFeedback } from './feedback.mjs'
import { setupMasks } from './masks.mjs'
import { lengthOf } from './cut-plan.mjs'
import { tracks,trackLabel } from './mix-plan.mjs'

const $ = selector => document.querySelector(selector)
const modal = $('#review')
const movie = $('#movie')
const time = seconds => Math.floor(seconds/60) + ':' + String(Math.floor(seconds%60)).padStart(2,'0')
const message = text => {
  $('#review-message').textContent = text
  $('#review-message').hidden = !text
}

export function setupReview({versions, current, edit, save, download, approve, mask, editAssembly}) {
  const feedback = setupFeedback({movie,download})
  let session = 0, file, report, match, url, dirty, notes = [], times = []
  const unsaved = () => dirty || $('#note').value.trim()
  const canLeave = () => !$('#approval-choice').inert && (!unsaved() || confirm('Discard unexported notes for this take?'))
  const editMasks = setupMasks({save,download,mask,canLeave})
  function release() {
    session++
    feedback.reset()
    movie.pause()
    movie.removeAttribute('src')
    movie.removeAttribute('poster')
    movie.load()
    if (url) URL.revokeObjectURL(url)
    url = file = report = match = null
    notes = []
    dirty = false
    $('#note').value = ''
    $('#run-steps').replaceChildren()
    $('#note-list').replaceChildren()
    $('#issue p').textContent = ''
    $('#take').textContent = ''
    $('#save-run').onclick = $('#fix').onclick = null
    $('#approval-choice').hidden = true
    $('#approve').onclick = null
    $('#share-reviewed').onclick = null
    $('#edit-masks').hidden = true
    $('#edit-masks').onclick = null
    message('')
  }

  function listNotes() {
    $('#download-notes').disabled = !notes.length
    $('#note-list').replaceChildren(...notes.map((note,i) => {
      const row = document.createElement('div')
      const jump = document.createElement('button')
      jump.textContent = time(note.at)
      jump.onclick = () => { movie.pause(); movie.currentTime = note.at }
      const text = document.createElement('span')
      text.textContent = note.text
      const remove = document.createElement('button')
      remove.setAttribute('aria-label','Remove note ' + (i+1))
      remove.innerHTML = icon('delete')
      remove.onclick = () => {
        notes.splice(i,1)
        dirty = notes.length > 0
        listNotes()
      }
      row.append(jump,text,remove)
      return row
    }))
  }
  $('#note').onfocus = () => movie.pause()
  $('#note-form').onsubmit = event => {
    event.preventDefault()
    const text = $('#note').value.trim()
    if (!text) return
    movie.pause()
    notes.push({at:Math.round(movie.currentTime*1000)/1000,text})
    dirty = true
    notes.sort((a,b) => a.at-b.at)
    $('#note').value = ''
    listNotes()
  }
  $('#download-notes').onclick = () => {
    const data = { name:$('#take').textContent, notes }
    if ($('#video-check').textContent === 'Hash matches') data.videoSha256 = report.output.sha256
    download('review-notes.json',JSON.stringify(data,null,2) + '\n')
    dirty = false
  }

  function highlight() {
    $('#timestamp').textContent = time(movie.currentTime)
    const index = times.findLastIndex(t => t != null && t <= movie.currentTime)
    $('#run-steps [aria-current]')?.removeAttribute('aria-current')
    if (index >= 0) $('#run-steps [data-index="' + index + '"]')?.setAttribute('aria-current','step')
  }
  movie.ontimeupdate = highlight
  movie.onerror = () => {
    if (modal.open && movie.hasAttribute('src')) message('This browser could not play the selected movie.')
  }

  function renderSteps(verified) {
    const items = $('#run-steps')
    items.replaceChildren()
    $('#fine-seek').hidden=true
    times = []
    $('#summary').textContent = ''
    if (!report) {
      $('#jump-hint').textContent = 'Open the matching .run.json file to see which steps ran.'
      return
    }
    if (report.kind==='imported') {
      $('#summary').textContent = 'Imported MP4 · '+report.width+' × '+report.height+' · '+(report.audio?'Audio on':'No audio')
      $('#jump-hint').textContent = 'Check the full editing copy for private details and audio. Workspace did not run a script for this video.'
      return
    }
    if (report.kind==='assembly') {
      const added=tracks.filter(key=>report.mix?.[key]?.volume && report.mix[key].start<report.frames)
      $('#summary').textContent = report.clips.length+(report.clips.length===1?' chapter':' chapters')+' · '+
        (report.audio?(added.length?added.map(key=>trackLabel[key]).join(' + '):'Audio on'):'No audio')+
        (report.captions?' · Captions':'')
      $('#jump-hint').textContent = 'Select a chapter to check the cut. Review the full video before sharing.'
      let offset=0
      for (const [i,clip] of report.clips.entries()) {
        const start=offset
        times.push(start/30)
        const button=document.createElement('button')
        button.dataset.index=i
        button.disabled=!verified
        const details=clip.card?'Card':[clip.speed && clip.speed+'×',clip.freezes && 'Freeze',clip.mute && 'Muted'].filter(Boolean).join(' · ')
        for (const value of [clip.title,details,time(start/30)]) {
          const label=document.createElement('span')
          label.textContent=value
          button.append(label)
        }
        button.onclick=()=>{movie.pause(); movie.currentTime=(start+.5)/30}
        items.append(button)
        offset+=lengthOf(clip)
      }
      highlight()
      return
    }
    if (report.kind === 'masked') {
      $('#summary').textContent = 'Masked copy · No audio'
      $('#jump-hint').textContent = 'Check each range at both ends. Use the original recording to adjust a mask.'
      for (const [i,range] of report.plan.ranges.entries()) {
        const row = document.createElement('div')
        row.className = 'mask-jumps'
        row.append('Mask '+(i+1))
        for (const key of ['first','last']) {
          const jump = document.createElement('button')
          jump.textContent = (key==='first'?'Start ':'End ')+range[key]
          jump.disabled = !verified
          jump.onclick = ()=>{movie.pause(); movie.currentTime = (range[key]+.5)/report.fps}
          row.append(jump)
        }
        items.append(row)
      }
      return
    }
    if (report.kind === 'supervised') {
      $('#summary').textContent = 'Supervised'
      $('#jump-hint').textContent = 'Session times include pauses. Check the video yourself for required screens and private details.'
      for (const event of report.events) {
        const row = document.createElement('p')
        row.className = 'capture-event'
        const stamp = document.createElement('span')
        stamp.textContent = time(event.at)
        const label = document.createElement('span')
        label.textContent = {
          record:'Recording started',waiting:'Waiting for Chrome focus',
          window:'Window changed · '+event.width+' × '+event.height,
          pause:'Paused · '+time(event.recorded)+' captured. '+event.reason,
          note:typeof event.text === 'string' ? event.text : 'Controller note'
        }[event.event]
        row.append(stamp,label)
        items.append(row)
      }
      return
    }
    const done = report.steps.filter(s => s.status === 'done').length
    $('#summary').textContent = done + ' of ' + report.steps.length + (report.steps.length === 1 ? ' instruction completed' : ' instructions completed')
    $('#jump-hint').textContent = verified
      ? 'Select an instruction to jump to it. Times are estimates based on action durations.'
      : 'To jump to an instruction, open the MP4 that matches the report.'
    if (verified) times = offsets(report,movie.duration)
    $('#fine-seek').hidden=!verified
    $('#fine-seek').onclick=event=>{
      const delta=Number(event.target.dataset.nudge)
      if(!verified||!delta)return
      movie.pause()
      movie.currentTime=Math.min(movie.duration,Math.max(0,movie.currentTime+delta))
    }
    let previous
    for (const [i,s] of report.steps.entries()) {
      if (s.scene !== previous || s.step === 1) {
        const title = document.createElement('h5')
        title.textContent = s.scene
        items.append(title)
        previous = s.scene
      }
      const row = document.createElement('button')
      row.dataset.index = i
      row.dataset.status = s.status
      const status = document.createElement('span')
      status.textContent = s.status
      const label = document.createElement('span')
      label.textContent = s.step + '. ' + s.action
      const stamp = document.createElement('span')
      stamp.textContent = times[i] == null ? '' : time(times[i])
      row.append(label,status,stamp)
      row.disabled = times[i] == null
      row.onclick = () => { movie.pause(); movie.currentTime = times[i] }
      items.append(row)
    }
    highlight()
  }

  async function load(nextReport, nextFile, localVersion, take) {
    const sample = nextReport === example
    const manual = nextReport?.kind === 'supervised'
    const masked = nextReport?.kind === 'masked'
    const assembled = nextReport?.kind === 'assembly'
    const imported = nextReport?.kind === 'imported'
    if (!canLeave()) return
    release()
    const id = session
    report = nextReport
    file = nextFile
    const hasMovie = !!file || sample
    $('#notes').hidden = movie.hidden = !hasMovie
    $('#no-movie').hidden = hasMovie
    $('#no-movie span').textContent = manual && report.status !== 'complete' ? 'No supervised video was saved.' : report?.status === 'failed'
      ? 'Run failed. Check the first failed step.' : 'Choose the MP4 to review playback.'
    $('#take').textContent = masked || assembled || imported ? (imported?'Imported MP4':assembled?'Assembly':'Masked copy')+(localVersion?' · '+localVersion.draft.name:'') :
      manual ? 'Supervised · '+new URL(report.origin).host :
      typeof report?.scenario?.name === 'string' ? report.scenario.name : file?.name || 'Recording'
    $('#outcome').textContent = sample ? 'Sample run' : report?.status || 'Video only'
    $('#outcome').dataset.state = report?.status || ''
    $('#issue').hidden = $('#fix').hidden = true
    $('#save-run').disabled = true
    $('#save-run').textContent = 'Save to history'
    $('#script-check').textContent = sample ? 'Forma example' : report ? 'Checking…' : 'No report selected'
    $('#video-check').textContent = hasMovie ? 'Checking…' : 'No video selected'
    listNotes()
    renderSteps(false)
    let verified = false
    movie.onloadedmetadata = () => { if (session === id) renderSteps(verified) }
    if (sample) movie.poster = '/frame-1.png'
    if (hasMovie) movie.src = sample ? '/showcase.mp4' : (url = URL.createObjectURL(file))
    const failure = manual || masked ? -1 : report?.steps?.findIndex(s => s.status === 'failed') ?? -1
    if (failure >= 0 || report?.error) {
      $('#issue').hidden = false
      $('#issue strong').textContent = failure >= 0
        ? report.steps[failure].scene + ' · Step ' + report.steps[failure].step : 'Recording error'
      $('#issue p').textContent = typeof report.error === 'string' ? report.error.slice(0,800) : 'Step failed.'
    }
    try {
      if (manual || masked || assembled || imported) {
        $('#script-check').textContent = assembled?'Assembly':masked?'Edited copy':'No script executed'
        if (localVersion && versions().includes(localVersion)) match = {version:localVersion}
      } else if (report && !sample) {
        const found = await findVersion(report,localVersion ? [localVersion] : versions())
        if (id !== session) return
        match = found
        $('#script-check').textContent = match ? 'Version ' + (versions().indexOf(match.version)+1) +
          (current(match.version.draft) ? ' · current' : ' · saved') : 'No saved match'
        if (match && failure >= 0) {
          $('#fix').hidden = false
          $('#fix').textContent = current(match.version.draft) ? 'Edit failed step' : 'Edit a copy of this version'
          $('#fix').onclick = () => {
            if (!canLeave()) return
            const {version,refs} = match
            modal.close()
            edit(version.draft,refs[failure])
          }
        }
      }
      const check = await checkMovie(report, sample ? await (await fetch('/showcase.mp4')).blob() : file)
      if (id !== session) return
      verified = check === 'Hash matches'
      $('#video-check').textContent = check
      if (file && !verified && report) {
        message('This movie could not be matched to the report. Choose the original MP4 or open the report by itself.')
      }
      renderSteps(verified)
      if (verified && take && report.status === 'complete' && match?.version === localVersion) {
        if (!masked && !assembled) {
          $('#edit-masks').hidden = false
          $('#edit-masks').onclick = ()=>editMasks({take,version:localVersion,report,movie})
        }
        const run=assembled && localVersion.runs.find(r=>r.take===take && r.assembled && r.at===Date.parse(report.finishedAt))
        const editAt=run?.clips?.length ? (note,notes)=>{
          if (!canLeave() || !versions().includes(localVersion)) return
          try {
            if (editAssembly(run.clips,run.mix,run.captions,{take,sha256:report.output.sha256,note,notes})) modal.close()
          } catch (error) { message(error.message) }
        } : undefined
        feedback.open(take,report.output.sha256,editAt)
        approve(localVersion,take,report)
      }
      if (match && (!file || verified)) {
        $('#save-run').disabled = false
        $('#save-run').onclick = () => {
          try {
            remember(match.version,report,verified)
            if (!save()) throw Error('Browser storage changed or is full. Export your project before reloading.')
            $('#save-run').textContent = 'Saved to history'
            $('#save-run').disabled = true
          } catch (error) { message(error.message) }
        }
      }
    } catch (error) {
      if (session !== id) return
      if ($('#script-check').textContent === 'Checking…') $('#script-check').textContent = 'Unchecked'
      $('#video-check').textContent = 'Unchecked'
      message(error.message)
    }
  }

  async function accept(files) {
    const id = session
    const json = files.find(f => /\.json$/i.test(f.name))
    const mp4 = files.find(f => /\.mp4$/i.test(f.name))
    try {
      if (!files.length || files.length !== Number(!!json) + Number(!!mp4))
        throw Error('Choose at most one .run.json file and one MP4.')
      if (json?.size > 2_000_000) throw Error('Choose a report under 2 MB.')
      const next = json ? checkReport(JSON.parse(await json.text())) : null
      if (session !== id || !modal.open) return
      const fresh = report === example
      // A single file can complete a pair. Replace both if a new report is
      // selected after a paired review so stale movie data cannot carry over.
      await load(next || (fresh ? null : report),mp4 || (report ? null : file))
    } catch (error) {
      if (id === session) message(error instanceof SyntaxError ? 'The report is not valid JSON.' : error.message)
    }
  }
  $('#pick').onclick = () => $('#media').click()
  $('#media').onchange = event => {
    const files = [...event.target.files]
    event.target.value = ''
    if (files.length) accept(files)
  }
  modal.ondragover = e => { e.preventDefault(); $('#drop').classList.add('over') }
  modal.ondragleave = () => $('#drop').classList.remove('over')
  modal.ondrop = e => {
    e.preventDefault()
    $('#drop').classList.remove('over')
    accept([...e.dataTransfer.files])
  }
  $('#reset-review').onclick = () => load(example,null)
  modal.querySelector('.close').onclick = () => { if (canLeave()) modal.close() }
  modal.oncancel = event => { if (!canLeave()) event.preventDefault() }
  modal.onclose = () => {
    $('#masks').close()
    release()
    if (location.hash === '#review') history.replaceState(null,'',location.pathname)
  }
  return (next = example, video = null, localVersion, take) => {
    if (modal.open) return
    document.querySelector('#screen video').pause()
    modal.showModal()
    load(next,video,localVersion,take)
  }
}
