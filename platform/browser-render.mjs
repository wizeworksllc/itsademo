import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {readFile,rename,stat} from 'node:fs/promises'
import {describeOutput,hashFile} from '../src/evidence.js'
import {loadBrand} from '../src/brand.js'
import {frameTarget,cropAt,wide} from '../src/camera.js'
import {compose} from '../src/presentation.js'

const json=async file=>JSON.parse(await readFile(file,'utf8'))
export async function renderBrowser(){
  const {source,settings,scenes,brand:style}=await json('browser.json')
  const path='source.mp4'
  if(!source.ready||(await stat(path)).size!==source.bytes||await hashFile(path)!==source.checksum)throw Error('Source changed.')
  const {stdout}=await promisify(execFile)(process.env.ITSADEMO_FFPROBE||'ffprobe',[
    '-v','error','-protocol_whitelist','file','-f','mov','-enable_drefs','0','-max_pixels','2228224',
    '-show_entries','stream=codec_name,width,height:format=duration','-of','json',path
  ],{timeout:20000,windowsHide:true})
  const {streams,format}=JSON.parse(stdout)
  const {width,height,codec_name}=streams[0]??{}
  const duration=Number(format.duration)
  if(streams.length!==1||codec_name!=='h264'||!(duration>0&&duration<=600)||
     !(width>=240&&height>=180&&width<=1920&&height<=1080)||width%2||height%2)
    throw Error('Unsupported tab video.')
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
      if(at>duration*1000+1500)throw Error('Invalid capture timing.')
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
  const frames=Math.max(1,Math.round(duration*30))
  const camera={tabSource:{frames},moves,scenes:chapters,drawHighlights(ctx,ms){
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
