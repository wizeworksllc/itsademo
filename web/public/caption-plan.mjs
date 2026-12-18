import { lengthOf,offsetAt } from './cut-plan.mjs'

// Captions share the final 30 fps clock with the mix. The end is exclusive,
// so adjacent cues can switch on exactly the same tick.
export const maxCues=500
export const defaultCaptions=()=>({burn:true,position:'bottom',theme:'dark',size:100,cues:[]})
export const themes={dark:['#ffffff','#101217ef'],light:['#15171b','#fffffff5'],yellow:['#ffdf54','#101217ef']}
export const validText=text=>typeof text==='string' && text.length<=240 && !!text.trim() &&
  !/[\x00-\x09\x0b-\x1f\x7f]|\n\s*\n/.test(text) && text.trim().split('\n').length<=3
export function captionPlan(input) {
  if (input===undefined) return
  const {burn,position,theme,size,cues}=input || {}
  if (typeof burn!=='boolean' || !['top','bottom'].includes(position) || !Object.hasOwn(themes,theme) ||
      typeof theme!=='string' || !Number.isInteger(size) || size<70 || size>150 ||
      !Array.isArray(cues) || cues.length>maxCues) throw Error('Check the caption style and use up to 500 captions.')
  if (!cues.length) return
  return {burn,position,theme,size,cues:cues.map((cue,i)=>{
    const {start,end,text}=cue || {}
    if (![start,end].every(Number.isSafeInteger) || start<0 || end<=start || end>10800000 || (i && start<cues[i-1].end))
      throw Error('Check the timing of caption '+(i+1)+'. Captions must be in order and cannot overlap.')
    if (!validText(text)) throw Error('Caption '+(i+1)+' needs 1 to 3 lines and up to 240 characters.')
    return {start,end,text:text.trim()}
  })}
}
// Keep exclusive ends and give every line wholly inside the chapter at
// least one frame. Never drop a line or push one into the next chapter.
export function retimeCaptions(track,{start,end,newEnd,map}) {
  let remaining=track.cues.filter(c=>c.start>=start && c.end<=end).length
  if (remaining>newEnd-start) throw Error('Too few frames for these captions. Choose a longer range or keep their times fixed.')
  let previous=0
  const cues=track.cues.map(c=>{
    let first=map(c.start),last=map(c.end)
    if (c.start>=start && c.start<end)
      first=Math.max(previous,Math.min(first,newEnd-remaining))
    if (c.start>=start && c.end<=end) remaining--
    if (c.end>start && c.end<=end)
      last=Math.max(first+1,Math.min(last,newEnd-remaining))
    if (last>10800000) throw Error('Caption timing would exceed the editor limit.')
    previous=last
    return {...c,start:first,end:last}
  })
  return {...track,cues}
}

export function captionRange(track,first,frames) {
  if (!track?.burn) return
  return captionWindow(track,first,frames)
}
export function captionWindow(track,first,frames) {
  if (!track) return
  const cues=track.cues.filter(c=>c.start<first+frames && c.end>first).map(c=>({
    start:Math.max(0,c.start-first),end:Math.min(frames,c.end-first),text:c.text.trim()
  }))
  if (cues.length) return {...track,cues}
}

// Older Studio takes measured each step, including the navigation before
// capture. Scene labels may repeat, so use the step counter to find boundaries.
function estimateScenes(steps,frames,kit) {
  const intro=kit?.intro?72:0,end=frames-(kit?.ending?60:0)
  const transition=['wipe','fade'].includes(kit?.transition)?600:0
  const starts=[intro]
  let ms=0
  if (steps[0]?.action!=='navigate') throw Error('Missing initial navigation.')
  for (const step of steps.slice(1)) {
    if (step.step===1) {
      starts.push(Math.min(end,intro+Math.round((ms+transition/2)*30/1000)))
      ms+=transition
    }
    if (!Number.isFinite(step.ms) || step.ms<0) throw Error('Missing step time.')
    ms+=step.ms
  }
  return {starts,end}
}

export function sceneLines(report,draft,kit) {
  if (report.kind!=='run' || report.status!=='complete' || draft.captions || report.settings?.captions==='burn') return []
  const frames=Math.round(report.output.seconds*30)
  const {starts,end}=report.sceneTiming ?? estimateScenes(report.steps,frames,kit)
  if (!Number.isSafeInteger(frames) || !Number.isSafeInteger(end) || end<1 || end>frames ||
      !Array.isArray(starts) || starts.length!==draft.scenes.length ||
      starts.some((n,i)=>!Number.isSafeInteger(n) || n<0 || n>end || (i && n<starts[i-1])))
    throw Error('Scene times do not match the take.')
  return draft.scenes.flatMap(({line},i)=>{
    const text=line.trim().replace(/\s+/g,' ')
    const start=starts[i],stop=starts[i+1]??end
    return validText(text) && stop>start?[{start,end:stop,text}]:[]
  })
}

// Project through the same source-to-sequence mapping used by the timeline.
// Join contiguous pieces of a split scene, but keep intentional repeats.
export function projectLines(clips,linesByTake) {
  const cues=[]
  let at=0,previous,previousLine
  for (const clip of clips) {
    for (const line of linesByTake.get(clip.take) || []) {
      const lo=Math.max(clip.first,line.start),hi=Math.min(clip.last+1,line.end)
      if (lo>=hi) continue
      const start=at+offsetAt(clip,lo),end=at+offsetAt(clip,hi)
      if (start>=end) continue
      if (previousLine===line && previous.take===clip.take && previous.last+1===clip.first &&
          cues.at(-1).end===start) cues.at(-1).end=end
      else cues.push({start,end,text:line.text})
      previousLine=line
    }
    previous=clip
    at+=lengthOf(clip)
  }
  return cues
}

