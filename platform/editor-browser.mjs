import {endpoint,decode} from './private-channel.mjs'

// One command in flight. Never retry an input when delivery is uncertain.
export async function openBrowser(api,w,changed,ended) {
  const session=await endpoint()
  const job=await api('jobs',{target:'managed',live:w.live.id,request:crypto.randomUUID(),
    revision:w.revision,visibility:'private',controller:session.publicKey})
  const path='jobs/'+job.id+'/'
  const canvas=document.createElement('canvas')
  canvas.tabIndex=0
  canvas.setAttribute('aria-label','Live website. Choose an element to inspect it.')
  canvas.hidden=true
  let channel,frame,after=0,pending,closed=false,outline,initializing=false
  let resolveReady
  const ready=new Promise(resolve=>{resolveReady=resolve})
  const close=async()=>{
    if(closed)return
    closed=true
    resolveReady(false)
    canvas.width=0
    frame=null
    pending?.reject(Error('Browser closed. Check the site before repeating the action.'))
    pending=null
    await api(path+'cancel',{})
  }
  async function failed(){
    if(closed)return
    ended('Live preview ended or timed out. Check the site before retrying.')
    await close().catch(()=>{})
  }
  // Input travels independently of the outstanding screen request. Ignore
  // its HTTP response for rendering. Only an authenticated frame is an ack.
  function dispatch(action){
    const command={...Promise.withResolvers(),action}
    pending=command
    channel.seal([action]).then(async input=>{
      if(closed)return
      command.seq=input.seq
      const reply=await api(path+'control',{after,input,sendOnly:true})
      if(reply.state!=='preparing')throw Error()
    }).catch(failed)
    return command.promise
  }
  const send=(action,epoch=frame?.epoch)=>{
    if(!frame||closed||pending||epoch!==frame.epoch)throw Error('Wait for the page, then try again.')
    return dispatch({...action,epoch})
  }
  async function poll(){
    while(!closed){
      const response=await api(path+'control',{after,wait:true})
      if(closed)return
      if(!['queued','preparing'].includes(response.state))throw Error()
      if(response.screen){
        channel??=await session.connect(response.key,job.revision,'input')
        const next=await channel.open(response.screen)
        after=response.screen.seq
        if(!frame&&!initializing&&next.editor){
          initializing=true
          dispatch({type:'studio',op:'init',epoch:next.epoch}).catch(failed)
          continue
        }
        if(!frame&&initializing&&next.ack!==pending.seq)continue
        const image=await createImageBitmap(new Blob([decode(next.jpeg)],{type:'image/jpeg'}))
        if(closed){image.close();return}
        const done=pending && next.ack===pending.seq
        if(frame?.epoch!==next.epoch)outline=null
        else if(done)outline=next.result?.box && {box:next.result.box,until:['pick','privatePick'].includes(pending.action.op)?Infinity:Date.now()+1800}
        frame=next
        if(canvas.width!==image.width)canvas.width=image.width
        if(canvas.height!==image.height)canvas.height=image.height
        const ctx=canvas.getContext('2d')
        ctx.drawImage(image,0,0)
        image.close()
        const box=outline?.until>Date.now()?outline.box:frame.focus?.box
        if(box){
          ctx.strokeStyle='#ce2030'
          ctx.lineWidth=4
          ctx.strokeRect(box.x-4,box.y-4,box.width+8,box.height+8)
        }
        canvas.hidden=false
        resolveReady(true)
        if(done){
          const error=next.result?.error || (pending.action.type==='studio'&&!next.result && (next.notice||'This browser cannot preview actions.'))
          if(error)pending.reject(Error(error))
          else pending.resolve(next.result)
          pending=null
        }
        changed()
      }
      if(!response.fast||!response.key)
        await new Promise(r=>setTimeout(r,response.state==='queued'?750:120))
    }
  }
  poll().catch(failed)
  return {canvas,send,close,ready,clear(){outline=null},get frame(){return frame}}
}
