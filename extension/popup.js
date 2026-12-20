const $=id=>document.getElementById(id)
async function show(){
  const {link,error}=await chrome.runtime.sendMessage({op:'view'})
  const updating=link?.state==='running'&&$('actions').dataset.run===JSON.stringify([link.id,link.private,link.here,link.match])
  if(!updating)$('actions').replaceChildren()
  if(!link){
    $('status').textContent='Idle'
    $('title').textContent='Start in Workspace'
    $('site').textContent=''
    $('hint').textContent=error||'Open a scenario in Workspace and choose Use browser extension. Then open ItsaDemo! on the website tab. You can pin it from the Extensions menu.'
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
      $('hint').textContent=(link.index?'Playing step '+link.index+(link.total?' of '+link.total:'')+'. ':'Starting playback. ')+'Stopping skips remaining steps. Completed actions stay in effect.'
    }
    if(!updating)button('cancel',link.video?'Stop and discard video':'Stop playback')
    setTimeout(()=>show().catch(()=>{}),750)
    return
  }else if(state==='review'){
    $('hint').textContent=count?'Review your steps in Workspace, then add them after the selected step. Nothing has been added yet.':'Return to Workspace. No steps were captured.'
    button('studio','Return to Workspace')
    return
  }else if(state==='waiting'&&match){
    $('hint').textContent='This tab matches. Link to run saved steps, or capture actions to build new ones. Clicks, field identifiers and option labels go to Workspace for review. Pause before sign-in.'
    button('link','Link for playback or video')
    button('start','Capture actions')
    button('pick','Pick an element to verify')
  }else if(state==='ready'){
    $('hint').textContent=link.outcome?(link.outcome.problem?'Step '+link.outcome.index+' · '+link.outcome.problem:
      link.outcome.video?'Review and download your local video in the ItsaDemo tab.':'Playback complete through step '+link.outcome.index+'.'):'Your tab is linked. Return to Workspace and choose Run scenario or Record video. You approve each run.'
    button('studio','Return to Workspace')
    if(here)button('start','Record more actions')
    button('stop','Disconnect tab')
    return
  }else if(!here){
    $('hint').textContent=state==='waiting'?'This tab doesn’t match. Switch to the site shown above, then open ItsaDemo! again from Extensions. No capture has started.':'Capture is linked to a different tab.'
    if(state!=='waiting')button('focus','Go to application')
    else button('studio','Return to Workspace')
  }else if(state==='paused'){
    $('hint').textContent='Capture is off. Hide private details before resuming. You can review steps in Workspace while paused.'
    button('resume','Resume recording')
    button('studio','View steps in Workspace')
    button('pick','Pick an element to verify')
  }else{
    $('hint').textContent=state==='picking'?'Close this popup and select the element. This checks visibility without activating it. Capture then pauses.':'The REC badge stays on while you use the site. Reopen ItsaDemo! to pause or finish. '+info
    button('pause',state==='picking'?'Cancel picker':'Pause recording')
    if(state!=='picking')button('pick','Pick an element to verify')
  }
  if(state==='waiting')button('stop','Cancel connection')
  else button('review','Finish in Workspace')
}
show().catch(()=>{$('hint').textContent='Reopen the extension to reconnect.'})
