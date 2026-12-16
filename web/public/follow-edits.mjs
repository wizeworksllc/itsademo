import { lengthOf,offsetAt,replacementClock,totalFrames } from './cut-plan.mjs'
import { maxCues,retimeCaptions } from './caption-plan.mjs'
import { tracks,trackLabel } from './mix-plan.mjs'

// Scale only the held picture and its extra frames when a freeze changes.
// Lines ending on that picture grow with it. Earlier frames stay put.
function resizeClock(at,prior,next) {
  if (prior.card || prior.speed!==next.speed) return replacementClock(at,prior,next)
  const holds=new Map()
  for (const h of prior.freezes || []) holds.set(h.frame,h.frames)
  for (const h of next.freezes || []) if (!holds.has(h.frame)) holds.set(h.frame,0)
  for (const [frame,old] of holds) {
    const frames=next.freezes?.find(h=>h.frame===frame)?.frames || 0
    if (frames!==old) return replacementClock(at+offsetAt(prior,frame+1)-old-1,
      {card:true,frames:old+1},{card:true,frames:frames+1})
  }
  return replacementClock(at,prior,next)
}

// Retained half-open intervals on the old clock, in destination order.
// Use chapter positions because two clips can share a take and source range.
function intervals(before,after,edit) {
  const parts=[]
  function keep(lo,hi,start,end=start+hi-lo) {
    if (lo<hi && start<end) parts.push({lo,hi,start,end})
  }
  let cut
  if (edit.type==='move' || edit.type==='arrange') {
    let cursor=0
    const spans=before.map(c=>{
      const lo=cursor
      cursor+=lengthOf(c)
      return {lo,hi:cursor}
    })
    const order=edit.order || spans.map((_,i)=>i)
    if (edit.type==='move') order.splice(edit.to,0,order.splice(edit.from,1)[0])
    let dest=0
    for (const index of order) {
      const {lo,hi}=spans[index]
      keep(lo,hi,dest)
      dest+=hi-lo
    }
    keep(cursor,Infinity,dest)
    // A removal can leave several gaps. Pin a removed start to the next
    // retained chapter, or to the end of the edit for a trailing gap.
    cut=n=>parts.find(part=>part.lo>n).start
  } else {
    const i=edit.index,a=before[i],b=after[i]
    const at=totalFrames(before.slice(0,i))
    const end=at+(edit.type==='insert'?0:lengthOf(a))
    const added=edit.type==='remove'?0:(edit.added??1)
    const newEnd=at+totalFrames(after.slice(i,i+added))
    keep(0,at,0)
    cut=at
    if (edit.type==='trim') {
      const first=Math.max(a.first,b.first),last=Math.min(a.last,b.last)+1
      if (first<last) {
        const lo=at+offsetAt(a,first),hi=at+offsetAt(a,last)
        const start=at+offsetAt(b,first),stop=at+offsetAt(b,last)
        keep(lo,hi,start,stop)
        cut=frame=>frame<lo?start:stop
      }
    }
    keep(end,Infinity,newEnd)
  }
  // Fractional playback rates can round a retained trim by one frame.
  function map(part,n) {
    return n===part.hi?part.end:Math.min(part.end,part.start+(n-part.lo))
  }
  function captions(track,selection) {
    const cues=[],kept=new Set()
    let previous,selected
    for (const part of parts) for (const line of track.cues) {
      const lo=Math.max(part.lo,line.start),hi=Math.min(part.hi,line.end)
      if (lo>=hi) continue
      const start=map(part,lo),end=map(part,hi)
      if (start>=end) throw Error('Too few frames for these captions.')
      if (end>10800000) throw Error('Caption timing would exceed the editor limit.')
      if (previous===line && cues.at(-1).end===start) cues.at(-1).end=end
      else cues.push({...line,start,end})
      if (line===track.cues[selection]) selected??=cues.length-1
      previous=line
      kept.add(line)
    }
    if (cues.length>maxCues) throw Error('Splitting lines would exceed the caption limit.')
    return {track:{...track,cues},removed:track.cues.length-kept.size,selected}
  }
  function audio(n) {
    const part=parts.find(p=>n>=p.lo && n<p.hi)
    if (part) return {start:Math.min(part.end-1,map(part,n))}
    return {start:typeof cut==='function'?cut(n):cut,cut:true}
  }
  return {captions,audio}
}

// Pair up chapters when both selections have the same size. Otherwise the
// whole replacement is one interval, with no implied internal boundaries.
function rangeClock(at,before,after) {
  if (before.length!==after.length)
    return replacementClock(at,{card:true,frames:totalFrames(before)},{card:true,frames:totalFrames(after)})
  if (before.length===1) return replacementClock(at,before[0],after[0])
  let end=at,newEnd=at
  const pairs=before.map((clip,i)=>{
    const clock=replacementClock(end,clip,after[i])
    const shift=newEnd-end
    end=clock.end
    newEnd=clock.newEnd+shift
    return {clock,shift}
  })
  return {start:at,end,newEnd,map(n) {
    if (n<=at) return n
    if (n>=end) return n+newEnd-end
    const {clock,shift}=pairs.find(p=>n<p.clock.end)
    return shift+Math.min(clock.newEnd-1,clock.map(n))
  }}
}

export function followEdit({before,after,edit,subtitles,mix,follow,selection}) {
  const notices=[]
  if (!before?.length || !after.length || !follow) return {subtitles,mix,selection,notice:''}
  let mapping
  if (edit.type==='resize' || edit.type==='replace') {
    const i=edit.index,at=totalFrames(before.slice(0,i))
    const clock=edit.type==='replace'
      ?rangeClock(at,before.slice(i,i+(edit.removed??1)),after.slice(i,i+(edit.added??1)))
      :resizeClock(at,before[i],after[i])
    mapping={
      captions:track=>({track:retimeCaptions(track,clock)}),
      audio:n=>({start:n<clock.end?Math.min(clock.newEnd-1,clock.map(n)):clock.map(n)})
    }
  } else mapping=intervals(before,after,edit)
  if (follow.captions && subtitles?.cues.length) {
    try {
      const {track,removed,selected}=mapping.captions(subtitles,selection)
      selection=selected??selection
      subtitles=track.cues.length?track:undefined
      if (removed) notices.push(removed+(removed===1?' caption removed.':' captions removed.')+' Use Undo to restore footage and captions.')
    } catch (e) {
      notices.push('Caption times stayed fixed. '+e.message)
    }
  }
  for (const key of tracks) if (follow[key] && mix?.[key]) {
    const {start,cut}=mapping.audio(mix[key].start)
    if (start>2592000) notices.push(trackLabel[key]+' stayed fixed to keep its start within the time limit.')
    else {
      if (cut) notices.push(trackLabel[key]+' now starts at the cut.')
      mix={...mix,[key]:{...mix[key],start}}
    }
  }
  return {subtitles,mix,selection,notice:notices.join(' ')}
}