export function missingLines(lines,cues) {
  return lines.filter(line=>!cues.some(c=>line.start<c.end && line.end>c.start))
    .slice(0,Math.max(0,maxCues-cues.length))
}

const two=n=>String(n).padStart(2,'0')
export function timestamp(frame,comma=false) {
  const ms=Math.round(frame*1000/30)
  return [two(Math.floor(ms/3600000)),two(Math.floor(ms/60000)%60),two(Math.floor(ms/1000)%60)].join(':')+
    (comma?',':'.')+String(ms%1000).padStart(3,'0')
}
function parseTime(raw) {
  const m=/^(?:(\d{1,3}):)?([0-5]?\d):([0-5]\d)[,.](\d{3})$/.exec(raw)
  if (!m) throw Error('Invalid subtitle time. Use hours, minutes, seconds and milliseconds.')
  return Math.round((((+m[1] || 0)*60+ +m[2])*60+ +m[3]+Number(m[4])/1000)*30)
}
const encode=text=>text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
function plain(text) {
  return text.replace(/<\/?(?:[biucv]|ruby|rt|lang|font)(?:[.\s][^>]*)?>/gi,'').replace(/<[\d:.]+>/g,'')
    .replaceAll('&nbsp;',' ').replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&amp;','&')
}
export function readSubtitles(raw) {
  if (typeof raw!=='string' || raw.length>1048576) throw Error('Choose a UTF-8 SRT or WebVTT file up to 1 MiB.')
  const blocks=raw.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').trim().split(/\n[ \t]*\n+/)
  const vtt=/^WEBVTT(?:[ \t\n]|$)/.test(blocks[0])
  if (vtt) {
    if (blocks[0].includes('-->')) throw Error('Leave a blank line after the WebVTT header.')
    blocks.shift()
  }
  const cues=[]
  for (const block of blocks) {
    if (vtt && /^(NOTE|STYLE|REGION)(?:\s|$)/.test(block)) continue
    const lines=block.trim().split('\n')
    if (!lines[0].includes('-->') && (vtt || /^\d+$/.test(lines[0].trim()))) lines.shift()
    const time=/^(\S+)\s+-->\s+(\S+)(?:\s+.*)?$/.exec(lines.shift()?.trim() || '')
    if (!time || lines.some(line=>line.includes('-->'))) throw Error('Check the timing line and blank separators at caption '+(cues.length+1)+'.')
    cues.push({start:parseTime(time[1]),end:parseTime(time[2]),text:plain(lines.join('\n')).trim()})
  }
  if (!cues.length) throw Error('No captions found in this file.')
  return captionPlan({...defaultCaptions(),cues}).cues
}
export function writeSubtitles(track,format) {
  const {cues}=captionPlan(track)
  const srt=format==='srt'
  return (srt?'':'WEBVTT\n\n')+cues.map(({start,end,text},i)=>
    (srt?(i+1)+'\n':'')+timestamp(start,srt)+' --> '+timestamp(end,srt)+'\n'+encode(text)+'\n').join('\n')
}
export function subtitleFile(track,format) {
  return new Blob([writeSubtitles(track,format)],{type:format==='vtt'?'text/vtt':'application/x-subrip'})
}

// The renderer can use just the top or bottom strip. Coordinates here always
// refer to the whole output frame, independent of camera zoom and source aspect.
export function paintCaption(ctx,track,text,w,h,server=false) {
  if (!text.trim()) return
  ctx.save()
  let font=Math.min(h*.044,w*.06)*track.size/100
  // Keep the lower-right export mark clear in both the preview and final video.
  const textWidth=w*(track.position==='top' ? .83 : .70)
  const face=()=>{ctx.font=server?font+'px CaptionInter':'700 '+font+'px Inter'}
  face()
  const lines=[]
  for (const paragraph of text.trim().split('\n')) {
    let line=''
    for (const word of paragraph.trim().split(/\s+/)) {
      if (line && ctx.measureText(line+' '+word).width>textWidth) {
        lines.push(line)
        line=''
      }
      line+=line?' '+word:word
    }
    lines.push(line)
  }
  const widest=()=>Math.max(1,...lines.map(line=>ctx.measureText(line).width))
  font*=Math.min(1,textWidth/widest(),h*.25/(font*(lines.length*1.26+.56)))
  face()
  const width=Math.min(w*.94,widest()+font*1.12),height=font*(lines.length*1.26+.56)
  const top=track.position==='top'?h*.056:h*.944-height
  const [ink,paper]=themes[track.theme]
  ctx.fillStyle=paper
  ctx.beginPath()
  ctx.roundRect((w-width)/2,top,width,height,font*.24)
  ctx.fill()
  ctx.fillStyle=ink
  ctx.textAlign='center'
  ctx.textBaseline='middle'
  lines.forEach((line,i)=>ctx.fillText(line,w/2,top+font*(.91+i*1.26),w*.85))
  ctx.restore()
}
