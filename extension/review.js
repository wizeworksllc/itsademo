// Only this extension page holds video bytes. Each sign-in releases the
// source track. A fixed-size canvas keeps one movie across camera restarts.
const port=chrome.runtime.connect({name:'movie:'+location.hash.slice(1)})
const title=document.querySelector('h1'),hint=document.querySelector('p')
const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{alpha:false})
const chunks=[]
let stream,output,recorder,reader,tick,lastPing=Date.now(),bytes=0,finished=false
const type=['video/mp4;codecs=avc1.42001f','video/mp4;codecs=avc1','video/webm;codecs=vp9'].find(t=>MediaRecorder.isTypeSupported(t))
function release(){
  clearInterval(tick)
  stream?.getTracks().forEach(t=>t.stop())
  stream=null
  reader?.cancel().catch(()=>{})
  reader=null
}
function discard(){
  if(finished)return
  finished=true
  release()
  if(recorder&&recorder.state!=='inactive')recorder.stop()
  output?.getTracks().forEach(t=>t.stop())
  chunks.length=0
  port.disconnect()
  window.close()
}
port.onDisconnect.addListener(discard)
const watch=setInterval(()=>{if(Date.now()-lastPing>15000)discard()},2000)
function draw(frame){
  // Chrome may center the tab in a padded stream. Use the same viewport
  // as the normalized step coordinates, trimming padding without stretching.
  const scale=Math.max(canvas.width/frame.displayWidth,canvas.height/frame.displayHeight)
  const w=frame.displayWidth*scale,h=frame.displayHeight*scale
  ctx.fillRect(0,0,canvas.width,canvas.height)
  ctx.drawImage(frame,(canvas.width-w)/2,(canvas.height-h)/2,w,h)
  frame.close()
}
async function frames(source){
  while(reader===source){
    const {value}=await source.read()
    if(reader!==source){value?.close();return}
    if(!value)throw Error()
    draw(value)
  }
}
async function start(id,{width,height}){
  if(!type||stream||finished)throw Error()
  if(!output){
    const scale=Math.min(1,1920/width,1080/height)
    canvas.width=Math.max(2,Math.round(width*scale/2)*2)
    canvas.height=Math.max(2,Math.round(height*scale/2)*2)
  }
  const media=await navigator.mediaDevices.getUserMedia({audio:false,video:{mandatory:{
    chromeMediaSource:'tab',chromeMediaSourceId:id,maxFrameRate:30,maxWidth:canvas.width,maxHeight:canvas.height
  }}})
  if(finished){media.getTracks().forEach(t=>t.stop());return}
  stream=media
  const [track]=media.getVideoTracks()
  track.onended=()=>{if(stream===media)discard()}
  reader=new MediaStreamTrackProcessor({track}).readable.getReader()
  const {value}=await reader.read()
  if(!value||finished)throw Error()
  draw(value)
  if(!recorder){
    output=canvas.captureStream(30)
    recorder=new MediaRecorder(output,{mimeType:type,videoBitsPerSecond:5000000})
    recorder.onerror=discard
    recorder.ondataavailable=e=>{
      if(finished||!e.data.size)return
      bytes+=e.data.size
      if(bytes>256*1024*1024)return discard()
      chunks.push(e.data)
    }
    recorder.start(1000)
  }else recorder.resume()
  const [sink]=output.getVideoTracks()
  // Include still portions of the walkthrough even on a static website.
  tick=setInterval(()=>sink.requestFrame(),125)
  sink.requestFrame()
  frames(reader).catch(discard)
  title.textContent='Recording the linked tab'
  hint.textContent='Use the extension on the application tab to stop and discard this take.'
}
async function review(cloud){
  if(!recorder||finished)throw Error()
  release()
  await new Promise(resolve=>{recorder.onstop=resolve;recorder.stop()})
  output.getTracks().forEach(t=>t.stop())
  if(!bytes||finished)throw Error()
  const mp4=type.startsWith('video/mp4')
  const movie=new Blob(chunks,{type:mp4?'video/mp4':'video/webm'})
  const url=URL.createObjectURL(movie)
  chunks.length=0
  const player=document.querySelector('video'),download=document.querySelector('#download')
  player.src=url
  player.hidden=false
  title.textContent='Review your recording'
  hint.textContent='Only on this device. Check for private details before sharing. Download to keep a copy before closing this tab.'
  document.querySelector('footer').hidden=false
  download.textContent=mp4?'Download MP4':'Download WebM'
  download.href=url
  if(cloud&&mp4)offerUpload(cloud,movie)
  else hint.textContent+=' Save the scenario first and use an MP4-capable browser for cloud rendering.'
  download.download='ItsaDemo-'+new Date().toISOString().replace(/[:.]/g,'-')+(mp4?'.mp4':'.webm')
  document.querySelector('#discard').onclick=()=>{
    if(confirm('Discard this recording? Any downloaded copy will stay on your device.')){
      URL.revokeObjectURL(url)
      window.close()
    }
  }
  clearInterval(watch)
  finished=true
}
port.onMessage.addListener(async({op,id,cloud,viewport})=>{
  lastPing=Date.now()
  try{
    if(op==='ping')return
    if(op==='start')await start(id,viewport)
    else if(op==='private'){
      release()
      if(recorder?.state==='recording')recorder.pause()
      title.textContent='Capture off'
      hint.textContent='Sign in on the application tab. Open the extension there to continue.'
    }else if(op==='finish')await review(cloud)
    else return discard()
    port.postMessage({op})
  }catch{discard()}
})
port.postMessage({op:'ready'})
