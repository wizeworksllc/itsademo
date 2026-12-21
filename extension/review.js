// Only this extension page holds video bytes. Each sign-in releases the
// source track. A fixed-size canvas keeps one movie across camera restarts.
const port=chrome.runtime.connect({name:'movie:'+location.hash.slice(1)})
const signInTab=document.getElementById('sign-in-tab')
signInTab.onclick=()=>port.postMessage({op:'focus-private'})
const title=document.querySelector('h1'),hint=document.querySelector('p')
const elapsed=document.querySelector('#elapsed')
let activeSince,activeMs=0
function updateTimer(){
  const seconds=Math.floor((activeMs+performance.now()-activeSince)/1000)
  const label='Capture time · '+Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')
  if(elapsed.textContent!==label)elapsed.textContent=label
}
let badge
let stream,local,source,reader,tick,lastPing=Date.now(),finished=false
const type=['video/mp4;codecs=avc1.42001f','video/mp4;codecs=avc1','video/webm;codecs=vp9'].find(t=>MediaRecorder.isTypeSupported(t))
function release(){
  clearInterval(tick)
  if(activeSince!==undefined){
    activeMs+=performance.now()-activeSince
    activeSince=undefined
    elapsed.hidden=true
  }
  stream?.getTracks().forEach(t=>t.stop())
  stream=null
  reader?.cancel().catch(()=>{})
  reader=null
}

