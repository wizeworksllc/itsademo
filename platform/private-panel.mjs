import { decode } from './private-channel.mjs'

const $=name=>document.getElementById('private-'+name)
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))

export async function privatePanel(post,job,session,site,provider,manageResources=false) {
  const panel=$('panel'),canvas=$('screen'),text=$('text'),hint=$('hint'),view=$('view')
  const path='jobs/'+job.id+'/'
  const events=new AbortController(),queue=[]
  const on=(el,type,handler)=>el.addEventListener(type,handler,{signal:events.signal})
  let channel,after=0,ready=null,waiting=0,starting=false,complete=false,epoch
  let blocked=[],review
  const hide=()=>{
    canvas.hidden=true
    canvas.width=0
    text.value=''
    $('location').hidden=$('popup').hidden=true
    $('blocked').hidden=true
    $('controls').hidden=$('check').hidden=$('back').hidden=$('resume').hidden=true
    view.classList.remove('zoomed')
    $('zoom').textContent='Zoom in'
    $('time').textContent=''
  }
  hide()
  $('status').textContent='Capture off'
  $('site').textContent=provider?'Recording site · '+site:site
  const opening='Opening a fresh cloud browser…'
  hint.textContent=opening
  panel.showModal()
  on($('cancel'),'click',()=>panel.close())
  on($('blocked'),'click',()=>{review=blocked;panel.close()})
  on(window,'pagehide',()=>{hide();panel.close()})
  const send=action=>{
    if (!after || waiting || starting || queue.length>=32) return
    if (ready && !['resume','back'].includes(action.type)) return
    queue.push({...action,epoch})
    if (['home','check','back','resume','text'].includes(action.type)) {
      waiting=-1
      $('home').disabled=$('check').disabled=$('resume').disabled=$('back').disabled=$('send').disabled=true
      hint.textContent='Waiting for the cloud browser…'
    }
  }
  on(canvas,'click',event=>{
    const rect=canvas.getBoundingClientRect()
    send({type:'click',x:Math.floor((event.clientX-rect.left)*canvas.width/rect.width),
      y:Math.floor((event.clientY-rect.top)*canvas.height/rect.height)})
  })
  on($('zoom'),'click',()=>{
    $('zoom').textContent=view.classList.toggle('zoomed')?'Fit screen':'Zoom in'
  })
  for (const el of panel.querySelectorAll('[data-key]')) on(el,'click',()=>send({type:'key',key:el.dataset.key}))
  for (const el of panel.querySelectorAll('[data-scroll]')) on(el,'click',()=>send({type:'scroll',direction:Number(el.dataset.scroll)}))
  on($('send'),'click',()=>{
    if (text.value) send({type:'text',value:text.value})
    text.value=''
  })
  on(text,'keydown',event=>{if (event.key==='Enter') $('send').click()})
  on($('check'),'click',()=>{text.value='';send({type:'check'})})
  on($('home'),'click',()=>{text.value='';send({type:'home'})})
  on($('back'),'click',()=>send({type:'back'}))
  on($('popup'),'click',()=>send({type:'closePopup'}))
  on($('resume'),'click',()=>{
    send({type:'resume',token:ready})
    starting=true
    hide()
    $('status').textContent='Starting'
    hint.textContent='Keep this tab open until recording starts.'
  })
  try {
    while (panel.open) {
      const input=queue.length?await channel.seal(queue.splice(0)):undefined
      if (input && waiting===-1) waiting=input.seq
      const response=await post(path+'control',{after,input})
      if (!panel.open) break
      if (response.state==='queued') {
        if (hint.textContent===opening)
          hint.textContent='Waiting for a cloud browser. Keep this tab open and your screen awake. Your sign-in timer hasn’t started. Choose Cancel to leave the queue.'
        await wait(1000)
        continue
      }
      if (!after && !response.screen && hint.textContent!==opening) hint.textContent=opening
      if (response.state!=='preparing') {
        complete=true
        if (!['recording','rendering','uploading','completed'].includes(response.state)) throw Error()
        return
      }
      if (!starting && response.screen) {
        channel??=await session.connect(response.key,job.revision,'input')
        const frame=await channel.open(response.screen)
        after=response.screen.seq
        const image=await createImageBitmap(new Blob([decode(frame.jpeg)],{type:'image/jpeg'}))
        try {
          if (!panel.open) break
          if (starting) continue
          canvas.width=image.width
          canvas.height=image.height
          canvas.getContext('2d').drawImage(image,0,0)
          canvas.hidden=false
        } finally {image.close()}
        if (epoch!==frame.epoch) text.value=''
        epoch=frame.epoch
        const atProvider=!!provider && frame.origin===provider
        const canCheck=frame.origin===site && !frame.popup
        $('location').hidden=!provider
        $('location').textContent=(frame.popup?'Sign-in window · ':'Current site · ')+frame.origin
        $('popup').hidden=!frame.popup
        blocked=frame.blocked??[]
        $('blocked').hidden=!manageResources || !blocked.length || !!frame.ready
        $('blocked').textContent='Stop and review blocked sites ('+blocked.length+')'
        text.parentElement.hidden=!!provider && !atProvider
        $('time').textContent=Math.floor(frame.seconds/60)+':'+String(frame.seconds%60).padStart(2,'0')
        if (waiting===0 || (waiting>0 && frame.ack>=waiting)) {
          waiting=0
          $('home').disabled=$('check').disabled=$('resume').disabled=$('back').disabled=$('send').disabled=false
          $('home').hidden=!frame.home
          ready=frame.ready
          $('controls').hidden=!!ready
          $('check').hidden=!!ready || !canCheck
          $('back').hidden=$('resume').hidden=!ready
          $('title').textContent=ready?'Review the first screen':manageResources && !provider?'Private preview':'Private sign-in'
          hint.textContent=ready?'Check for personal details. Your workspace can review the video and report.':
            frame.notice || (atProvider?'Verify the Microsoft address before sending text. Complete sign-in to return to the app.':
              frame.popup?'Finish in the sign-in window. Close it when the app confirms you’re signed in.':
              provider?'Choose Microsoft in the app. Once you return, check the start page.':
              manageResources?'Check for missing content. If you need to sign in, tap a field and send text. Choose Check start page when ready.':
              'Tap a field, then send text. After signing in, check the start page to preview the first screen.')
        }
      }
      await wait(220)
    }
  } finally {
    events.abort()
    queue.length=0
    hide()
    $('title').textContent='Private sign-in'
    panel.close()
    if (!complete) await post(path+'cancel').catch(()=>{})
  }
  return review
}
