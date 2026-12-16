export const tracks=['voice','music']
export const trackLabel={voice:'Voiceover',music:'Music'}
export const samplesPerFrame=1600
export const maxSamples=48000*3600
export const maxAudioBytes=128*1024*1024
const hex=s=>typeof s==='string' && /^[0-9a-f]{64}$/.test(s)
const int=(n,max)=>Number.isSafeInteger(n) && n>=0 && n<=max

// Keep time in the same 30 fps clock as the edit. Local IDs and waveform
// summaries are editor data. A portable report carries only identity and timing.
export function mixPlan(input,withIds=true) {
  if (input===undefined) return
  if (!input || !int(input.original,100)) throw Error('Set recording volume between 0 and 100%.')
  const result={original:input.original}
  for (const key of tracks) {
    if (input[key]===undefined) continue
    const {id,sha256,samples,volume,start,fadeIn,fadeOut,loop,peaks}=input[key] || {}
    if (!hex(sha256) || (withIds && !hex(id)) || !int(samples,maxSamples) || !samples ||
        !int(volume,100) || !int(start,2592000) || !int(fadeIn,1800) || !int(fadeOut,1800) ||
        typeof loop!=='boolean' || (key==='voice' && loop))
      throw Error('Check the '+trackLabel[key].toLowerCase()+' file, level and timing.')
    result[key]={sha256,samples,volume,start,fadeIn,fadeOut,loop}
    if (withIds) {
      result[key].id=id
      if (typeof peaks==='string' && /^[a-f0-9]{256}$/.test(peaks)) result[key].peaks=peaks
    }
  }
  if (result.original!==100 || result.voice || result.music) return result
}

export function trackRange(track,frames) {
  const remaining=Math.max(0,frames-track.start)*samplesPerFrame
  const samples=track.loop?remaining:Math.min(remaining,track.samples)
  const factor=Math.min(samplesPerFrame,samples/Math.max(1,track.fadeIn+track.fadeOut))
  return {samples,fadeIn:Math.round(track.fadeIn*factor),fadeOut:Math.floor(track.fadeOut*factor)}
}
