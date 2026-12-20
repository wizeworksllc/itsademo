import {$,esc,ic} from './desk-ui.mjs'

// A manual take is one silent clip. It never grants access to the target DOM,
// uses the microphone, runs a scenario or sends frames to Workspace.
function recorderType(){
 if(!navigator.mediaDevices?.getDisplayMedia||!window.MediaRecorder?.isTypeSupported)return
 return ['video/mp4;codecs=avc1.42001f','video/mp4;codecs=avc1'].find(t=>MediaRecorder.isTypeSupported(t))
}

export function manualWebsite({url,seconds},reason){
 const box=$('#prompt'),type=recorderType(),site=new URL(url)
 const duration=seconds+(seconds===1?' second':' seconds')
 if(box.open||!['https:','http:'].includes(site.protocol)||site.username||site.password)return
 box.innerHTML=`<div class="websiteTake">
  <h2 id="question">Record on this device</h2>
  <div class="websiteSummary">${ic('screen')}<div><strong>${esc(site.host)}</strong><small>Scenario saved · Private video</small></div></div>
  <div data-prepare>
   ${reason?`<p>${esc(reason)}</p>`:''}
   <ol>
    <li><a href="${esc(site.href)}" target="_blank" rel="noopener noreferrer">Open website ${ic('northeast')}</a> and sign in if needed. Hide private information.</li>
    ${type?`<li>Return here and share only the website tab. Check the preview before recording.</li>
    <li>Record for up to ${duration} without audio. Review the video before uploading.</li>`:
    `<li>Use your device’s screen recorder to film the walkthrough. Stop before entering private information.</li>
    <li>Trim anything sensitive, then return here to upload the MP4 or MOV.</li>`}
   </ol>
   ${type?'<button class="primary" data-share>Choose website tab</button>':''}
   <button data-file class="${type?'':'primary'}">${ic('upload')} Upload a recording</button>
  </div>
  <div data-live hidden>
   <button type="button" data-zoom aria-pressed="false">Enlarge preview</button>
   <div class="inspectTab" tabindex="0" aria-label="Tab preview">
   <video muted playsinline autoplay aria-label="Live preview of selected tab"></video></div>
   <p>Check that this is the right tab. Everything shown in it while recording will be visible in the video.</p>
   <button class="primary" data-record>${ic('circle')} Record ${duration}</button>
  </div>
  <small role="status" aria-live="polite"></small>
  <footer><button data-cancel>Cancel</button><button data-change-tab hidden>Change tab</button><button data-retry>${reason?'Check again':'Back to cloud'}</button></footer>
 </div>`
 const el=key=>box.querySelector('[data-'+key+']')
 const status=box.querySelector('[role=status]'),preview=box.querySelector('video')
 const prepare=el('prepare'),live=el('live'),share=el('share'),record=el('record')
 return new Promise(resolve=>{
  let stream,recorder,result,closed=false,timer,ticker,previewTimeout
  const zoom=el('zoom'),view=preview.parentElement
  function magnify(on){
   view.classList.toggle('zoomed',on)
   zoom.textContent=on?'Fit preview':'Enlarge preview'
   zoom.setAttribute('aria-pressed',String(on))
   if(on)view.focus()
  }
  zoom.onclick=()=>magnify(!view.classList.contains('zoomed'))
  function release(){
   magnify(false)
   clearTimeout(previewTimeout)
   clearTimeout(timer)
   clearInterval(ticker)
   if(recorder&&recorder.state!=='inactive')recorder.stop()
   recorder=null
   stream?.getTracks().forEach(t=>t.stop())
   stream=null
   preview.srcObject=null
  }
  function close(value){
   if(closed)return
   closed=true
   result=value
   release()
   box.close()
  }
  function reset(message){
   release()
   live.hidden=el('change-tab').hidden=true
   prepare.hidden=el('retry').hidden=false
   share.disabled=false
   record.textContent='Record '+duration
   record.disabled=false
   el('cancel').textContent='Cancel'
   status.textContent=message
   share.focus()
  }
  const abandon=()=>close()
  window.addEventListener('pagehide',abandon)
  box.oncancel=e=>{e.preventDefault();close()}
  box.onclose=()=>{
   closed=true
   release()
   window.removeEventListener('pagehide',abandon)
   box.oncancel=box.onclose=null
   box.replaceChildren()
   resolve(result)
  }
  el('cancel').onclick=abandon
  el('file').onclick=()=>close('file')
  el('retry').onclick=()=>close('retry')
  el('change-tab').onclick=()=>{
   if(closed||recorder||!stream)return
   reset('')
   share.click()
  }
  if(share)share.onclick=async()=>{
   share.disabled=true
   status.textContent='Waiting for you to choose a tab…'
   try{
    const selected=await navigator.mediaDevices.getDisplayMedia({
     video:{displaySurface:'browser',width:{max:1920},height:{max:1080},frameRate:{max:30}},
     audio:false,selfBrowserSurface:'exclude',surfaceSwitching:'exclude',monitorTypeSurfaces:'exclude'
    })
    if(closed){selected.getTracks().forEach(t=>t.stop());return}
    stream=selected
    const [track]=stream.getVideoTracks()
    if(track?.getSettings().displaySurface!=='browser'||stream.getTracks().length!==1)
     return reset('Only a browser tab can be recorded. Choose a tab instead of a screen or window, or upload a video.')
    track.onended=()=>{
     if(stream!==selected)return
     if(recorder)stop()
     else reset('Sharing stopped. No video was recorded.')
    }
    // Static tabs can drop to one frame a second. Keep the final hold in the MP4.
    // Minimums may only be requested after the user has chosen a surface.
    if(track.applyConstraints){
     await track.applyConstraints({...track.getConstraints(),frameRate:{min:15,max:30}}).catch(()=>{})
     if(stream!==selected)return
    }
    preview.srcObject=stream
    prepare.hidden=el('retry').hidden=true
    live.hidden=el('change-tab').hidden=false
    record.disabled=true
    status.textContent='Preview only. Recording is off.'
    previewTimeout=setTimeout(()=>reset('Preview timed out. Choose the tab again when ready.'),120000)
    await preview.play().catch(error=>{if(stream===selected)throw error})
    if(stream!==selected)return
    if(Math.min(preview.videoWidth,preview.videoHeight)<180)return reset('Make the website tab larger, then choose it again.')
    record.disabled=false
    record.focus()
   }catch{
    if(!closed)reset('No tab was shared. Try again or upload a screen recording.')
   }
  }
  function stop(){
   if(!recorder)return
   clearInterval(ticker)
   clearTimeout(timer)
   record.disabled=true
   status.textContent='Preparing your video…'
   if(recorder.state!=='inactive')recorder.stop()
   stream?.getTracks().forEach(t=>t.stop())
  }
  record.onclick=()=>{
   if(recorder)return stop()
   if(!stream?.active)return reset('Choose the website tab again.')
   clearTimeout(previewTimeout)
   try{
    const chunks=[]
    const active=recorder=new MediaRecorder(stream,{mimeType:type,videoBitsPerSecond:5000000})
    let bytes=0
    active.ondataavailable=event=>{
     if(active!==recorder||!event.data.size)return
     bytes+=event.data.size
     if(bytes>256*1024*1024)return reset('The video is too large. Try a shorter recording.')
     chunks.push(event.data)
    }
    active.onerror=()=>{if(active===recorder)reset('Recording failed. Try again or upload a video.')}
    active.onstop=()=>{
     if(active!==recorder)return
     if(!bytes)return reset('No video was captured. Try again.')
     close(new File(chunks,'website.mp4',{type:'video/mp4'}))
    }
    active.start(1000)
    el('change-tab').hidden=true
    el('cancel').textContent='Discard'
    status.textContent='Recording the selected tab. No audio.'
    const end=performance.now()+seconds*1000
    const update=()=>{record.textContent='Stop recording · '+Math.max(0,Math.ceil((end-performance.now())/1000))+'s'}
    update()
    ticker=setInterval(update,250)
    timer=setTimeout(stop,seconds*1000)
   }catch{reset('This browser couldn’t record the tab. Try uploading a screen recording.')}
  }
  box.showModal()
 })
}
