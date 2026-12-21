import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {readFile,rename,stat} from 'node:fs/promises'
import {describeOutput,hashFile} from '../src/evidence.js'
import {loadBrand} from '../src/brand.js'
import {frameTarget,cropAt,wide} from '../src/camera.js'
import {compose} from '../src/presentation.js'

const json=async file=>JSON.parse(await readFile(file,'utf8'))
export async function renderBrowser(){
  const {source,settings,scenes,brand:style,screen=false,closingHoldMs=0}=await json('browser.json')
  const path='source.mp4'
  if(!source.ready||(await stat(path)).size!==source.bytes||await hashFile(path)!==source.checksum)throw Error('Source changed.')
  const {stdout}=await promisify(execFile)(process.env.ITSADEMO_FFPROBE||'ffprobe',[
    '-v','error','-protocol_whitelist','file','-f','mov','-enable_drefs','0','-max_pixels',screen?'8912896':'2228224',
    '-show_entries','stream=codec_type,codec_name,width,height:stream_side_data=rotation:format=duration','-of','json',path
  ],{timeout:20000,windowsHide:true})
  const {streams,format}=JSON.parse(stdout)
  const video=streams.filter(s=>s.codec_type==='video')
  let {width,height,codec_name,side_data_list=[]}=video[0]??{}
  const sourceSeconds=Number(format.duration)
  if(video.length!==1||!(sourceSeconds>0&&sourceSeconds<=600)||!(width>=180&&height>=180))
    throw Error('Unsupported screen recording.')
  if(screen){
    const angle=side_data_list.find(s=>s.rotation!==undefined)?.rotation??0
    if(!['h264','hevc'].includes(codec_name)||angle%90||Math.max(width,height)>4096||width*height>8912896)
      throw Error('Use an H.264 or HEVC video up to 4K.')
    if(angle%180)[width,height]=[height,width]
    const scale=Math.min(1,1920/Math.max(width,height),1080/Math.min(width,height))
    width=2*Math.round(width*scale/2)
    height=2*Math.round(height*scale/2)
  }else if(streams.length!==1||codec_name!=='h264'||width<240||width>1920||height>1080||width%2||height%2)
    throw Error('Unsupported tab video.')
  // A static tab can stop emitting frames before a final camera move.
  // Extend the input still, never the composited output. Keep validating
  // every marker against the original file, not the extended timeline.
  const sourceFrames=Math.max(1,Math.round(sourceSeconds*30))
  let frames=sourceFrames
  if(!screen&&closingHoldMs){
    const last=scenes.at(-1)?.steps.at(-1)
    const end=last?.at+closingHoldMs
    if(!['pause','wide'].includes(last?.action)||!Number.isSafeInteger(closingHoldMs)||
       closingHoldMs<0||!Number.isSafeInteger(end)||end>600000)throw Error('Invalid capture timing.')
    frames=Math.max(frames,Math.ceil(end*30/1000))
  }
  const duration=frames/30
  let brand
  if(style){
    const theme=await json('style.json')
    brand={...theme,logo:'logo.png',mark:theme.mark?'mark.png':'logo.png'}
  }else brand=await loadBrand()
  const viewport={width,height}
  const spec={brand,viewport,embedded:settings.embedded,captions:settings.captions?'burn':'off',
    presentation:{},scenes:scenes.length}
  const moves=[],cues=[],highlights=[]
  const chapters=scenes.map(({name,steps},index)=>({index,name,start:index?steps[0].at:0}))
  for(const [i,scene] of scenes.entries()){
    const start=chapters[i].start,end=chapters[i+1]?.start??duration*1000
    if(scene.line)cues.push({start,end,text:scene.line})
    for(const {action,at,box} of scene.steps){
      if(at>sourceSeconds*1000+1500)throw Error('Invalid capture timing.')
      // A still can carry the camera and a wait, never a missing website action.
      if(frames>sourceFrames&&at>sourceSeconds*1000&&action!=='wide'&&action!=='pause')
        throw Error('Missing tab footage for a recorded action.')
      const rect=box&&{x:box[0]*width,y:box[1]*height,width:box[2]*width,height:box[3]*height}
      if(settings.zoom&&(action==='wide'||action==='focus'&&rect)){
        const to=action==='wide'?wide:frameTarget(rect,{...viewport,left:0,top:0},viewport,1.55)
        moves.push({start:at,duration:550,from:cropAt(moves,at),to})
      }
      if(settings.highlights&&rect&&['highlight','click','type','select'].includes(action))
        highlights.push({at,rect})
    }
  }
  // Pin the frame count. FFmpeg versions differ in how long they retain
  // the last frame of a variable-rate tab recording.
  const camera={tabSource:{frames,screen,extraFrames:frames-sourceFrames},moves,scenes:chapters,drawHighlights(ctx,ms){
    const mark=highlights.findLast(h=>h.at<=ms)
    if(!mark||ms-mark.at>600)return
    const {x,y,width:w,height:h}=mark.rect
    ctx.save()
    ctx.lineWidth=3
    ctx.strokeStyle=brand.accent
    ctx.globalAlpha=Math.min(1,(600-ms+mark.at)/200)
    ctx.beginPath()
    ctx.roundRect(x-4,y-4,w+8,h+8,6)
    ctx.stroke()
    ctx.restore()
  }}
  const result=await compose('.',path,spec,camera,cues)
  if(Math.round(result.duration*30)!==frames)throw Error('Invalid recording length.')
  await rename(result.file,'movie.mp4')
  return {kind:'imported',status:'complete',fps:30,width,height,frames:Math.round(result.duration*30),
    audio:false,settings,finishedAt:new Date().toISOString(),source:{sha256:source.checksum,bytes:source.bytes},
    output:await describeOutput('movie.mp4',result.duration)}
}
