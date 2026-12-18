const $=id=>document.getElementById(id)
async function show(){
  const {link,error}=await chrome.runtime.sendMessage({op:'view'})
  const updating=link?.state==='running'&&$('actions').dataset.run===JSON.stringify([link.id,link.private,link.here,link.match])
  if(!updating)$('actions').replaceChildren()
  if(!link){
    $('status').textContent='Idle'
    $('hint').textContent=error||'Open a scenario in Workspace and choose Use browser extension. Then come back here on your application tab.'
    const paired=await chrome.runtime.sendMessage({channel:'browser-device',op:'inbox'})
    const workspace=document.createElement('button')
    workspace.textContent='Open Workspace'
    workspace.onclick=()=>chrome.tabs.create({url:'https://studio.itsademo.app/workspace'})
    $('actions').append(workspace)
    if(paired?.length){
      $('hint').textContent='Open Recording devices to review incoming requests. Recording starts only after you approve.'
      for(const device of paired){
        const open=document.createElement('button')
        open.textContent='Requests · '+device.name
        open.onclick=()=>chrome.tabs.create({url:device.href})
        $('actions').append(open)
      }
    }
    return
  }
  const {name,origin,state,count,here,match}=link
  $('title').textContent=name
  $('site').textContent=origin+(count?' · '+count+' captured':'')
  $('status').textContent={waiting:'Ready',recording:'Recording',paused:'Paused',picking:'Pick element',
    ready:'Linked',running:'Playing',review:'Review'}[state]
  const button=(op,label)=>{
    const b=document.createElement('button')
    b.textContent=label
    b.onclick=async()=>{
      for(const item of $('actions').children)item.disabled=true
      const result=await chrome.runtime.sendMessage({op,id:link.id})
      if(!result?.error)return window.close()
      delete $('actions').dataset.run
      await show()
      $('hint').textContent=result.error
    }
    $('actions').append(b)
  }
  const info='Actions happen on the real site. Workspace receives control identifiers and option labels. Supply test text in Workspace. Pause before signing in.'
  if(state==='running'){
    $('actions').dataset.run=JSON.stringify([link.id,link.private,link.here,link.match])
    if(link.private){
      $('status').textContent='Capture off'
      if(!updating)$('hint').textContent='Sign in privately, then return to '+origin+' in the linked tab. Continue only when private details are hidden.'
      if(!updating&&here&&match)button('continue','Continue after sign-in')
    }else{
      if(link.video)$('status').textContent='Video'
      $('hint').textContent=(link.index?'Playing step '+link.index+'. ':'Starting playback. ')+'Stopping skips remaining steps. Completed actions stay in effect.'
    }
    if(!updating)button('cancel',link.video?'Stop and discard video':'Stop playback')
    setTimeout(()=>show().catch(()=>{}),750)
    return
  }else if(state==='review'){
    $('hint').textContent='Review your captured steps in Workspace before playing them.'
    button('studio','Return to Workspace')
    return
  }else if(state==='waiting'&&match){
    $('hint').textContent='Link this tab for playback or video. Capture actions sends clicks, field identifiers and selected option labels to Workspace for review. Enter test text there. Pause before sign-in.'
    button('link','Link for playback or video')
    button('start','Capture actions')
    button('pick','Pick an element to verify')
  }else if(state==='ready'){
    $('hint').textContent=link.outcome?(link.outcome.problem?'Step '+link.outcome.index+' · '+link.outcome.problem:
      link.outcome.video?'Review and download your local video in the ItsaDemo tab.':'Playback complete through step '+link.outcome.index+'.'):'Choose playback or Record video in Workspace. Each run needs your approval.'
    button('studio','Return to Workspace')
    if(here)button('start','Record more actions')
    button('stop','Disconnect tab')
    return
  }else if(!here){
    $('hint').textContent=state==='waiting'?'Open the website above and click the extension there.':'Capture is linked to a different tab.'
    if(state!=='waiting')button('focus','Go to application')
  }else if(state==='paused'){
    $('hint').textContent=info
    button('resume','Resume recording')
    button('pick','Pick an element to verify')
  }else{
    $('hint').textContent=state==='picking'?'Select the element on the page to add a visibility check. Capture will then pause.':info
    button('pause',state==='picking'?'Cancel picker':'Pause recording')
    if(state!=='picking')button('pick','Pick an element to verify')
  }
  if(state==='waiting')button('stop','Cancel connection')
  else button('review','Finish in Workspace')
}
show().catch(()=>{$('hint').textContent='Reopen the extension to reconnect.'})
