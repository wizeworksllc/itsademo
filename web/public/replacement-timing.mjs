import { totalFrames,replacementClock } from './cut-plan.mjs'
import { retimeCaptions,timestamp } from './caption-plan.mjs'
import { mixPlan,tracks,samplesPerFrame } from './mix-plan.mjs'
import { prepareCutPreview,attachPreview } from './cut-preview.mjs'

const $=id=>document.getElementById('swap-'+id)
const stamp=n=>timestamp(n).slice(n<108000?3:0,-1)
const times=cue=>stamp(cue.start)+'–'+stamp(cue.end)

// Recompute from the untouched draft on every edit. Scrubbing, trying
// different ranges and reopening the preview must never compound shifts.
export function setupReplacementTiming({kit,stop,update}) {
  const keys=['captions',...tracks]
  const screen=$('screen'),movie=$('movie'),changes=$('changes')
  let plan,index,start,proposal,job,release
  for (const key of keys) $(key).onchange=update

  function reset() {
    $('preview').disabled=true
    $('timing').hidden=true
    changes.open=false
    changes.querySelector('ol').replaceChildren()
    for (const key of keys) $(key).checked=!!plan?.follow?.[key]
    proposal=null
  }
  function choice(key,label,disabled=false) {
    const input=$(key)
    input.parentElement.hidden=false
    input.disabled=disabled
    $(key+'-change').textContent=label
    return !disabled && input.checked
  }
  function captionChanges(before,after) {
    const rows=[]
    for (const [i,cue] of after.cues.entries()) {
      const original=before.cues[i]
      if (cue.start===original.start && cue.end===original.end) continue
      const row=document.createElement('li'),time=document.createElement('time')
      time.textContent=times(original)+' → '+times(cue)
      row.append(time,cue.text)
      rows.push(row)
    }
    changes.hidden=!rows.length
    changes.querySelector('ol').replaceChildren(...rows)
    return rows.length
  }
  function prepare(next) {
    const {clips,mix,subtitles}=plan
    const clock=replacementClock(start,clips[index],next)
    proposal={clip:next,mix,subtitles}
    for (const key of keys) $(key).parentElement.hidden=true
    changes.hidden=true
    $('timing').hidden=true
    if (!clock.delta) return
    let problem,hasAudio=false
    if (subtitles?.cues.length) {
      try {
        const adjusted=retimeCaptions(subtitles,clock)
        const count=captionChanges(subtitles,adjusted)
        if (count && choice('captions',count+(count===1?' line changes':' lines change')))
          proposal.subtitles=adjusted
      } catch (error) {
        // Leave a checked option available to uncheck if the range shrinks.
        if (choice('captions',error.message,!$('captions').checked)) problem=error
      }
    }
    for (const key of tracks) {
      const track=mix?.[key]
      if (!track || (!track.loop && track.start+track.samples/samplesPerFrame<=start)) continue
      hasAudio=true
      const from=track.start
      const to=from<clock.end?Math.min(clock.newEnd-1,clock.map(from)):clock.map(from)
      if (from===to) {
        choice(key,'Stays at '+stamp(from),true)
        continue
      }
      if (choice(key,stamp(from)+' → '+stamp(to))) {
        proposal.mix={...proposal.mix,[key]:{...track,start:to}}
      }
    }
    $('audio-note').hidden=!hasAudio
    $('timing').hidden=keys.every(key=>$(key).parentElement.hidden)
    if (problem) throw problem
    mixPlan(proposal.mix)
  }

  function dismiss() {
    job?.abort()
    job=null
    release?.()
    release=null
    screen.close()
  }
  async function replay() {
    const active=job
    movie.currentTime=Math.max(0,start-30)/30
    try { await movie.play() }
    catch { if (job===active) $('screen-status').textContent='Press play to check the proposed edit.' }
  }
  $('back').onclick=dismiss
  screen.oncancel=e=>{e.preventDefault();dismiss()}
  $('restart').onclick=replay
  $('quick').onclick=()=>{
    dismiss()
    $('play').focus()
    $('play').click()
  }
  $('preview').onclick=async()=>{
    if (!proposal || job) return
    stop()
    const active=job=new AbortController()
    const status=$('screen-status')
    movie.hidden=$('restart').hidden=true
    $('quick').hidden=false
    status.textContent='Preparing the full cut with effects and sound… You can skip the wait to check just the replacement without effects.'
    $('back').textContent='Cancel preview'
    screen.showModal()
    try {
      const clips=plan.clips.map((c,i)=>i===index?proposal.clip:c)
      const preview=await prepareCutPreview({...proposal,clips},active.signal,kit)
      if (job!==active) return
      $('quick').hidden=true
      release=attachPreview(movie,preview)
      status.textContent='Chapter '+(index+1)+' starts at '+stamp(start)+'. '+
        (preview.text?'Separate captions are visible here. The MP4 stays clean.':'Your draft is unchanged.')
      movie.hidden=$('restart').hidden=false
      await replay()
    } catch (e) {
      if (job===active) status.textContent=e.message
    } finally {
      if (job===active) $('back').textContent='Back to replacement'
    }
  }
  return {
    open(draft,chapter) {
      plan=draft
      index=chapter
      start=totalFrames(plan.clips.slice(0,index))
    },
    reset,update:prepare,selection:()=>proposal,
    close() {
      if (screen.open) dismiss()
      plan=null
    }
  }
}