// Separate the downloadable video from the optional upload. A mark on the
// upload would move during zooms and appear twice inside a branded frame.
function createOutput(width,height,marked){
  const canvas=document.createElement('canvas')
  canvas.width=width
  canvas.height=height
  const ctx=canvas.getContext('2d',{alpha:false})
  const scale=Math.min(width/1920,height/1080)
  const margin=2*Math.round(12*scale)
  const output=canvas.captureStream(0)
  const sink=output.getVideoTracks()[0]
  let recorder
  try{recorder=new MediaRecorder(output,{mimeType:type,videoBitsPerSecond:5000000})}
  catch(error){sink.stop();throw error}
  const chunks=[]
  let bytes=0
  function close(){
    if(recorder.state!=='inactive')recorder.stop()
    sink.stop()
    chunks.length=0
  }
  function fail(){
    if(marked)return discard()
    // If a second encoder isn't available, keep the local video usable.
    source=null
    close()
  }
  recorder.onerror=fail
  recorder.ondataavailable=e=>{
    if(finished||!e.data.size||sink.readyState==='ended')return
    bytes+=e.data.size
    if(bytes>256*1024*1024)return fail()
    chunks.push(e.data)
  }
  return {
    width,height,close,
    draw(frame){
      // Chrome can center the tab in a padded stream. Trim without stretching.
      const fit=Math.max(width/frame.displayWidth,height/frame.displayHeight)
      const fw=frame.displayWidth*fit,fh=frame.displayHeight*fit
      ctx.drawImage(frame,(width-fw)/2,(height-fh)/2,fw,fh)
      if(marked)ctx.drawImage(badge,width-badge.width-margin,height-badge.height-margin)
      sink.requestFrame()
    },
    start(){
      if(recorder.state==='paused')recorder.resume()
      else recorder.start(1000)
      sink.requestFrame()
    },
    pause(){if(recorder.state==='recording')recorder.pause()},
    repeat(){
      // requestFrame alone cannot capture a clean canvas. Repaint one opaque
      // pixel unchanged so even the last hold has real presentation timestamps.
      if(recorder.state!=='recording')return
      ctx.drawImage(canvas,0,0,1,1,0,0,1,1)
      sink.requestFrame()
    },
    async finish(){
      if(recorder.state==='inactive')return
      await new Promise(resolve=>{recorder.onstop=resolve;recorder.stop()})
      sink.stop()
      if(!chunks.length||finished)return
      const movie=new Blob(chunks,{type:type.split(';')[0]})
      chunks.length=0
      return movie
    }
  }
}
function discard(){
  if(finished)return
  finished=true
  release()
  badge?.close()
  local?.close()
  source?.close()
  port.disconnect()
  window.close()
}
port.onDisconnect.addListener(discard)
const watch=setInterval(()=>{if(Date.now()-lastPing>15000)discard()},2000)
function draw(frame){
  try{
    local.draw(frame)
    source?.draw(frame)
  }finally{frame.close()}
}
async function frames(input){
  while(reader===input){
    const {value}=await input.read()
    if(reader!==input){value?.close();return}
    if(!value)throw Error()
    draw(value)
  }
}
async function prepare({width,height},cloud){
  if(!type||local||finished)throw Error()
  const scale=Math.min(1,1920/width,1080/height)
  const w=Math.max(2,Math.round(width*scale/2)*2)
  const h=Math.max(2,Math.round(height*scale/2)*2)
  // Decode the packaged 4x artwork independently of hidden-tab image painting.
  // Resize just once, including when resuming after a private sign-in.
  const response=await fetch(chrome.runtime.getURL('watermark.png'))
  if(!response.ok)throw Error()
  const unit=Math.min(w/1920,h/1080)
  const bitmap=await createImageBitmap(await response.blob(),{
    resizeWidth:2*Math.max(1,Math.round(128*unit)),
    resizeHeight:2*Math.max(1,Math.round(39*unit)),resizeQuality:'high'
  })
  if(finished){bitmap.close();return}
  badge=bitmap
  port.postMessage({op:'startup',stage:'output'})
  local=createOutput(w,h,true)
  if(cloud&&type.startsWith('video/mp4')){
    try{source=createOutput(w,h,false)}catch{source=null}
  }
}
async function start(id){
  signInTab.hidden=true
  if(!local||stream||finished)throw Error()
  const media=await navigator.mediaDevices.getUserMedia({audio:false,video:{mandatory:{
    chromeMediaSource:'tab',chromeMediaSourceId:id,maxFrameRate:30,maxWidth:local.width,maxHeight:local.height
  }}})
  if(finished){media.getTracks().forEach(t=>t.stop());return}
  stream=media
  const [track]=media.getVideoTracks()
  track.onended=()=>{if(stream===media)discard()}
  // The review page runs in the background, where timers can be throttled.
  // Ask Chrome for regular frames directly from the linked tab as well.
  // A frame rate preference must never block delivery of the first frame.
  port.postMessage({op:'startup',stage:'frame'})
  reader=new MediaStreamTrackProcessor({track}).readable.getReader()
  void track.applyConstraints({frameRate:{min:15,max:30}}).catch(()=>{})
  const {value}=await reader.read()
  if(finished||stream!==media){value?.close();return}
  if(!value)throw Error()
  port.postMessage({op:'startup',stage:'encoder'})
  draw(value)
  local.start()
  try{source?.start()}catch{source?.close();source=null}
  // Include still portions even on static websites.
  activeSince=performance.now()
  updateTimer()
  elapsed.hidden=false
  tick=setInterval(()=>{local.repeat();source?.repeat();updateTimer()},125)
  frames(reader).catch(discard)
  title.textContent='Recording the linked tab'
  hint.textContent='Recording is in progress. Keep this tab open. Review the video here when playback finishes. To stop and discard, open the extension on the application tab.'
}
async function review(cloud){
  signInTab.hidden=true
  if(!local||finished)throw Error()
  release()
  const [movie,upload]=await Promise.all([local.finish(),source?.finish()])
  if(!movie||finished)throw Error()
  badge.close()
  local=source=null
  const mp4=movie.type==='video/mp4'
  const url=URL.createObjectURL(movie)
  const player=document.querySelector('video'),download=document.querySelector('#download')
  player.src=url
  player.hidden=false
  title.textContent='Review your recording'
  hint.textContent='Only on this device. Downloads include the ItsaDemo watermark. Check for private details before sharing.'
  document.querySelector('footer').hidden=false
  download.textContent=mp4?'Download MP4':'Download WebM'
  download.href=url
  if(cloud&&!upload)reportTake(cloud,'local_only','format')
  if(cloud&&upload){
    offerUpload(cloud,upload)
    const link=document.querySelector('#jump-cloud')
    link.hidden=document.querySelector('#cloud').hidden
    const jump=el=>{el.focus({preventScroll:true});el.scrollIntoView({block:'start'})}
    link.onclick=()=>jump(document.querySelector('#cloud h2'))
    document.querySelector('#jump-video').onclick=()=>jump(player)
  }
  else if(cloud&&mp4)hint.textContent+=' Workspace rendering was unavailable for this take. Download your copy before closing this tab.'
  else hint.textContent+=' Save the scenario first and use an MP4-capable browser for cloud rendering.'
  download.download='ItsaDemo-'+new Date().toISOString().replace(/[:.]/g,'-')+(mp4?'.mp4':'.webm')
  document.querySelector('#discard').onclick=()=>{
    const submitted=!document.querySelector('#return').hidden
    if(confirm(submitted?'Close the local copy? Your Workspace video and any downloads will stay available.':'Discard this recording? Any downloaded copy will stay on your device.')){
      if(!submitted)reportTake(cloud,'cancelled')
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
    if(op==='prepare')await prepare(viewport,cloud)
    else if(op==='start')await start(id)
    else if(op==='private'){
      release()
      local?.pause()
      source?.pause()
      title.textContent='Capture off'
      signInTab.hidden=false
      hint.textContent='Sign in on the application tab. Open the extension there to continue.'
    }else if(op==='finish')await review(cloud)
    else return discard()
    port.postMessage({op})
  }catch{
    if((op==='prepare'||op==='start')&&!finished){
      try{port.postMessage({op:'startup-error'})}catch{}
    }
    discard()
  }
})
port.postMessage({op:'ready'})
