// This bridge runs only in Studio. Target websites have no page bridge.
if (window===top && location.pathname==='/workspace' &&
    ['https://studio.itsademo.app','http://127.0.0.1:4175'].includes(location.origin)) {
  let current,origin,approval
  // The recording never passes through page scripts or window.postMessage.
  chrome.runtime.onMessage.addListener((message,sender,respond)=>{
    if(sender.id!==chrome.runtime.id||message.channel!=='tab-upload'||!current||message.id!==current)return
    const {action,job,data,workspace,project}=message
    if(!['begin','part','finish','cancel'].includes(action))return
    async function transfer(){
      try{
        const binary=action==='part'
        const headers={'X-Itsademo':'preview','X-Workspace':workspace,'X-Project':project,
          'Content-Type':binary?'application/octet-stream':'application/json'}
        if(job)headers['X-Tab-Job']=job
        if(binary)headers['X-Tab-Part']=String(data.index)
        const response=await fetch('/v1/tab-video/'+action,{method:'POST',credentials:'same-origin',redirect:'error',
          headers,signal:AbortSignal.timeout(60000),body:binary?Uint8Array.from(atob(data.chunk),c=>c.charCodeAt(0)):JSON.stringify(data)})
        const result=await response.json()
        return response.ok?result:{error:result.error||'Upload declined. Check Studio.'}
      }catch{return {error:'Transfer interrupted. Check Studio and retry.'}}
    }
    transfer().then(respond)
    return true
  })
  const deliver=data=>window.postMessage({...data,source:'itsademo-recorder'},location.origin)
  // Only the isolated bridge forwards an approved, immutable snapshot. No
  // application page can post a per-step execution command to the worker.
  function approve(plan){
    const box=document.createElement('dialog')
    box.id='playbackApproval'
    approval=box
    const add=(parent,tag,text)=>{
      const node=document.createElement(tag)
      node.textContent=text
      parent.append(node)
      return node
    }
    const form=add(box,'form','')
    add(form,'h2',plan.video?'Record a video of this tab?':'Run in your linked tab?')
    add(form,'p',plan.reset?'Open '+plan.url+' in the linked tab.':'Start on the current page at '+origin+'.')
    const list=add(form,'ol','')
    list.className='reviewSteps'
    list.start=plan.first
    const labels={type:'Enter text',select:'Choose option',click:'Click',hover:'Hover over',pause:'Wait',
      wide:'Wide view',focus:'Show target',highlight:'Highlight',assert:'Verify visible',signIn:'Sign in privately · Capture off'}
    const targets={testId:'test ID',css:'CSS selector'}
    for(const s of plan.steps){
      const target=s.action==='pause'?' '+s.duration/1000+' s':['wide','signIn'].includes(s.action)?'':' · '+(targets[s.by]||s.by)+' '+s.value
      const input=['type','select'].includes(s.action)?' '+JSON.stringify(s.input):''
      add(list,'li',labels[s.action]+input+target)
    }
    add(form,'p','This uses your signed-in session. Actions may submit forms, publish content or change data.')
    if(plan.steps.some(s=>s.action==='signIn'))add(form,'p','Wait for Capture off before signing in. Return to this site in the same tab and use the extension to continue.')
    add(form,'p',plan.video?'Only the linked tab is recorded, without audio. All visible details may appear. Downloads include an ItsaDemo watermark. '+(plan.cloud?'You can choose cloud rendering after review.':'This take is local only. Save your scenario before recording to enable cloud rendering.'):'No video will be made.')
    const footer=add(form,'footer','')
    const cancel=add(footer,'button','Cancel')
    const confirm=add(footer,'button',plan.video?'Confirm and record':'Confirm and run')
    cancel.type=confirm.type='button'
    confirm.className='primary'
    form.onsubmit=e=>e.preventDefault()
    document.body.append(box)
    return new Promise(resolve=>{
      let accepted=false
      cancel.onclick=()=>box.close()
      confirm.onclick=e=>{
        if(!e.isTrusted||!box.open||!box.isConnected)return
        accepted=true
        box.close()
      }
      box.onclose=()=>{approval=null;box.remove();resolve(accepted)}
      box.showModal()
      cancel.focus()
    })
  }
  window.addEventListener('message',async event=>{
    const m=event.data
    if(event.source!==window || event.origin!==location.origin || m?.source!=='itsademo-studio')return
    if(m.op==='hello')return deliver({op:'available',playback:true,video:true})
    if(m.op==='pair'){approval?.close();current=m.id;origin=m.origin}
    if(!current||m.id!==current||!['pair','stop','pause','resume','focus','review','accept','cancel','play'].includes(m.op))return
    try{
      if(m.op==='play'){
        if(approval)return
        if(!validPlan(m.plan,origin))return deliver({id:current,op:'declined',reason:'Check your steps and starting address.'})
        if(!await approve(m.plan)||current!==m.id)return deliver({id:m.id,op:'declined',reason:'Playback cancelled.'})
      }
      const result=await chrome.runtime.sendMessage({op:m.op,id:m.id,origin:m.origin,name:m.name,plan:m.op==='play'?m.plan:undefined})
      if(result?.error)deliver({id:m.id,op:'error',error:result.error})
    }catch{deliver({id:m.id,op:'error',error:'Reload Studio to reconnect the extension.'})}
  })
  chrome.runtime.onMessage.addListener((message,sender,respond)=>{
    if(sender.id!==chrome.runtime.id||message.id!==current||message.channel!=='studio')return
    deliver(message)
    if(message.op==='ended'){approval?.close();current=null}
    respond(true)
  })
  window.addEventListener('pagehide',()=>{
    if(current)chrome.runtime.sendMessage({op:'stop',id:current}).catch(()=>{})
    current=null
  })
}
