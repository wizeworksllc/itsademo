import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { createReadStream } from 'node:fs'
import { stat,readFile,open } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { hashFile } from '../src/evidence.js'
import { maxSamples,tracks,trackRange,samplesPerFrame } from './public/mix-plan.mjs'

const exec=promisify(execFile)
const pcm='track.pcm'
const bytesPerSample=4 // stereo signed 16-bit
const format=['-f','s16le','-ar','48000','-ac','2']

export async function importAudio() {
  const path='source.audio'
  const head=Buffer.alloc(12),file=await open(path,'r')
  try { await file.read(head,0,12,0) } finally { await file.close() }
  const magic=head.toString('latin1')
  const type=magic.startsWith('RIFF') && magic.slice(8)==='WAVE'?'wav':
    magic.slice(4,8)==='ftyp'?'mov':magic.startsWith('ID3') || (head[0]===255 && (head[1]&224)===224)?'mp3':null
  if (!type) throw Error('format')
  await exec(process.env.ITSADEMO_FFMPEG || 'ffmpeg',[
    '-nostdin','-v','error','-xerror','-n','-protocol_whitelist','file','-f',type,
    ...(type==='mov'?['-enable_drefs','0','-use_absolute_path','0']:[]),
    '-i',path,'-map','0:a:0','-vn','-t','3601',...format,pcm
  ],{windowsHide:true,timeout:180000})
  const samples=(await stat(pcm)).size/bytesPerSample
  if (!Number.isSafeInteger(samples) || samples<1 || samples>maxSamples) throw Error('duration')
  const bins=new Uint8Array(256)
  let position=0
  for await (const chunk of createReadStream(pcm)) {
    for (let i=0;i<chunk.length;i+=4) {
      const peak=Math.max(Math.abs(chunk.readInt16LE(i)),Math.abs(chunk.readInt16LE(i+2)))
      const bin=Math.floor(256*position++/samples)
      bins[bin]=Math.max(bins[bin],Math.round(15*Math.sqrt(peak/32768)))
    }
  }
  return {kind:'audio',status:'complete',source:{bytes:(await stat(path)).size,sha256:await hashFile(path)},
    samples,sha256:await hashFile(pcm),peaks:Array.from(bins,n=>n.toString(16)).join('')}
}

async function verifiedFile(track) {
  if(track.id===track.sha256){
    const path=track.id+'.pcm'
    if((await stat(path)).size!==track.samples*bytesPerSample||await hashFile(path)!==track.sha256)throw Error('audio')
    return path
  }
  const dir=new URL('./.local/takes/'+track.id+'/',import.meta.url)
  const path=fileURLToPath(new URL(pcm,dir))
  const report=JSON.parse(await readFile(new URL('report.json',dir),'utf8'))
  if (report.kind!=='audio' || report.status!=='complete' || report.samples!==track.samples ||
      report.sha256!==track.sha256 || (await stat(path)).size!==track.samples*bytesPerSample ||
      await hashFile(path)!==track.sha256) throw Error('audio')
  return path
}

// All added tracks share the video clock. Silence and looping never extend the movie.
export async function mixAudio(mix,frames,sourceAudio,index,inputs,filters) {
  const length=frames*samplesPerFrame
  const parts=[]
  if (sourceAudio) {
    filters.push('[original]volume='+mix.original/100+'[recordings]')
    parts.push('[recordings]')
  }
  for (const key of tracks) {
    const track=mix[key]
    if (!track?.volume) continue
    const {samples,fadeIn,fadeOut}=trackRange(track,frames)
    if (!samples) continue
    const file=await verifiedFile(track).catch(()=>{throw Error('audio')})
    if (track.loop && samples>track.samples) inputs.push('-stream_loop','-1')
    inputs.push(...format,'-t',String(samples/48000),'-i',file)
    const chain=['atrim=end_sample='+samples,'asetpts=N/SR/TB','volume='+track.volume/100]
    if (fadeIn) chain.push('afade=t=in:ss=0:ns='+fadeIn)
    if (fadeOut) chain.push('afade=t=out:ss='+(samples-fadeOut)+':ns='+fadeOut)
    if (track.start) chain.push('adelay='+track.start*samplesPerFrame+'S:all=1')
    filters.push('['+index+':a:0]'+chain.join(',')+'['+key+']')
    index++
    parts.push('['+key+']')
  }
  if (parts.length) {
    const combine=parts.length>1?'amix=inputs='+parts.length+':normalize=0:duration=longest,alimiter=limit=0.95:level=0:latency=1,':''
    filters.push(parts.join('')+combine+'apad,atrim=end_sample='+length+',asetpts=N/SR/TB[audio]')
  }
  return {audio:!!parts.length,metadataIndex:index}
}
