import { checkedAnnotations } from './annotation-plan.mjs'
import { checkedCamera,shotAt } from './camera-plan.mjs'

export const maxClips = 24
export const speeds=[.5,1,2,3,4]
export const maxFreezes=12
export const sourceLength=c=>c.last-c.first+1

// Source-bound edits are relative to the selected range. A replacement has
// no frame identity in the old review, even if the new movie looks similar.
export function replaceFootage(clip,source,{first,last,mute,effects,holds}) {
  if (clip.card || source.take===clip.take || ![first,last,source.frames].every(Number.isSafeInteger) ||
      first<0 || first>last || last>=source.frames) throw Error('Choose a valid range within the replacement recording.')
  const {take,sha256,finishedAt,frames}=source
  const next={...clip,take,sha256,finishedAt,first,last,mute}
  for (const key of ['reviewIndex','annotations','camera','freezes']) delete next[key]
  const scale=clip.last===clip.first?1:(last-first)/(clip.last-clip.first)
  const move=n=>first+Math.round((n-clip.first)*scale)
  if (effects && clip.annotations) {
    next.annotations=clip.annotations.map(m=>({...m,first:move(m.first),last:move(m.last)}))
  }
  if (effects && clip.camera?.length) {
    const keys=clip.camera.map(k=>({...k,frame:move(k.frame)}))
    // Split clips may have keys outside the trim. Sample the pose at the
    // recording edge if a translated key falls outside the new file.
    const visible=keys.filter(k=>k.frame>=0 && k.frame<frames)
    if (keys[0].frame<0 && visible[0]?.frame!==0)
      visible.unshift({...shotAt(keys,0),frame:0})
    if (keys.at(-1).frame>=frames && visible.at(-1)?.frame!==frames-1)
      visible.push({...shotAt(keys,frames-1),frame:frames-1})
    if (visible.some((k,i)=>i && k.frame===visible[i-1].frame))
      throw Error('Camera keyframes would overlap. Choose a longer range or turn off camera and annotations.')
    next.camera=visible
  }
  if (holds && clip.freezes) {
    next.freezes=clip.freezes.map(h=>({...h,frame:move(h.frame)}))
    if (next.freezes.some((h,i)=>i && h.frame===next.freezes[i-1].frame))
      throw Error('Freezes would overlap. Choose a longer range or turn off freezes.')
  }
  return next
}
export const movingFrames=c=>Math.ceil(sourceLength(c)/(c.speed || 1))
export const lengthOf=c=>c.card?c.frames:movingFrames(c)+(c.freezes || []).reduce((sum,h)=>sum+h.frames,0)

// Map sequence boundaries in a replacement, keeping the two ends of each
// retained freeze together. Positions after the cut only move by its delta.
export function replacementClock(start,prior,next) {
  const end=start+lengthOf(prior),newEnd=start+lengthOf(next),delta=newEnd-end
  const points=[[start,start]]
  if (delta && next.freezes?.length && prior.freezes?.length===next.freezes.length) {
    for (const [i,h] of prior.freezes.entries()) {
      const k=next.freezes[i]
      const a=start+offsetAt(prior,h.frame+1),b=start+offsetAt(next,k.frame+1)
      points.push([a-h.frames,b-k.frames],[a,b])
    }
  }
  points.push([end,newEnd])
  function map(frame) {
    if (frame<=start || !delta) return frame
    if (frame>=end) return frame+delta
    const i=points.findIndex(([a])=>frame<=a)
    const [a,b]=points[i-1],[x,y]=points[i]
    return b+Math.round((frame-a)*(y-b)/(x-a))
  }
  return {start,end,newEnd,delta,map}
}

// Source frames stay on the recording clock. Offsets count frames on the
// edited timeline. A hold adds time after the chosen frame, even at 4×.
export function offsetAt(c,frame) {
  let n=Math.ceil((frame-c.first)/(c.speed || 1))
  for (const h of c.freezes || []) if (h.frame<frame) n+=h.frames
  return n
}
export function sourceAt(c,offset) {
  const speed=c.speed || 1
  for (const h of c.freezes || []) {
    const start=Math.ceil((h.frame+1-c.first)/speed)
    if (offset<start) break
    if (offset<start+h.frames) return h.frame
    offset-=h.frames
  }
  return Math.min(c.last,Math.max(c.first,c.first+Math.floor(offset*speed)))
}
export function trimFreezes(c) {
  if (!c.freezes) return
  c.freezes=c.freezes.filter(h=>h.frame>=c.first && h.frame<=c.last)
  if (!c.freezes.length) delete c.freezes
}
export function dragFrames(c,frame,delta) {
  if (!delta) return frame
  if (!c.speed && !c.freezes) return frame+delta
  return sourceAt(c,offsetAt(c,frame)+delta)
}
function checkedTiming({speed,freezes,card,first,last}) {
  if (card!==undefined && (speed!==undefined || freezes!==undefined)) throw Error('Only recordings have playback settings.')
  if (speed!==undefined && !speeds.includes(speed)) throw Error('Choose a supported playback speed.')
  const timing=speed && speed!==1?{speed}:{}
  if (freezes===undefined) return timing
  if (!Array.isArray(freezes) || freezes.length>maxFreezes) throw Error('Use up to 12 freezes per recording.')
  if (freezes.length) timing.freezes=freezes.map((h,i)=>{
    const {frame,frames}=h || {}
    if (!Number.isSafeInteger(frame) || frame<first || frame>last || (i && freezes[i-1].frame>=frame) ||
        !Number.isSafeInteger(frames) || frames<1 || frames>900) throw Error('Check freeze frame and duration.')
    return {frame,frames}
  })
  return timing
}
export const cards = ['opening','divider','closing']
export const transitions = ['cut','fade','wipe']
export const brandOf = clips=>clips.find(c=>c.brand)?.brand
export const joinFrames = (a,b)=>a && b ? Math.min(9,Math.floor((lengthOf(a)-1)/2),Math.floor((lengthOf(b)-1)/2)) : 0
export const totalFrames = clips=>clips.reduce((n,c)=>n+lengthOf(c),0)

