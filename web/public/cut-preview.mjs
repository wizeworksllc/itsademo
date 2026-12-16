import { cuts,brandOf,totalFrames } from './cut-plan.mjs'
import { captionPlan,captionWindow,writeSubtitles } from './caption-plan.mjs'
import { mixPlan } from './mix-plan.mjs'
import { previewAssembly } from './record.mjs'
import { loadKit } from './brand-kit.mjs'

// Use the same local renderer for saved cuts and proposed replacements.
// Keep a separate subtitle track out of the video payload.
export async function prepareCutPreview(plan,signal,kit) {
  const clips=cuts(plan.clips)
  const captions=captionWindow(captionPlan(plan.subtitles),0,totalFrames(clips))
  const id=brandOf(clips)
  const brand=id?(kit?kit():await loadKit({id})):undefined
  signal.throwIfAborted()
  const file=await previewAssembly({clips,brand,mix:mixPlan(plan.mix),captions:captions?.burn?captions:undefined},signal)
  signal.throwIfAborted()
  const text=captions && !captions.burn?writeSubtitles(captions,'vtt'):null
  return {file,text}
}

export function attachPreview(movie,{file,text}) {
  const videoURL=URL.createObjectURL(file)
  movie.src=videoURL
  let textURL
  if (text) {
    const track=document.createElement('track')
    track.kind='captions'
    track.label='Captions'
    track.src=textURL=URL.createObjectURL(new Blob([text],{type:'text/vtt'}))
    movie.append(track)
    track.track.mode='showing'
  }
  return ()=>{
    movie.pause()
    movie.replaceChildren()
    movie.removeAttribute('src')
    movie.load()
    if (textURL) URL.revokeObjectURL(textURL)
    URL.revokeObjectURL(videoURL)
  }
}
