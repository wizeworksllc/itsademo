// Show the pixels hidden by the local badge without offering a second download.
function previewCorner(movie){
  const details=document.querySelector('#corner'),canvas=details.querySelector('canvas')
  const player=document.querySelector('video'),clip=document.createElement('video')
  const ctx=canvas.getContext('2d')
  function update(){
    if(details.open&&clip.readyState>=1&&!clip.seeking)clip.currentTime=player.currentTime
  }
  clip.onloadedmetadata=()=>{
    canvas.width=Math.ceil(clip.videoWidth/6)
    canvas.height=Math.ceil(clip.videoHeight/8)
    update()
  }
  clip.onseeked=()=>{
    const {width,height}=canvas
    ctx.drawImage(clip,clip.videoWidth-width,clip.videoHeight-height,width,height,0,0,width,height)
  }
  details.ontoggle=()=>{
    if(details.open){
      clip.src=URL.createObjectURL(movie)
      player.addEventListener('timeupdate',update)
    }else{
      player.removeEventListener('timeupdate',update)
      URL.revokeObjectURL(clip.src)
      clip.removeAttribute('src')
      clip.load()
      ctx.clearRect(0,0,canvas.width,canvas.height)
    }
  }
}

// Approval comes from the trusted record dialog or the review form. Use the pinned
// Workspace document rather than a host permission, access token or cookie API.
function reportTake(cloud,phase,issue){
  if(!cloud?.ticket)return
  chrome.tabs.sendMessage(cloud.studio,{channel:'tab-upload',id:cloud.link,action:'progress',ticket:cloud.ticket,
    workspace:cloud.workspace,project:cloud.project,data:{phase,issue}},
    {documentId:cloud.document}).catch(()=>{})
}
function offerUpload(cloud,movie){
  previewCorner(movie)
  const $=id=>document.getElementById(id)
  const form=$('cloud').querySelector('form')
  $('cloud').hidden=false
  $('destination').textContent=cloud.workspaceName+' / '+cloud.name+' · v'+cloud.version
  for(const field of form.querySelectorAll('[name]'))field.checked=!!cloud[field.name]
  if(!cloud.hasLines){
    form.elements.captions.checked=false
    form.elements.captions.disabled=true
  }
  let request=crypto.randomUUID(),digest,signature
  const progress=t=>{$('progress').textContent=t}
  async function transfer(automatic){
    if($('send').disabled)return
    const settings=Object.fromEntries([...form.querySelectorAll('[name]')].map(f=>[f.name,f.checked]))
    if(signature&&signature!==JSON.stringify(settings))request=crypto.randomUUID()
    signature=JSON.stringify(settings)
    $('send').disabled=$('discard').disabled=form.querySelector('fieldset').disabled=true
    $('cancel').hidden=false
    let job,stopped=false
    const lost=()=>Error('Keep the original Workspace tab open and linked. Check the queue before retrying.')
    const send=async(action,data)=>{
      const response=await chrome.runtime.sendMessage({channel:'tab-upload',id:cloud.link,action,job,data,ticket:cloud.ticket,
        workspace:cloud.workspace,project:cloud.project}).catch(()=>null)
      if(!response)throw lost()
      if(response.error)throw Error(response.error)
      return response
    }
    $('cancel').onclick=()=>{stopped=true;progress('Cancelling upload…')}
    try{
      reportTake(cloud,'uploading')
      progress('Checking the video…')
      digest??=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await movie.arrayBuffer())),b=>b.toString(16).padStart(2,'0')).join('')
      if(stopped){reportTake(cloud,'cancelled');return progress('Upload cancelled.')}
      const result=await send('begin',{request,ticket:cloud.ticket,bytes:movie.size,checksum:digest,version:cloud.version,marks:cloud.marks,settings,
        ...(automatic&&cloud.device?{device:cloud.device}:{})})
      job=result.id
      if(!result.queued){
        const size=result.blockSize
        for(let i=result.next;i*size<movie.size&&!stopped;i++){
          progress('Uploading '+Math.floor(100*i*size/movie.size)+'%')
          const bytes=new Uint8Array(await movie.slice(i*size,(i+1)*size).arrayBuffer())
          let raw=''
          for(let j=0;j<bytes.length;j+=16384)raw+=String.fromCharCode(...bytes.subarray(j,j+16384))
          await send('part',{index:i,chunk:btoa(raw)})
        }
        $('cancel').hidden=true
        if(stopped){
          await send('cancel',{})
          request=crypto.randomUUID()
          return progress('Upload cancelled. Your local video is still available.')
        }
        progress('Submitting to Workspace…')
        await send('finish',{})
      }
      form.hidden=true
      $('discard').textContent='Close local copy'
      document.querySelector('#cloud h2').textContent='Sent to Workspace'
      const note=document.querySelector('main > p')
      note.textContent='Uploaded privately. Follow progress in Workspace and edit this take when it’s ready. Your local download stays here.'
      progress('Submitted for private rendering.')
      $('return').hidden=false
      $('return').onclick=async event=>{
        if(!event.isTrusted)return
        try{
          if(!(await send('return',{})).ok)throw lost()
          document.querySelector('video').pause()
        }catch{
          note.textContent='The original tab is no longer linked. Open the scenario in Workspace and choose Videos to find this recording.'
        }
      }
    }catch(e){
      reportTake(cloud,'failed',/storage|size/i.test(e.message)?'storage':'upload')
      progress(e.message+' You can still download your local video.')
    }finally{
      $('cancel').hidden=true
      $('send').disabled=$('discard').disabled=form.querySelector('fieldset').disabled=false
    }
  }
  form.onsubmit=event=>{
    event.preventDefault()
    if(event.isTrusted&&$('consent').checked)void transfer(false)
  }
  if(cloud.automatic===true)void transfer(true)
  else reportTake(cloud,'reviewing')
}