// Preserve the offset within a frozen or slow-motion frame. At higher
// speeds some source frames have no representation in the other cut.
function matchingOffset(prior,offset,frame,clip) {
  if (frame<clip.first || frame>clip.last) return
  const first=offsetAt(clip,frame),end=offsetAt(clip,frame+1)
  if (first<end) return Math.min(end-1,first+offset-offsetAt(prior,frame))
}

// Independently saved cuts don't always have shared review indices.
// Never guess which copy to show if a recording is used more than once.
export function matchCutFrame(from,to,position) {
  let offset=position
  const prior=from.find(c=>{
    if (offset<lengthOf(c)) return true
    offset-=lengthOf(c)
    return false
  })
  if (!prior) return
  const frame=prior.card?offset:sourceAt(prior,offset)
  let at=0,match
  for (const c of to) {
    let target
    if (prior.card) {
      if (prior.card===c.card && prior.title===c.title && frame<c.frames) target=frame
    } else if (c.take===prior.take && c.sha256===prior.sha256) {
      target=matchingOffset(prior,offset,frame,c)
    }
    if (target!==undefined) {
      if (match!==undefined) return
      match=at+target
    }
    at+=lengthOf(c)
  }
  return match
}
// Notes stay on the reviewed movie clock. A local chapter index follows a
// clip through moves and splits, distinguishing repeated uses of one take.
export function reviewPosition(original,clips,seconds) {
  // Reviewers send milliseconds. Allow for rounding a frame boundary down.
  let offset=Math.min(totalFrames(original)-1,Math.max(0,Math.floor(seconds*30+.015)))
  const index=original.findIndex(c=>{
    if (offset<lengthOf(c)) return true
    offset-=lengthOf(c)
    return false
  })
  const prior=original[index]
  if (!prior) return
  const frame=prior.card?offset:sourceAt(prior,offset)
  let start=0
  for (const clip of clips) {
    if (clip.reviewIndex===index && clip.card===prior.card && clip.take===prior.take) {
      if (clip.card && frame<clip.frames) return start+frame
      if (!clip.card) {
        const target=matchingOffset(prior,offset,frame,clip)
        if (target!==undefined) return start+target
      }
    }
    start+=lengthOf(clip)
  }
}
export const typeOfTake = run=>run.assembled?'Assembly':run.masked?'Masked copy':run.imported?'Imported MP4':run.manual?'Supervised':'Original'

// Only take IDs issued by Studio are accepted as inputs. Leave them out of exported evidence.
export function cuts(input,withIds=true,{allowCardsOnly=false}={}) {
  if (!Array.isArray(input) || !input.length || input.length>maxClips) throw Error('Choose 1 to 24 clips.')
  const hex = value=>typeof value==='string' && /^[a-f0-9]{64}$/.test(value)
  const transition = input[0]?.transition ?? 'cut'
  if (!transitions.includes(transition)) throw Error('Choose Cut, Fade or Wipe.')
  const clean = value=>typeof value==='string' && value.length<=80 && !/[\x00-\x1f\x7f]/.test(value)
  const plan = input.map(clip=>{
    const {take,sha256,finishedAt,first,last,title,mute,card,subtitle,frames,brand} = clip || {}
    if (!clean(title) || !title.trim()) throw Error('Give each chapter a name of up to 80 characters.')
    if ((clip.transition ?? 'cut')!==transition || ((card || transition!=='cut') && !hex(brand)))
      throw Error('Choose one brand and transition for the assembly.')
    const effects = {...checkedAnnotations(clip),...checkedCamera(clip),...checkedTiming(clip),...(transition==='cut'?{}:{transition,brand})}
    if (card!==undefined) {
      if (!cards.includes(card) || !clean(subtitle) || !Number.isInteger(frames) || frames<30 || frames>300)
        throw Error('Choose a 1 to 10 second card and limit each line to 80 characters.')
      return {card,title:title.trim(),subtitle:subtitle.trim(),frames,brand,...effects}
    }
    if ((withIds && !hex(take)) || !hex(sha256) || typeof finishedAt!=='string' || !Number.isFinite(Date.parse(finishedAt)))
      throw Error('Choose a verified source recording.')
    if (typeof mute!=='boolean' || ![first,last].every(Number.isSafeInteger) || first<0 || last<first || last>2147483647)
      throw Error('Check the first and last frame of each clip.')
    return {...(withIds?{take}:{}),sha256,finishedAt,first,last,title:title.trim(),mute,...effects}
  })
  if (!allowCardsOnly && !plan.some(c=>!c.card)) throw Error('Add at least one recording to your video.')
  if (plan.some(c=>c.brand && c.brand!==brandOf(plan))) throw Error('Choose a single brand for all cards.')
  return plan
}
