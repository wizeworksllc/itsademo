import {demoBrand} from './desk-tools.mjs'
import {esc,options} from './desk-ui.mjs'
import {fingerprint} from './evidence.mjs'

// Native screen recordings have no DOM events. Send the reviewed file through
// the same private, chunked upload pipeline without fabricating a timeline.
export function uploadScreen({space,items,item,createProject,recorded,api}){
 const box=document.querySelector('#prompt')
 if(box.open)return
 box.innerHTML=`<form>
  ${recorded?`<h2 id="question">Review your recording</h2>
  <p><strong>${esc(item.name)}</strong> · Silent video</p>
  <small>Sharing has stopped. This video stays on this device until you approve the upload.</small>
  <input type="hidden" name="scenario" value="${esc(item.id)}">`:`<h2 id="question">Upload screen recording</h2>
  <p>Use your device’s screen recorder. Stop before entering private information and trim notifications or sign-in screens before choosing a file.</p>
  ${createProject?'<label>New demo name<input name="title" required aria-describedby="demo-name-hint" placeholder="Product walkthrough"></label><small id="demo-name-hint" role="status">Up to 60 characters.</small>':
   `<label>Save under scenario<select name="scenario" required>${options([['','Choose a scenario'],...items.map(i=>[i.id,i.name])],item?.id||'')}</select></label>`}
  <label>Screen recording<input type="file" name="movie" accept="video/mp4,video/quicktime,.mp4,.mov" required></label>
  <small>MP4 or MOV · H.264 or HEVC · up to 4K, 10 minutes and 256 MiB</small>`}
  <video controls playsinline hidden aria-label="Review selected recording"></video>
  <small data-video-meta hidden></small>
  <label class="check" id="upload-review"><input name="approve" type="checkbox" required>${recorded?'I reviewed this video and approve a private upload.':'I reviewed the entire file, including audio, and approve a private upload.'}</label>
  <small>Workspace receives the original and saves a silent, watermarked video. There are no automatic steps. Keep this tab open during upload.</small>
  <div role="status"></div>
  <footer><button type="button">${recorded?'Discard':'Cancel'}</button><button class="primary">Upload privately</button></footer>
 </form>`
 const form=box.querySelector('form'),video=form.querySelector('video'),status=form.querySelector('[role=status]')
 const meta=form.querySelector('[data-video-meta]')
 video.onloadedmetadata=()=>{
  if(!url||video.currentSrc!==url)return
  const duration=Number.isFinite(video.duration)?' · '+video.duration.toFixed(1)+' s':''
  meta.textContent=video.videoWidth+' × '+video.videoHeight+duration+' · '+((movie?.files[0]||recorded).size/1048576).toFixed(2)+' MiB'
  meta.hidden=false
 }
 const {movie,scenario,approve,title}=form.elements
 const destination=title||scenario
 if(title)title.oninput=()=>{
  const length=title.value.trim().length
  const error=length>60?'Shorten the name to 60 characters or fewer.':!length?'Enter a demo name.':''
  title.setCustomValidity(error)
  title.setAttribute('aria-invalid',String(!!error))
  box.querySelector('#demo-name-hint').textContent=error||'Up to 60 characters.'
 }
 let created
 const cancel=form.querySelector('footer button'),submit=form.querySelector('.primary')
 let url,request,checksum,job,busy=false,stopped=false,success=false
 const reset=()=>{request=crypto.randomUUID();job=null;approve.checked=false}
 destination.onchange=reset
 const brand=createProject?demoBrand(form,form.querySelector('#demo-name-hint'),api,{onChange:reset}):null
 function previewFile(file){
  reset()
  checksum=null
  meta.hidden=true
  URL.revokeObjectURL(url)
  video.hidden=true
  status.textContent=''
  movie?.setCustomValidity('')
  if(!file)return
  if(file.size>256*1024**2||file.size<9||!/\.(mp4|mov)$/i.test(file.name)){
   status.textContent='Choose an MP4 or MOV up to 256 MiB.'
   movie?.setCustomValidity(status.textContent)
   if(recorded)approve.disabled=submit.disabled=true
   return
  }
  video.src=url=URL.createObjectURL(file)
  video.hidden=false
 }
 video.onerror=()=>{
  status.textContent=recorded?'The video could not be previewed. Discard it and try again.':'Preview unavailable. Review the recording on your device before uploading.'
  if(recorded)approve.disabled=submit.disabled=true
 }
 if(recorded){
  approve.disabled=true
  video.onloadeddata=()=>{approve.disabled=false}
  previewFile(recorded)
 }else{
  const jump=document.createElement('button')
  jump.type='button'
  jump.hidden=true
  jump.textContent='Go to upload approval ↓'
  jump.onclick=()=>{
   approve.focus({preventScroll:true})
   approve.closest('label').scrollIntoView({block:'center'})
  }
  video.before(jump)
  movie.onchange=()=>{previewFile(movie.files[0]);jump.hidden=video.hidden}
 }
 function setBusy(value){
  busy=destination.disabled=approve.disabled=submit.disabled=value
  if(movie)movie.disabled=value
  brand?.lock(value||!!created)
  if(!value)cancel.disabled=false
 }
 return new Promise(resolve=>{
  cancel.onclick=()=>{if(busy){stopped=true;status.textContent='Stopping upload…'}else box.close()}
  box.oncancel=e=>{if(busy){e.preventDefault();cancel.click()}}
  box.onclose=()=>{
   video.pause()
   URL.revokeObjectURL(url)
   box.oncancel=box.onclose=null
   box.replaceChildren()
   resolve(success)
  }
  form.onsubmit=async e=>{
   e.preventDefault()
   if(busy||!approve.checked)return
   if(video.duration>600){status.textContent='Trim the video to ten minutes or less.';return}
   const file=recorded||movie.files[0]
   let project=scenario?.value
   const post=async(action,body,index)=>{
    const binary=action==='part'
    const headers={'X-Itsademo':'preview','X-Workspace':space,'X-Project':project,
     'Content-Type':binary?'application/octet-stream':'application/json'}
    if(job)headers['X-Tab-Job']=job
    if(binary)headers['X-Tab-Part']=String(index)
    const response=await fetch('/v1/tab-video/'+action,{method:'POST',headers,redirect:'error',
     body:binary?body:JSON.stringify(body),signal:AbortSignal.timeout(60000)})
    const data=await response.json()
    if(!response.ok)throw Error(data.error||'Upload failed. Try again.')
    return data
   }
   setBusy(true)
   stopped=false
   video.pause()
   try{
    status.textContent='Checking file…'
    checksum??=await fingerprint(await file.arrayBuffer())
    if(stopped)return box.close()
    if(createProject){
     created??=await createProject(title.value.trim(),form.elements.brandId.value)
     title.readOnly=true
     project=created.project
     if(stopped)return box.close()
    }
    const version=created?.version??items.find(x=>x.id===project).version
    const result=await post('begin',{screen:true,checksum,request,version,bytes:file.size})
    job=result.id
    if(!result.queued){
     const size=result.blockSize
     for(let i=result.next;!stopped&&i*size<file.size;i++){
      status.textContent='Uploading · '+Math.floor(100*i*size/file.size)+'%'
      await post('part',file.slice(i*size,(i+1)*size),i)
     }
     if(stopped){await post('cancel',{});box.close();return}
     cancel.disabled=true
     status.textContent='Preparing private video…'
     await post('finish',{})
    }
    success={id:job,project}
    box.close()
   }catch(error){
    status.textContent=error.message
    submit.textContent='Retry upload'
   }finally{
    setBusy(false)
   }
  }
  box.showModal()
 })
}
