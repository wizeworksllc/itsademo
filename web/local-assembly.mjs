import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { readFile,writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { describeOutput,hashFile,version } from '../src/evidence.js'
import { watermarkOverlay } from '../src/watermark.js'
import { cuts,totalFrames,lengthOf,brandOf,joinFrames,movingFrames } from './public/cut-plan.mjs'
import { paintCard } from './public/title-card.mjs'
import { paintMark,overlayImages } from './public/annotation-plan.mjs'
import { crop } from './public/camera-plan.mjs'
import { createRequire } from 'node:module'
import { maskSource,probe } from './local-masks.mjs'
import { mixPlan } from './public/mix-plan.mjs'
import { mixAudio } from './local-audio.mjs'
import { captionPlan,paintCaption } from './public/caption-plan.mjs'

const exec = promisify(execFile)
export async function chapterList(file) {
  const {stdout} = await exec(process.env.ITSADEMO_FFPROBE || 'ffprobe',[
    '-v','error','-show_chapters','-of','json',file
  ],{windowsHide:true,timeout:30000})
  return JSON.parse(stdout).chapters.map(chapter=>({
    frame:Math.round(Number(chapter.start_time)*30),title:chapter.tags?.title
  }))
}

async function cardRenderer(kit,width,height) {
  const {createCanvas,loadImage,GlobalFonts}=await import('@napi-rs/canvas')
  const require=createRequire(import.meta.url)
  const font=kit.font.toLowerCase()
  for (const weight of kit.font==='Inter'?[700]:[700,800]) {
    const path=require.resolve('@fontsource/'+font+'/files/'+font+'-latin-'+weight+'-normal.woff2')
    GlobalFonts.registerFromPath(path,'Card'+kit.font+weight)
  }
  const images={logo:await loadImage(await readFile('logo.png'))}
  if (kit.mark) images.mark=await loadImage(await readFile('mark.png'))
  const canvas=createCanvas(width,height)
  return async (c,i)=>{
    paintCard(canvas.getContext('2d'),kit,images,c,i,true)
    const path='card-'+i+'.png'
    await writeFile(path,canvas.toBuffer('image/png'),{flag:'wx'})
    return path
  }
}

// Flatten artwork into transparent stills. User text never enters FFmpeg's filter syntax.
async function annotationRenderer(width,height,firstIndex) {
  const {createCanvas,GlobalFonts,loadImage}=await import('@napi-rs/canvas')
  const require=createRequire(import.meta.url)
  GlobalFonts.registerFromPath(require.resolve('@fontsource/inter/files/inter-latin-700-normal.woff2'),'AnnotationInter')
  const inputs=[]
  let index=firstIndex
  async function overlays(clip,source,wOut=width,hOut=height) {
    let chain=''
    const canvas=createCanvas(wOut,hOut),ctx=canvas.getContext('2d')
    const scale=Math.min(wOut/source.width,hOut/source.height)
    const w=source.width*scale,h=source.height*scale
    for (const m of clip.annotations) {
      if(m.type==='image'&&!overlayImages.has(m.asset))
        overlayImages.set(m.asset,await loadImage(await readFile(m.asset+'.png')))
      ctx.clearRect(0,0,wOut,hOut)
      ctx.save()
      ctx.translate((wOut-w)/2,(hOut-h)/2)
      ctx.beginPath()
      ctx.rect(0,0,w,h)
      ctx.clip()
      paintMark(ctx,m,w,h,true)
      ctx.restore()
      const file='annotation-'+index+'.png'
      await writeFile(file,canvas.toBuffer('image/png'),{flag:'wx'})
      inputs.push('-threads','1','-framerate','30','-i',file)
      chain+='[mark'+index+'];[mark'+index+']['+index+":v:0]overlay=enable='between(n,"+
        (m.first-clip.first)+','+(m.last-clip.first)+")'"
      index++
    }
    return chain
  }
  return {inputs,overlays,next:()=>index}
}

// A rectangular perspective transform supports fractional source pixels, avoiding
// jitter from rounding a moving crop to even pixels. The "in" counter starts at 1.
function cameraFilter(clip) {
  const keys=clip.camera.map(k=>({...crop(k),frame:k.frame}))
  const edge=name=>{
    let value=String(keys[0][name])
    for (let i=1;i<keys.length;i++) {
      const a=keys[i-1],b=keys[i],delta=b[name]-a[name]
      if (b.frame<=clip.first) { value=String(b[name]);continue }
      if (a.frame>=clip.last) break
      if (Math.abs(delta)<1e-12) continue
      const t='clip((in-1+'+clip.first+'-'+a.frame+')/'+(b.frame-a.frame)+',0,1)'
      value+='+('+delta+')*('+t+'*'+t+'*(3-2*'+t+'))'
    }
    return '('+value+')'
  }
  const x=n=>"'W*"+edge(n)+"'",y=n=>"'H*"+edge(n)+"'"
  return ',perspective=eval=frame:interpolation=cubic:x0='+x('left')+':y0='+y('top')+
    ':x1='+x('right')+':y1='+y('top')+':x2='+x('left')+':y2='+y('bottom')+':x3='+x('right')+':y3='+y('bottom')
}

// Stamp every painted source frame with its first output tick. An extra
// duplicate gives fps a definite end timestamp even on a final-frame hold.
function videoTiming(c) {
  if (!c.speed && !c.freezes) return ''
  const delays=(c.freezes || []).map(h=>'+gt(N,'+(h.frame-c.first)+')*'+h.frames).join('')
  return ",tpad=stop_mode=clone:stop=1,settb=1/30,setpts='ceil(N/"+(c.speed || 1)+")"+delays+
    "',fps=30:round=up,trim=end_frame="+lengthOf(c)+",setpts=N"
}

// Stretch the source audio once, preserving pitch. Split on exact 48 kHz
// sample boundaries and insert silence before mixing in independent tracks.
function timedSound(c,i) {
  const total=movingFrames(c)*1600
  let sound=`[${i}:a:0]aresample=48000,aformat=channel_layouts=stereo,apad,atrim=start_sample=${c.first*1600}:end_sample=${(c.last+1)*1600},asetpts=PTS-STARTPTS`
  if (c.speed) {
    const tempo=c.speed>2?'atempo=2,atempo='+c.speed/2:'atempo='+c.speed
    sound+=',apad=pad_len=8192,'+tempo+',apad,atrim=end_sample='+total
  }
  if (!c.freezes) return sound
  const segments=[]
  let start=0
  for (const h of c.freezes) {
    const end=Math.ceil((h.frame+1-c.first)/(c.speed || 1))*1600
    if (end>start) segments.push({start,end})
    segments.push({silent:h.frames*1600})
    start=end
  }
  if (start<total) segments.push({start,end:total})
  const parts=segments.map((s,j)=>({ ...s,input:'[part'+i+'_'+j+']',output:'[slice'+i+'_'+j+']' }))
  const audible=parts.filter(s=>!s.silent)
  sound+=',asplit='+audible.length+audible.map(s=>s.input).join('')
  for (const s of parts) {
    sound+=';'+(s.silent?'anullsrc=r=48000:cl=stereo,atrim=end_sample='+s.silent:
      s.input+'atrim=start_sample='+s.start+':end_sample='+s.end)+',asetpts=N/SR/TB'+s.output
  }
  return sound+';'+parts.map(s=>s.output).join('')+'concat=n='+parts.length+':v=0:a=1'
}

// Transition over the existing frames on each side, without overlapping or retiming sound.
function transition(clips,i,kit,width,height) {
  const c=clips[i], length=lengthOf(c)
  const enter=joinFrames(clips[i-1],c), exit=joinFrames(c,clips[i+1])
  if (!c.transition || !(enter || exit)) return ''
  if (c.transition==='fade') {
    const color='0x'+kit.background.slice(1)
    return (enter?`,fade=t=in:s=0:n=${enter}:color=${color}`:'')+
      (exit?`,fade=t=out:s=${length-exit-1}:n=${exit}:color=${color}`:'')
  }
  // Overlay counts frames from one. Slide a solid brand panel through the join.
  const out=exit?`if(gt(n,${length-exit}),-W*(${length}-n)/${exit},W)`:'W'
  const x=enter?`if(lte(n,${enter}),W*(n-1)/${enter},${out})`:out
  return `[base${i}];color=c=0x${kit.accent.slice(1)}:s=${width}x${height}:r=30[panel${i}];`+
    `[base${i}][panel${i}]overlay=x='${x}':y=0:shortest=1`
}

// One sparse RGBA stream for the whole track. Only generated file names and
// integer frame durations enter the manifest. Caption text stays on canvas.
async function captionStream(track,width,height,frames) {
  const {createCanvas,GlobalFonts}=await import('@napi-rs/canvas')
  const require=createRequire(import.meta.url)
  GlobalFonts.registerFromPath(require.resolve('@fontsource/inter/files/inter-latin-700-normal.woff2'),'CaptionInter')
  const strip=2*Math.ceil(height*.17),top=track.position==='bottom'?height-strip:0
  const canvas=createCanvas(width,strip),ctx=canvas.getContext('2d')
  const list=['ffconcat version 1.0']
  await writeFile('blank.png',canvas.toBuffer('image/png'),{flag:'wx'})
  let cursor=0
  const append=(file,end)=>{
    if (end>cursor) list.push('file '+file,'option framerate 30','duration '+((end-cursor)/30).toFixed(6))
    cursor=end
  }
  for (const [i,cue] of track.cues.entries()) {
    append('blank.png',cue.start)
    ctx.clearRect(0,0,width,strip)
    ctx.save()
    ctx.translate(0,-top)
    paintCaption(ctx,track,cue.text,width,height,true)
    ctx.restore()
    const file='caption-'+i+'.png'
    await writeFile(file,canvas.toBuffer('image/png'),{flag:'wx'})
    append(file,cue.end)
  }
  append('blank.png',frames)
  await writeFile('captions.ffconcat',list.join('\n')+'\n',{flag:'wx'})
  return top
}

// Keep all boundaries on a 30 fps clock, including mixed sound and silent sources.
// A clip has exactly 1600 audio samples per frame at 48 kHz.
export async function renderAssembly({preview=false,workspace=false}={}) {
  // Workspace workers receive only verified sources in a private staging directory.
  const original=take=>workspace?take+'.mp4':fileURLToPath(new URL('./.local/takes/'+take+'/movie.mp4',import.meta.url))
  const startedAt = new Date().toISOString()
  const clips = cuts(JSON.parse(await readFile('assembly.json','utf8')))
  let captions
  try { captions=captionPlan(JSON.parse(await readFile('captions.json','utf8'))) }
  catch (error) { if (error.code!=='ENOENT') throw error }
  let mix
  try { mix=mixPlan(JSON.parse(await readFile('mix.json','utf8'))) }
  catch (error) { if (error.code!=='ENOENT') throw error }
  const sources = new Map()
  for (const clip of clips) {
    if (clip.card) continue
    if (!sources.has(clip.take)) {
      const meta = workspace?{...await probe(original(clip.take),true),sha256:clip.sha256,finishedAt:clip.finishedAt}:
        await maskSource(clip.take,clip.sha256,true)
      if (await hashFile(original(clip.take))!==clip.sha256) throw Error('Source changed.')
      sources.set(clip.take,meta)
    }
    const source = sources.get(clip.take)
    if (clip.camera?.at(-1).frame>=source.frames) throw Error('Camera keyframe exceeds the source duration.')
    if (source.sha256!==clip.sha256 || source.finishedAt!==clip.finishedAt || clip.last>=source.frames)
      throw Error('Invalid clip range or source.')
  }
  const firstSource = sources.values().next().value
  const factor = preview ? Math.min(1,960/firstSource.width,540/firstSource.height) : 1
  const width = 2*Math.max(1,Math.round(firstSource.width*factor/2))
  const height = 2*Math.max(1,Math.round(firstSource.height*factor/2))
  const sourceAudio = mix?.original!==0 && clips.some(c=>!c.card && !c.mute && sources.get(c.take).audio)
  const style = brandOf(clips) && JSON.parse(await readFile('style.json','utf8'))
  const card = clips.some(c=>c.card) && await cardRenderer(style,width,height)
  const marks=clips.some(c=>c.annotations) && await annotationRenderer(width,height,clips.length)
  const metadata = [';FFMETADATA1']
  const filters = [], inputs = [], streams = []
  let start=0
  for (const [i,c] of clips.entries()) {
    if (c.card) inputs.push('-threads','1','-loop','1','-framerate','30','-i',await card(c,i))
    else inputs.push('-threads','1',...(workspace?['-protocol_whitelist','file','-f','mov']:[]),'-i',original(c.take))
    const length = lengthOf(c)
    const end = start+length
    metadata.push('[CHAPTER]','TIMEBASE=1/30','START='+start,'END='+end,'title='+c.title.replace(/[\\;=#]/g,'\\$&'))
    start=end
    const first=c.card?0:c.first
    const source=sources.get(c.take)
    const moving=c.camera?.some(k=>k.zoom>1)
    // Move the image and its annotations together, before adding letterboxing.
    // Zoom at native resolution on export to retain detail in larger recordings.
    let camera=''
    if (moving) {
      const k=preview?Math.min(1,2*width/source.width,2*height/source.height):1
      const w=2*Math.max(1,Math.round(source.width*k/2)),h=2*Math.max(1,Math.round(source.height*k/2))
      camera=`scale=${w}:${h},setsar=1,format=yuv420p`+
        (c.annotations?await marks.overlays(c,source,w,h):'')+cameraFilter(c)+','
    }
    filters.push(`[${i}:v:0]trim=start_frame=${first}:end_frame=${c.card?length:c.last+1},setpts=PTS-STARTPTS,`+
      camera+
      `scale=${width}:${height}:force_original_aspect_ratio=decrease:force_divisible_by=2,`+
      `pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,setsar=1,format=yuv420p`+
      (c.annotations && !moving?await marks.overlays(c,source):'')+
      videoTiming(c)+transition(clips,i,style,width,height)+`[v${i}]`)
    streams.push(`[v${i}]`)
    if (sourceAudio) {
      const sound = !c.card && !c.mute && sources.get(c.take).audio ?
        timedSound(c,i) :
        `anullsrc=r=48000:cl=stereo,atrim=end_sample=${length*1600}`
      filters.push(sound+`,asetpts=PTS-STARTPTS[a${i}]`)
      streams.push(`[a${i}]`)
    }
  }
  filters.push(streams.join('')+`concat=n=${clips.length}:v=1:a=${Number(sourceAudio)}[joined]`+
    (sourceAudio?(mix?'[original]':'[audio]'):''))
  if (marks) inputs.push(...marks.inputs)
  let nextIndex=marks?marks.next():clips.length
  if (captions) {
    const y=await captionStream(captions,width,height,start)
    inputs.push('-threads','1','-protocol_whitelist','file','-f','concat','-safe','0','-i','captions.ffconcat')
    filters.push('[joined]settb=1/30,setpts=N[picture];[picture]['+nextIndex+':v:0]overlay=y='+y+':eof_action=repeat[video]')
    nextIndex++
  } else filters.push('[joined]settb=1/30,setpts=N[video]')
  const badge=await watermarkOverlay({width,height},'.')
  inputs.push(...badge.input)
  filters.push('[video]['+nextIndex+':v:0]'+badge.filter+'[stamped]')
  nextIndex++
  const {audio,metadataIndex}=mix?await mixAudio(mix,start,sourceAudio,nextIndex,inputs,filters):
    {audio:sourceAudio,metadataIndex:nextIndex}
  await writeFile('chapters.txt',metadata.join('\n')+'\n',{flag:'wx'})
  await writeFile('filters.txt',filters.join(';'),{flag:'wx'})
  await exec(process.env.ITSADEMO_FFMPEG || 'ffmpeg',[
    '-v','error','-xerror','-n',...inputs,'-f','ffmetadata','-i','chapters.txt',
    '-filter_complex_threads','2','-filter_complex_script','filters.txt','-map','[stamped]',
    ...(audio?['-map','[audio]','-c:a','aac','-b:a','160k']:[]),
    '-map_metadata',String(metadataIndex),'-map_chapters',String(metadataIndex),'-r','30','-fps_mode','cfr',
    '-c:v','libx264','-threads','4','-preset',preview?'ultrafast':'veryfast','-crf',preview?'23':'15','-movflags','+faststart','movie.mp4'
  ],{windowsHide:true})
  const frames = totalFrames(clips)
  const movie = await probe('movie.mp4')
  if (movie.frames!==frames || movie.audio!==audio || movie.width!==width || movie.height!==height)
    throw Error('Output verification failed.')
  const chapters = await chapterList('movie.mp4')
  let offset=0
  if (chapters.length!==clips.length) throw Error('Missing chapter.')
  for (const [i,chapter] of chapters.entries()) {
    if (chapter.frame!==offset || chapter.title!==clips[i].title)
      throw Error('Chapter timing or name mismatch.')
    offset+=lengthOf(clips[i])
  }
  return {itsademo:version,kind:'assembly',status:'complete',startedAt,finishedAt:new Date().toISOString(),
    width,height,frames,fps:30,audio,clips:cuts(clips,false),captions,mix:mixPlan(mix,false),output:await describeOutput('movie.mp4',frames/30)}
}
