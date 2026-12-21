// This bridge runs only in Workspace. Target websites have no page bridge.
if (window===top && location.pathname==='/workspace' &&
    ['https://studio.itsademo.app','http://127.0.0.1:4175'].includes(location.origin)) {
  let current,origin,approval
  const recorderBuild='0.6.1'
  const device=(op,workspace,data={})=>chrome.runtime.sendMessage({channel:'browser-device',op,workspace,...data})
  const devices=(action,cloud,body)=>workspaceApi('browsers/'+action,cloud,body)
  async function workspaceApi(action,{workspace,project},body={}){
    const response=await fetch('/v1/'+action,{method:'POST',redirect:'error',
      headers:{'X-Itsademo':'preview','X-Workspace':workspace,'X-Project':project,'Content-Type':'application/json'},
      body:JSON.stringify(body),signal:AbortSignal.timeout(10000)})
    const result=await response.json()
    if(!response.ok)throw Error(result.error||'Check the workspace and retry.')
    return result
  }
  let presenceAt=0,presenceId
  async function manage(m){
    const {workspace,project}=m
    const local=await device('get',workspace)
    if(m.op==='browser-info'){
      // Workspace can reach its own API even when the background worker's
      // independent connection is unavailable. Never post the key to the page.
      if(local&&(presenceId!==local.id||Date.now()-presenceAt>30000)){
        presenceAt=Date.now()
        presenceId=local.id
        void devices('presence',{workspace,project},{id:local.id,key:local.key}).catch(()=>{})
      }
      return {id:local?.id,automatic:local?.automatic}
    }
    if(m.op==='browser-pair'){
      const key=Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('')
      const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key))),x=>x.toString(16).padStart(2,'0')).join('')
      const {id}=await devices('pair',{workspace,project},{name:m.name,hash})
      if(!await device('save',workspace,{id,key,name:m.name}))throw Error('Could not save this pairing.')
      return {id}
    }
    if(!local||local.id!==m.device)throw Error('Open the request on the paired browser.')
    if(m.op==='browser-open'){
      await devices('open',{workspace,project},{id:local.id,key:local.key,request:m.request})
      await device('refresh',workspace)
    }else if(m.op==='browser-forget')await device('forget',workspace,{id:local.id})
    else if(m.op==='browser-manual')await device('preference',workspace,{id:local.id,automatic:false})
    return {id:local.id}
  }
  // The recording never passes through page scripts or window.postMessage.
  chrome.runtime.onMessage.addListener((message,sender,respond)=>{
    if(sender.id!==chrome.runtime.id||message.channel!=='tab-upload'||!current||message.id!==current)return
    const {action,job,data,workspace,project}=message
    const submitted=id=>deliver({op:'submitted',id:message.id,workspace,project,job:id,focus:action==='return'})
    const progress=(phase,issue)=>deliver({op:'take',id:message.id,phase,issue})
    if(action==='progress'){
      progress(data.phase,data.issue)
      respond({ok:true})
      return
    }
    if(action==='return'){
      submitted(job)
      respond({ok:true})
      return
    }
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
        if(!response.ok)progress('failed',response.status===413?'storage':'upload')
        else if(action==='cancel')progress('cancelled')
        else if(action==='begin')progress('uploading')
        if(response.ok&&(action==='finish'||action==='begin'&&result.queued))submitted(action==='begin'?result.id:job)
        return response.ok?result:{error:result.error||'Upload declined. Check Workspace.'}
      }catch{progress('failed','upload');return {error:'Transfer interrupted. Check Workspace and retry.'}}
    }
    transfer().then(respond)
    return true
  })
  const deliver=data=>window.postMessage({...data,source:'itsademo-recorder'},location.origin)
  // Reload only on a real user click in Workspace. Page messages, pairing
  // requests and synthetic clicks cannot restart the extension.
  document.addEventListener('click',async event=>{
    if(!event.isTrusted||document.hidden||location.pathname!=='/workspace')return
    const button=event.target.closest?.(':is(#recorder-notice,#prompt .recorderHint) button[data-recorder-action]')
    const action=button?.dataset.recorderAction
    if(!['update','reload'].includes(action)||button.disabled)return
    button.disabled=true
    const output=button.parentElement.querySelector('output')
    if(output)output.textContent=action==='update'?'Checking with your browser…':'Checking recorder…'
    try{
      const result=await chrome.runtime.sendMessage({channel:'recorder-maintain',action})
      if(result?.reloading){
        if(output)output.textContent='Restarting recorder…'
        deliver({op:'recorder-reloading'})
        return
      }
      if(output)output.textContent=result?.error||'Refresh Workspace to reconnect the recorder.'
    }catch{
      if(output)output.textContent='Refresh Workspace to reconnect the recorder.'
    }
    button.disabled=false
  },true)
  // Only the isolated bridge forwards an approved, immutable snapshot. No
  // application page can post a per-step execution command to the worker.
  // The only copy of the approval nonce lives in this isolated document.
  // MCP sends a ticket, never executable steps or an upload destination.
  async function waitForRequest(box,plan,paired,connection,id,add){
    const {cloud}=plan
    const proof={id:paired.id,key:paired.key,connection,version:cloud.version,nonce:crypto.randomUUID()}
    const active=()=>box.open&&box.isConnected&&id===current
    const saved=await workspaceApi('projects/open',cloud)
    const steps=saved.draft.scenes.flatMap(scene=>scene.steps)
    // Saved steps include editor defaults for inactive fields (for example,
    // duration on a click). Compare every field the player will execute.
    function same(a,b){
      if(a.action!==b.action)return false
      if(a.action==='pause')return a.duration===b.duration
      if(a.action==='wide')return true
      return a.by===b.by&&a.value===b.value&&(!['type','select'].includes(a.action)||a.input===b.input)
    }
    if(!saved.custom||saved.version!==cloud.version||saved.draft.url!==plan.url||
       saved.draft.name!==cloud.name||saved.workspace!==cloud.workspaceName||
       steps.length!==plan.steps.length||!steps.every((s,i)=>same(s,plan.steps[i])))
      throw Error('Save and review the current scenario version before preapproving.')
    if(!active())return false
    let claimed=false,watching=false
    try{
      const {expires}=await devices('arm',cloud,proof)
      if(!active())return false
      box.replaceChildren()
      const form=add(box,'form','')
      add(form,'h2','Waiting for one private take')
      add(form,'p',cloud.name+' · v'+cloud.version+' on '+paired.name)
      add(form,'p','Keep Workspace and the linked tab open. Recording will bring the website to the front and upload to '+cloud.workspaceName+'. Approval ends at '+new Date(expires).toLocaleTimeString()+'.')
      const cancel=add(form,'button','Cancel preapproval')
      cancel.type='button'
      cancel.onclick=()=>box.close()
      watching=true
      box.addEventListener('close',()=>{
        if(!claimed)void devices('disarm',cloud,proof).catch(()=>{})
      },{once:true})
      cancel.focus()
      while(active()){
        await new Promise(resolve=>setTimeout(resolve,3000))
        if(!active())break
        const result=await devices('poll',cloud,proof)
        if(!active())break
        if(!result.ticket)continue
        claimed=true
        plan.unattended=true
        cloud.automatic=true
        cloud.device=paired.id
        cloud.ticket=result.ticket
        deliver({op:'preapproved',id,ticket:result.ticket,version:cloud.version})
        return true
      }
      return false
    }finally{
      if(!watching)void devices('disarm',cloud,proof).catch(()=>{})
    }
  }
  async function approve(plan,id){
    delete plan.unattended
    const cloud=plan.video&&plan.cloud
    let paired
    if(cloud){
      delete cloud.automatic
      delete cloud.device
      const local=await device('get',cloud.workspace)
      if(local&&(await devices('list',cloud)).some(d=>d.id===local.id))paired=local
    }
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
    let automatic=false
    if(cloud){
      const label=add(form,'label','')
      label.className='check'
      const toggle=add(label,'input','')
      toggle.type='checkbox'
      toggle.id='automaticUpload'
      automatic=toggle.checked=!!paired?.automatic
      toggle.onchange=e=>{if(e.isTrusted)automatic=toggle.checked}
      label.append('Automatically upload privately to '+cloud.workspaceName+' after recording')
      add(form,'small','Includes the full tab, even under the watermark. '+(paired?'Remembered on this paired browser. ':'')+'Leave unchecked to review first.')
    }
    let trust,connections
    if(paired&&!cloud.ticket&&plan.reset&&plan.first===1&&!plan.steps.some(s=>s.action==='signIn')){
      const grants=await workspaceApi('mcp/list',cloud).catch(()=>[])
      connections=grants.filter(g=>g.permissions.includes('record'))
      if(connections.length){
        const details=add(form,'details','')
        add(details,'summary','Preapprove one private MCP recording')
        add(details,'p','Trust '+paired.name+' for one take of '+cloud.name+' · v'+cloud.version+' within 30 minutes. This will run the steps above without another prompt and upload privately to '+cloud.workspaceName+'. Only approve steps you have checked are safe to run unattended.')
        const label=add(details,'label','MCP connection')
        const choice=add(label,'select','')
        choice.id='takeConnection'
        for(const c of connections)add(choice,'option',c.name+' · '+c.id.slice(0,8)).value=c.id
        trust=add(details,'button','Trust this browser for one take')
        trust.type='button'
        trust.id='preapproveTake'
      }
    }
    const footer=add(form,'footer','')
    const cancel=add(footer,'button','Cancel')
    const confirm=add(footer,'button',plan.video?'Confirm and record':'Confirm and run')
    cancel.type=confirm.type='button'
    confirm.className='primary'
    form.onsubmit=e=>e.preventDefault()
    if(id!==current)return false
    document.body.append(box)
    return new Promise(resolve=>{
      let accepted=false,arming=false,reason
      if(trust)trust.onclick=async e=>{
        if(!e.isTrusted||arming||!box.open||!box.isConnected||document.hidden)return
        const choice=box.querySelector('#takeConnection').value
        if(!connections.some(c=>c.id===choice))return
        arming=true
        confirm.disabled=trust.disabled=true
        try{accepted=await waitForRequest(box,plan,paired,choice,id,add)}
        catch(error){reason=error.message}
        box.close()
      }
      cancel.onclick=()=>box.close()
      confirm.onclick=e=>{
        if(arming||!e.isTrusted||!box.open||!box.isConnected)return
        accepted=true
        box.close()
      }
      box.onclose=()=>{
        if(accepted&&cloud&&!arming){
          cloud.automatic=automatic
          if(paired){
            cloud.device=paired.id
            void device('preference',cloud.workspace,{id:paired.id,automatic})
          }
        }
        approval=null;box.remove();resolve({accepted,reason})
      }
      box.showModal()
      cancel.focus()
    })
  }
  window.addEventListener('message',async event=>{
    const m=event.data
    if(event.source!==window || event.origin!==location.origin || m?.source!=='itsademo-studio')return
    if(m.op==='hello'){
      deliver({op:'available',playback:true,video:true,devices:true,takeProgress:true,build:recorderBuild})
      if(typeof m.probe==='string'&&m.probe.length===36){
        const report=info=>deliver({op:'recorder-status',probe:m.probe,bridge:recorderBuild,...info})
        try{
          const runtime=chrome.runtime.getManifest().version
          const active=await chrome.runtime.sendMessage({channel:'recorder-status'})
          report({runtime,worker:active?.worker,installed:active?.installed,files:active?.files,maintenance:active?.maintenance})
        }catch{
          // A stale page loses its extension context. A current page with an
          // unreachable background script needs the extension reloaded.
          let runtime
          try{runtime=chrome.runtime.getManifest().version}catch{}
          report(runtime?{runtime}:{disconnected:true})
        }
      }
      return
    }
    if(['browser-info','browser-pair','browser-forget','browser-open','browser-manual'].includes(m.op)){
      try{deliver({op:'browser-reply',ticket:m.ticket,data:await manage(m)})}
      catch(e){deliver({op:'browser-reply',ticket:m.ticket,error:e.message})}
      return
    }
    if(m.op==='pair'){approval?.close();current=m.id;origin=m.origin}
    if(current&&m.id===current&&['stop','cancel'].includes(m.op))approval?.close()
    if(!current||m.id!==current||!['pair','stop','pause','resume','focus','review','accept','cancel','play'].includes(m.op))return
    try{
      if(m.op==='play'){
        if(approval)return
        if(!validPlan(m.plan,origin))return deliver({id:current,op:'declined',reason:'Check your steps and starting address.'})
        const decision=await approve(m.plan,m.id)
        if(!decision.accepted||current!==m.id)return deliver({id:m.id,op:'declined',reason:decision.reason||'Playback cancelled.'})
      }
      const result=await chrome.runtime.sendMessage({op:m.op,id:m.id,origin:m.origin,name:m.name,plan:m.op==='play'?m.plan:undefined})
      if(result?.error)deliver({id:m.id,op:'error',error:result.error})
    }catch{deliver({id:m.id,op:'error',error:'Reload Workspace to reconnect the extension.'})}
  })
  chrome.runtime.onMessage.addListener((message,sender,respond)=>{
    if(sender.id!==chrome.runtime.id||message.id!==current||message.channel!=='studio')return
    if(message.op==='linked'){respond(true);return}
    deliver(message)
    if(message.op==='ended'){approval?.close();current=null}
    respond(true)
  })
  window.addEventListener('pagehide',()=>{
    approval?.close()
    if(current)chrome.runtime.sendMessage({op:'stop',id:current}).catch(()=>{})
    current=null
  })
}
