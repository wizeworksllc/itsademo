import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { open,stat } from 'node:fs/promises'
import { describeOutput,hashFile,version } from '../src/evidence.js'
import { probe } from './local-masks.mjs'

const exec=promisify(execFile)
const input='source.mp4'
const limit=256*1024*1024
// Only the selected local MP4. Do not resolve playlists, external tracks or URLs.
const demux=['-protocol_whitelist','file','-f','mov','-enable_drefs','0','-use_absolute_path','0']
export async function importMovie() {
  const startedAt=new Date().toISOString()
  const handle=await open(input,'r')
  const head=Buffer.alloc(12)
  try { await handle.read(head,0,head.length,0) } finally { await handle.close() }
  if (head.toString('ascii',4,8)!=='ftyp' || head.toString('ascii',8,12)==='qt  ') throw Error('format')
  const {stdout}=await exec(process.env.ITSADEMO_FFPROBE || 'ffprobe',[
    '-v','error',...demux,'-show_entries',
    'stream=index,codec_type,width,height,duration:stream_disposition=attached_pic:format=duration',
    '-of','json',input
  ],{windowsHide:true,timeout:30000})
  const {streams,format}=JSON.parse(stdout)
  const video=streams.find(s=>s.codec_type==='video' && !s.disposition?.attached_pic)
  const audio=streams.some(s=>s.codec_type==='audio')
  const seconds=Number(video?.duration ?? format.duration)
  if (!video || !(seconds>0) || seconds>3600 || !(video.width>0 && video.height>0) ||
      Math.max(video.width,video.height)>4096 || video.width*video.height>3840*2160)
    throw Error('limits')
  const source={sha256:await hashFile(input),bytes:(await stat(input)).size}
  // Apply display rotation, normalize timestamps and preserve audio offsets.
  // The second scale axis is even for H.264. Avoid stretching anamorphic content.
  await exec(process.env.ITSADEMO_FFMPEG || 'ffmpeg',[
    '-nostdin','-v','error','-xerror','-n',...demux,'-threads','2','-i',input,
    '-map','0:'+video.index,'-map_metadata','-1','-map_chapters','-1',
    '-vf',"fps=30:start_time=0,scale=w='max(2,2*round(min(iw,ih*dar)/2))':h='max(2,2*round(min(ih,iw/dar)/2))',setsar=1,format=yuv420p",
    '-c:v','libx264','-threads','4','-preset','veryfast','-crf','17','-fps_mode','cfr',
    ...(audio?['-map','0:a:0','-af','aresample=48000:async=1:first_pts=0,apad','-ac','2','-c:a','aac','-b:a','160k','-shortest']:['-an']),
    '-t','3601','-fs',String(limit+1),'-movflags','+faststart','movie.mp4'
  ],{windowsHide:true,timeout:1800000})
  const result=await probe('movie.mp4')
  if ((await stat('movie.mp4')).size>limit) throw Error('oversize')
  if (result.audio!==audio || result.frames>108000 || result.frames<1) throw Error('format')
  return {itsademo:version,kind:'imported',status:'complete',startedAt,finishedAt:new Date().toISOString(),
    source,...result,fps:30,output:await describeOutput('movie.mp4',result.frames/30)}
}
