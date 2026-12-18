// Served as /record.mjs in Workspace. Local Workspace keeps its own
// recorder and never receives a workspace token or source file.
import { ProjectMovie } from './evidence.mjs'
import {overlayImages} from './annotation-plan.mjs'

let api,items,media
export function connectMedia(post,sources,video) {
  api=post
  items=sources
  media=video
}
export async function request(take,action,body,approved,signal) {
  const item=items.get(take)
  if (!item) throw Error('Recording unavailable in this project.')
  const {run,record,version}=item
  if (action==='movie') return new ProjectMovie(media(record.id),record.checksum)
  if (!item.info) {
    const info=await api('assembly/info',{take,checksum:record.checksum},signal)
    version.draft=info.draft
    run.at=Date.parse(info.report.finishedAt)
    if(info.report.kind==='imported'){
      run.imported=true
      run.source=info.report.source.sha256
      version.runs=[run]
    }
    item.info=info
  }
  if (action==='report') return item.info.report
  if (action==='clip-info' && body.sha256===record.checksum) return item.info.details
  throw Error('Recording information unavailable.')
}
export function previewAssembly({clips,mix,captions},signal) {
  return api('assembly/preview',{clips,mix,captions},signal,true)
}
async function digestOf(bytes){
  const digest=await crypto.subtle.digest('SHA-256',bytes)
  return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('')
}
async function upload(kind,bytes,signal){
  const hash=await digestOf(bytes)
  const {digest}=await api('assembly/import-'+kind,bytes,signal)
  if(hash!==digest)throw Error('The uploaded file could not be verified.')
  return digest
}

// Normalize in the browser. The hosted mixer only receives raw 48 kHz
// stereo samples. File metadata and external references never enter a cut.
export async function importAudio(file,signal){
  if(!file.size||file.size>32*1024**2||!/\.(mp3|wav|m4a)$/i.test(file.name))throw Error('Choose a WAV, MP3 or M4A file up to 32 MiB.')
  const context=new OfflineAudioContext(2,1,48000)
  const sound=await context.decodeAudioData(await file.arrayBuffer())
  const samples=sound.length
  if(!samples||sound.sampleRate!==48000||samples*4>32*1024**2||sound.numberOfChannels>2)
    throw Error('Choose mono or stereo audio under 2 minutes 54 seconds.')
  signal.throwIfAborted()
  const left=sound.getChannelData(0),right=sound.numberOfChannels===1?left:sound.getChannelData(1)
  const bytes=new ArrayBuffer(samples*4),pcm=new DataView(bytes),bins=new Uint8Array(256)
  const sample=n=>Math.max(-32768,Math.min(32767,Math.round(n*32768)))
  for(let i=0;i<samples;i++){
    pcm.setInt16(i*4,sample(left[i]),true)
    pcm.setInt16(i*4+2,sample(right[i]),true)
    const index=Math.floor(i*256/samples)
    bins[index]=Math.max(bins[index],Math.min(15,Math.round(15*Math.sqrt(Math.max(Math.abs(left[i]),Math.abs(right[i]))))))
  }
  const id=await upload('audio',bytes,signal)
  return {id,sha256:id,samples,peaks:Array.from(bins,n=>n.toString(16)).join('')}
}

export async function importImage(file,signal){
  if(!file.size||file.size>12*1024**2||!['image/jpeg','image/png','image/webp'].includes(file.type))
    throw Error('Choose a PNG, JPEG or WebP image up to 12 MiB.')
  const source=await createImageBitmap(file)
  const scale=Math.min(1,1920/Math.max(source.width,source.height))
  const canvas=document.createElement('canvas')
  canvas.width=Math.max(1,Math.round(source.width*scale))
  canvas.height=Math.max(1,Math.round(source.height*scale))
  canvas.getContext('2d').drawImage(source,0,0,canvas.width,canvas.height)
  source.close()
  const png=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'))
  if(!png||png.size>4194304)throw Error('Choose a smaller image.')
  const digest=await upload('image',await png.arrayBuffer(),signal)
  overlayImages.set(digest,canvas)
  return digest
}
export async function loadImages(clips){
  overlayImages.clear()
  for(const clip of clips)for(const {asset} of clip.annotations||[]){
    if(!asset||overlayImages.has(asset))continue
    const png=await api('assembly/image',{digest:asset},undefined,true)
    if(await digestOf(await png.arrayBuffer())!==asset)throw Error('Could not verify the overlay image.')
    overlayImages.set(asset,await createImageBitmap(png))
  }
}
