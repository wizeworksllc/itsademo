import { decode } from './private-channel.mjs'

const $=name=>document.getElementById('private-'+name)
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))

export async function privatePanel(post,job,session,site,provider,manageResources=false,approveLive=()=>true) {
  const panel=$('panel'),canvas=$('screen'),text=$('text'),hint=$('hint'),view=$('view')
  const path='jobs/'+job.id+'/'
  const events=new AbortController(),queue=[]
  const on=(el,type,handler)=>el.addEventListener(type,handler,{signal:events.signal})
  let channel,after=0,ready=null,waiting=0,starting=false,complete=false,epoch
  const ring=$('ring'),field=$('field'),navigation=[...panel.querySelectorAll('[data-key],[data-scroll]')]
  let blocked=[],review,selected,follow=false,manualZoom=false
  const clearField=()=>{
    selected=undefined
    ring.hidden=true
    $('locate').hidden=true
    text.value=''
    text.disabled=$('send').disabled=true
    field.textContent='No field selected'
    text.placeholder='Select a field above'
  }
  function showFocus(focus,allowed) {
    const editable=allowed && focus && focus.kind!=='Control'
    const changed=selected!==focus?.id
    if (changed || !editable) clearField()
    if (!focus) return
    selected=focus.id
    const {x,y,width,height}=focus.box
    Object.assign(ring.style,{left:100*x/canvas.width+'%',top:100*y/canvas.height+'%',
      width:100*width/canvas.width+'%',height:100*height/canvas.height+'%'})
    ring.hidden=false
    $('locate').hidden=!editable
    if (editable && changed && !manualZoom && view.clientWidth<600) {
      view.classList.add('zoomed')
      $('zoom').textContent='Fit screen'
    }
    if (changed && view.classList.contains('zoomed')) centerRing()
    if (editable) {
      text.disabled=$('send').disabled=false
      field.textContent=focus.kind+' field selected'
      text.placeholder='Type here'
      if (follow) text.focus({preventScroll:true})
    }
  }
  function centerRing() {
    if (ring.hidden) return
    view.scrollLeft=ring.offsetLeft+(ring.offsetWidth-view.clientWidth)/2
    view.scrollTop=ring.offsetTop+(ring.offsetHeight-view.clientHeight)/2
  }
  // Rotation or a window resize changes the scale of the browser image.
  const viewportObserver=new ResizeObserver(()=>{
    if(view.classList.contains('zoomed')) centerRing()
  })
  viewportObserver.observe(view)
  const hide=()=>{
    canvas.hidden=true
    canvas.width=0
    clearField()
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
    if (!after || waiting || starting || queue.length>=32) return false
    if (ready && !['resume','back'].includes(action.type)) return false
    if (text.value && action.type!=='text') {
      hint.textContent='Send or clear the text before moving to another field.'
      text.focus()
      return false
    }
    queue.push({...action,epoch})
    follow=action.type==='click' || ['Tab','Shift+Tab'].includes(action.key)
    waiting=-1
    for (const el of navigation) el.disabled=true
    $('home').disabled=$('check').disabled=$('resume').disabled=$('back').disabled=$('popup').disabled=true
    clearField()
    hint.textContent=follow?'Checking the selected field…':'Waiting for the cloud browser…'
    return true
  }
  on(canvas,'click',event=>{
    const rect=canvas.getBoundingClientRect()
    send({type:'click',x:Math.floor((event.clientX-rect.left)*canvas.width/rect.width),
      y:Math.floor((event.clientY-rect.top)*canvas.height/rect.height)})
  })
  on($('locate'),'click',()=>{
    centerRing()
    view.scrollIntoView({block:'center'})
    if(!text.disabled)text.focus({preventScroll:true})
  })
  on($('zoom'),'click',()=>{
    manualZoom=true
    $('zoom').textContent=view.classList.toggle('zoomed')?'Fit screen':'Zoom in'
    centerRing()
  })
  for (const el of panel.querySelectorAll('[data-key]')) on(el,'click',()=>send({type:'key',key:el.dataset.key}))
  for (const el of panel.querySelectorAll('[data-scroll]')) on(el,'click',()=>send({type:'scroll',direction:Number(el.dataset.scroll)}))
  on($('send'),'click',()=>{
    if (text.value && selected) send({type:'text',field:selected,value:text.value})
  })
  on(text,'keydown',event=>{
    if (event.key==='Enter' && !event.isComposing) {event.preventDefault();$('send').click()}
  })
  on($('check'),'click',()=>send({type:'check'}))
  on($('home'),'click',()=>send({type:'home'}))
  on($('back'),'click',()=>send({type:'back'}))
  on($('popup'),'click',()=>send({type:'closePopup'}))
  on($('resume'),'click',()=>{
    if (!approveLive()) return
    if (!send({type:'resume',token:ready})) return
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
        if (epoch!==frame.epoch) clearField()
        epoch=frame.epoch
        const atProvider=!!provider && frame.origin===provider
        const canCheck=frame.origin===site && !frame.popup
        $('location').hidden=!provider
        $('location').textContent=(frame.popup?'Sign-in window · ':'Current site · ')+frame.origin
        $('popup').hidden=!frame.popup
        blocked=frame.blocked??[]
        $('blocked').hidden=!manageResources || !blocked.length || !!frame.ready
        $('blocked').textContent='Stop and review blocked sites ('+blocked.length+')'
        $('entry').hidden=!!provider && !atProvider
        $('time').textContent=Math.floor(frame.seconds/60)+':'+String(frame.seconds%60).padStart(2,'0')
        if (waiting===0 || (waiting>0 && frame.ack>=waiting)) {
          waiting=0
          for (const el of navigation) el.disabled=false
          $('home').disabled=$('check').disabled=$('resume').disabled=$('back').disabled=$('popup').disabled=false
          showFocus(frame.focus,!$('entry').hidden)
          follow=false
          $('home').hidden=!frame.home
          ready=frame.ready
          $('controls').hidden=!!ready
          $('check').hidden=!!ready || !canCheck
          $('back').hidden=$('resume').hidden=!ready
          $('title').textContent=ready?'Review the first screen':manageResources && !provider?'Private preview':'Private sign-in'
          if (!text.value) hint.textContent=ready?(job.visibility==='public'?
            'Public recording. Anyone with the link can watch. Check for personal details before starting.':
            'Private recording. Check for personal details. Only your workspace can review it.'):
            frame.notice || (atProvider?'Verify the Microsoft address before sending text. Complete sign-in to return to the app.':
              frame.popup?'Finish in the sign-in window. Close it when the app confirms you’re signed in.':
              provider?'Choose Microsoft in the app. Once you return, check the start page.':
              !text.disabled?'Check the highlighted field. Type below and choose Send text.':
              'Tap a field above or choose Next field. After signing in, choose Check start page.')
        }
      }
      await wait(220)
    }
  } finally {
    viewportObserver.disconnect()
    events.abort()
    queue.length=0
    hide()
    $('title').textContent='Private sign-in'
    panel.close()
    if (!complete) await post(path+'cancel').catch(()=>{})
  }
  return review
}
