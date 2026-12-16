import { request } from './record.mjs'
import { checkMovie } from './evidence.mjs'
import { paintCard } from './title-card.mjs'
import { joinFrames,lengthOf,sourceAt } from './cut-plan.mjs'
import { activeAt,paintMark } from './annotation-plan.mjs'
import { shotAt,crop } from './camera-plan.mjs'

// Render the two boundary stills. Never play through footage outside a trim.
async function still(clip,index,frame,kit,art,signal) {
  const canvas=document.createElement('canvas')
  canvas.width=1440
  canvas.height=810
  const ctx=canvas.getContext('2d')
  if (clip.card) {
    paintCard(ctx,kit,art,clip,index)
    return canvas
  }
  const file=await request(clip.take,'movie')
  signal.throwIfAborted()
  if (await checkMovie({output:{sha256:clip.sha256}},file)!=='Hash matches')
    throw Error('Could not verify this recording for preview.')
  signal.throwIfAborted()
  const video=document.createElement('video')
  const url=URL.createObjectURL(file)
  try {
    await new Promise((resolve,reject)=>{
      signal.addEventListener('abort',()=>reject(signal.reason),{once:true})
      video.onloadedmetadata=()=>{video.currentTime=(frame+.5)/30}
      video.onseeked=resolve
      video.onerror=()=>reject(Error('Cannot preview this video.'))
      video.muted=true
      video.preload='auto'
      video.src=url
    })
    const scale=Math.min(1440/video.videoWidth,810/video.videoHeight)
    const w=video.videoWidth*scale,h=video.videoHeight*scale
    ctx.fillStyle='#000000'
    ctx.fillRect(0,0,1440,810)
    ctx.translate((1440-w)/2,(810-h)/2)
    ctx.beginPath()
    ctx.rect(0,0,w,h)
    ctx.clip()
    const view=shotAt(clip.camera,frame)
    const {left,top}=crop(view)
    ctx.scale(view.zoom,view.zoom)
    ctx.translate(-left*w,-top*h)
    ctx.drawImage(video,0,0,w,h)
    for (const mark of clip.annotations || []) if (activeAt(mark,frame)) paintMark(ctx,mark,w,h)
    return canvas
  } finally {
    video.removeAttribute('src')
    video.load()
    URL.revokeObjectURL(url)
  }
}

export async function previewJoin(canvas,clips,i,kit,art,signal) {
  const a=clips[i],b=clips[i+1]
  const left=await still(a,i,a.card?0:sourceAt(a,lengthOf(a)-1),kit,art,signal)
  signal.throwIfAborted()
  const right=await still(b,i+1,b.first,kit,art,signal)
  signal.throwIfAborted()
  const ctx=canvas.getContext('2d')
  const d=a.transition?joinFrames(a,b):0
  const begin=performance.now()
  const hold=18
  canvas.hidden=false
  canvas.scrollIntoView({block:'nearest'})
  await new Promise(resolve=>{
    function tick(now) {
      if (signal.aborted) return resolve()
      const n=Math.floor((now-begin)*30/1000)-hold
      const entering=n<d
      ctx.drawImage(entering?left:right,0,0)
      if (n>=0 && n<2*d) {
        const p=entering?(n+1)/d:1-(n-d)/d
        ctx.save()
        if (a.transition==='wipe') {
          ctx.fillStyle=kit.accent
          ctx.fillRect(entering?0:1440*(1-p),0,1440*p,810)
        } else {
          ctx.fillStyle=kit.background
          ctx.globalAlpha=p
          ctx.fillRect(0,0,1440,810)
        }
        ctx.restore()
      }
      if (n>=2*d+hold) resolve()
      else requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })
}
