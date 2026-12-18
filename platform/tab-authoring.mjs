import {esc,ic,verbs,ask,notify} from './desk-ui.mjs'
import {step} from './model.mjs'

// Captures stay in this editor tab until the author reviews and inserts them.
// The extension receives reviewed actions, never Workspace credentials or a
// workspace recording token. Local video bytes stay in the extension.
export function tabAuthoring({signal,control,refresh,getDraft,insert,report,onSubmitted,reviewRecording}){
  let available=false,playback=false,id,state='',address,reason='',pending=[]
  let video=false,filming=false,privateStep=false,requested=false
  let run,intent
  const reviewing=()=>state==='review'||state==='ended'
  const post=(op,data)=>window.postMessage({source:'itsademo-studio',op,id,...data,
    ...(op==='pair'?{origin:new URL(address).origin,name:getDraft().name}:{})},location.origin)
  const stop=()=>{if(id&&state!=='ended')post('stop')}
  const clear=()=>{
    stop()
    id=null;state='';reason='';pending=[];run=null
  }
  window.addEventListener('pagehide',stop,{signal})
  signal.addEventListener('abort',stop)
  window.addEventListener('message',event=>{
    const m=event.data
    if(event.origin!==location.origin||event.source!==window||m?.source!=='itsademo-recorder')return
    if(m.op==='available'){
      const first=!available
      available=true
      playback=m.playback===true
      video=m.video===true
      if(requested){requested=false;void action('start','video').catch(e=>report(e.message,false))}
      if(first&&!id)refresh()
      return
    }
    if(!id||m.id!==id||state==='ended')return
    if(m.op==='submitted'){
      if(onSubmitted?.(m)){
        reason='Local video ready. Uploaded privately for editing in Workspace.'
        if(!m.focus)report(reason)
        refresh()
      }
      return
    }
    if(m.op==='step'){
      const s=m.step
      if(pending.length>=100||!['click','type','select','assert'].includes(s?.action)||
         !['testId','css'].includes(s.by)||typeof s.value!=='string'||!s.value.trim()||s.value.length>512||
         typeof s.input!=='string'||s.input.length>256||s.action!=='select'&&s.input)return
      pending.push(step(s.action,s.value,s.by,s.input))
    }else if(m.op==='progress'&&state==='running'){
      const offset=m.index-run?.first
      if(!Number.isInteger(offset)||!run?.labels[offset])return
      const passed=m.phase==='passed'
      run.completed=offset+Number(passed)
      privateStep=m.phase==='private'
      reason=privateStep?'Sign in on the linked tab. Return to this site and choose Continue after sign-in in the extension.':
        m.phase==='opening'?'Opening the starting page…':'Step '+m.index+' · '+run.labels[offset]+(passed?' · Passed':' · Running…')
      if(passed)report(reason)
    }else if(m.op==='result'&&state==='running'){
      privateStep=false
      reason=m.problem?'Step '+m.index+' · '+m.problem+(m.video?' Video discarded.':''):
        m.video?'Video ready. Check upload progress or download it in the ItsaDemo recording tab.':'Playback complete through step '+m.index+'.'
      report(reason,!m.problem)
    }else if(m.op==='declined'){
      run=null
      reason=m.reason
    }else if(m.op==='ended'||m.op==='error'){
      reason=m.error||m.reason
      if(state==='running')report(reason,false)
      state='ended'
    }else if(m.op==='status'&&['waiting','recording','paused','picking','ready','review','running'].includes(m.state)){
      // Only the first link after Record video should open the extension's
      // approval dialog. Capturing actions and finishing playback also emit ready.
      const review=state==='waiting'&&m.state==='ready'&&intent==='video'&&video
      if(m.state!=='ready')reason=''
      state=m.state
      if(state!=='waiting')intent=null
      if(review){
        refresh()
        try{reviewRecording()}catch(error){report(error.message,false);notify(error.message)}
        return
      }
    }else return
    refresh()
  },{signal})
  post('hello')

  function render(){
    if(state==='ready'||state==='running'){
      const running=state==='running'
      return `<section class="tabAuthor">
        <div class="tabTitle">${ic('screen')}<strong>${running?(privateStep?'Capture off · Private sign-in':filming?'Recording video':'Playing in your tab'):'Tab linked'}</strong></div>
        <p>${esc(new URL(address).origin)} · Watch the site in your linked tab.</p>
        <p role="status">${esc(reason||(running?'Starting playback…':'Run scenario tests all steps from the starting page. Run step and Run from here use the current page.'))}</p>
        ${run&&(running||run.completed)?`<label class="tabProgress">${run.completed} of ${run.labels.length} ${run.labels.length===1?'step':'steps'} completed
          <progress max="${run.labels.length}" value="${run.completed}"></progress></label>`:''}
        ${running?'<p>Stopping skips remaining steps. Completed actions stay in effect.</p>':
          !video?'<p>Update the extension for video recording and private sign-in.</p>':
          !run?'<p>Save your steps before recording to enable private upload. You can add audio in the video editor.</p>':''}
        <div class="row">${running?control('ext:cancel',filming?'Stop and discard video':'Stop playback','','primary'):
          control('ext:focus','Go to tab','northeast')+control('ext:disconnect','Disconnect')}</div>
      </section>`
    }
    const done=reviewing(),waiting=state==='waiting',paused=state==='paused'
    const title={opening:'Connecting…',waiting:'Choose a tab',paused:'Paused',recording:'Capturing actions in your tab',picking:'Pick an element',review:'Review captured steps',ended:'Review captured steps'}[state]
    const tip=done?(reason==='Capture stopped.'?(pending.length?'':'No steps captured.'):reason):waiting?
      'Open the site or switch to its tab. Click the ItsaDemo! extension there. '+(intent==='capture'?'Choose Capture actions. Return here to review steps before adding them. No video is recorded.':
        intent==='run'&&video?'Choose Link for playback or video. Then select Run scenario here to review and approve the test.':
        intent==='video'&&video?'Choose Link for playback or video. You’ll return here to review the steps and approve the recording.':video?'Choose Link for playback or video, or Capture actions to build new steps.':playback?'Choose Use this tab for playback. Update the extension to record video.':'Choose Record this tab. Update the extension for playback.'):
      paused?'Resume to keep capturing or finish to review.':state==='picking'?'Choose an element in the application to add a visibility check.':
      'Use the linked tab to interact with the site. Captured steps appear here. Pause before signing in.'
    const count=pending.length
    const items=pending.map((s,i)=>`<li><div><strong>${esc(verbs[s.action])}</strong><small title="${esc(s.value)}">${esc(s.value)}</small>
      ${s.action==='select'?`<small>${esc(s.input)}</small>`:''}
      ${s.action==='type'&&done?`<input data-test-text="${i}" aria-label="Test text for captured step ${i+1}" placeholder="Add test text" maxlength="2048" autocomplete="off" value="${esc(s.input)}">`:''}</div>
      ${done?control('ext:remove:'+i,'','close','plain','Remove captured step '+(i+1)):''}</li>`).join('')
    return `<section class="tabAuthor">
     <div class="tabTitle">${ic('cursor')}<strong>${esc(title)}</strong><span>${count} captured</span></div>
     ${tip?`<p>${esc(tip)}</p>`:''}
     ${!done?`<div class="row">${waiting?`<a class="button primary" href="${esc(address)}" target="_blank" rel="noreferrer noopener">Open website ${ic('northeast')}</a>`:
      state!=='opening'?control('ext:focus','Go to tab','northeast')+control(paused?'ext:resume':'ext:pause',paused?'Resume':'Pause'):''}
      ${control('ext:stop',waiting?'Cancel':'Finish','',waiting?'':'accent')}</div>`:''}
     ${done&&pending.some(s=>s.action==='type')?'<p>Supply test text below. Typed values stayed on the website.</p>':''}
     ${items?`<ol>${items}</ol>`:''}
     ${done?`<div class="row">${control('ext:discard',count?'Discard':'Back')}
      ${count?control('ext:insert','Add '+count+' step'+(count===1?'':'s')+' after selection','plus','primary'):''}</div>`:''}
    </section>`
  }
  async function action(op,index){
    if(op==='start'){
      if(!available){
        await ask('Connect the browser extension',
          '<p>In Chrome or Edge, open Extensions and enable Developer mode. Choose Load unpacked and select the ItsaDemo extension folder.</p><p>Save any edits, then refresh this Workspace tab. You can also open the cloud browser without installing anything.</p>','Got it')
        return
      }
      const url=URL.parse(getDraft().url)
      if(!url||url.username||url.password||!['https:','http:'].includes(url.protocol)||url.origin===location.origin)
        throw Error('Choose your application’s starting URL in Scenario settings first.')
      intent=index
      address=url.href
      id=crypto.randomUUID()
      state='opening'
      post('pair')
      const attempt=id
      setTimeout(()=>{
        if(id!==attempt||state!=='opening'||signal.aborted)return
        clear()
        available=false
        refresh()
      },5000)
    }else if(op==='insert'){
      if(!reviewing()||!pending.length)return
      if(getDraft().url!==address&&URL.parse(getDraft().url)?.href!==address)throw Error('Restore the original website address before adding these steps.')
      if(pending.some(s=>s.action==='type'&&!s.input.trim())){
        document.querySelectorAll('[data-test-text]').forEach(el=>{if(!el.value.trim())el.setAttribute('aria-invalid','true')})
        document.querySelector('[data-test-text][aria-invalid]')?.focus()
        throw Error('Enter test text or remove the unfinished steps.')
      }
      insert(pending)
      if(state==='review'){pending=[];post('accept')}else clear()
    }else if(op==='discard'){
      if(pending.length&&!confirm('Discard these captured steps?'))return
      if(state==='review'){pending=[];post('accept')}else clear()
    }else if(op==='remove'&&reviewing())pending.splice(Number(index),1)
    else if(op==='disconnect'&&state==='ready')clear()
    else if(op==='stop'){
      if(playback&&['recording','paused','picking'].includes(state))post('review')
      else clear()
    }else if(['pause','resume','focus','cancel'].includes(op))post(op)
    refresh()
  }
  return {render,action,get available(){return available},get active(){return !!id},get state(){return state},
    connect(){
      if(available)return void action('start','video').catch(e=>report(e.message,false))
      requested=true
      post('hello')
      setTimeout(()=>{if(requested&&!signal.aborted){requested=false;report('Refresh Workspace to reconnect your extension.',false)}},3000)
    },
    play(plan){
      if(state!=='ready'||URL.parse(plan.url)?.origin!==new URL(address).origin)
        throw Error('Connect a tab for this website before running.')
      if(!video&&(plan.video||plan.steps.some(s=>s.action==='signIn')))throw Error('Update the browser extension and refresh Workspace first.')
      filming=!!plan.video
      run={first:plan.first,labels:plan.steps.map(s=>verbs[s.action]),completed:0}
      privateStep=false
      post('play',{plan})
    },
    edit(i,value){if(reviewing()&&pending[i]?.action==='type')pending[i].input=value},
    get dirty(){return pending.length>0}}
}
