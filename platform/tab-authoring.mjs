import {esc,ic,verbs,ask,notify,recorderInstallGuide} from './desk-ui.mjs'
import {step} from './model.mjs'
import {startupDetail} from './recorder-status.mjs'

// Derive the label entirely from the existing selector. Never collect page text.
function capturedTarget({by,value}){
  const id=by==='testId'?value:value.match(/^#([\w-]+)$/)?.[1]||value.match(/\[name="([\w-]+)"\]$/)?.[1]
  if(id)return id.replace(/[_-]+/g,' ').replace(/([a-z])([A-Z])/g,'$1 $2').trim()
  const match=value.split(' > ').at(-1).match(/^([a-z]+)(?::nth-of-type\((\d+)\))?$/)
  if(!match)return ''
  const label=new Map([['a','link'],['input','field'],['textarea','text area'],['select','dropdown'],['button','button']]).get(match[1])
  return label?label+(match[2]?' '+match[2]:''):''
}

// Captures stay in this editor tab until the author reviews and inserts them.
// The extension receives reviewed actions, never Workspace credentials or a
// workspace recording token. Local video bytes stay in the extension.
export function tabAuthoring({signal,control,refresh,getDraft,insert,report,onSubmitted,onProgress,onPreapproved,reviewRecording}){
  let available=false,playback=false,id,state='',address,reason='',pending=[]
  let video=false,filming=false,privateStep=false,requested=false
  let run,intent
  // Keep only the newest pending update if a slow network falls behind.
  // Neither the target, its input nor arbitrary error text leaves the editor.
  let sequence=0,latest,sending=false,phase='',stepIndex,total,details=false,capturing=false
  async function observe(next,issue){
    if(!onProgress||signal.aborted)return
    phase=next
    latest={sequence:++sequence,phase,issue,step:stepIndex,total}
    if(sending)return
    sending=true
    try{
      while(latest&&!signal.aborted){
        const event=latest
        latest=null
        try{await onProgress(event)}catch{/* Tracking never blocks recording. */}
      }
    }finally{sending=false}
  }
  function failure(message){
    if(message?.startsWith('The recorder disconnected.'))return 'recorder_disconnected'
    if(/sign.in|verification/i.test(message))return 'sign_in'
    if(/target|dropdown|selector|option|match/i.test(message))return 'target'
    if(/shape|visible|size|show the application/i.test(message))return 'viewport'
    if(/connect|linked|reload|extension/i.test(message))return 'link'
    return /record|capture|video/i.test(message)?'capture':'action'
  }
  function ended(){
    if(['linking','confirming','starting','recording','private_sign_in','finalizing','reviewing','uploading'].includes(phase))
      observe('disconnected','link')
  }
  const reviewing=()=>state==='review'||state==='ended'
  const post=(op,data)=>window.postMessage({source:'itsademo-studio',op,id,...data,
    ...(op==='pair'?{origin:new URL(address).origin,name:getDraft().name}:{})},location.origin)
  const stop=()=>{if(id&&state!=='ended')post('stop')}
  const clear=()=>{
    ended()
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
      details=m.takeProgress===true
      if(requested){requested=false;void action('start','video').catch(e=>report(e.message,false))}
      if(first&&!id)refresh()
      return
    }
    if(!id||m.id!==id||state==='ended')return
    if(m.op==='preapproved'&&filming&&run){
      if(Array.isArray(m.actions)&&m.actions.length&&m.actions.length<=6000&&m.actions.every(a=>Object.hasOwn(verbs,a))){
        run={first:1,labels:m.actions.map(a=>verbs[a]),completed:0}
        stepIndex=total=null
        capturing=false
      }
      onPreapproved?.(m)
      observe('starting')
      return
    }
    if(m.op==='take'&&filming){
      if(['confirming','reviewing','uploading','failed','cancelled','local_only'].includes(m.phase))
        observe(m.phase,m.issue)
      return
    }
    if(m.op==='submitted'){
      phase='submitted'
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
      const stage=filming&&m.phase==='starting'&&typeof m.startupStage==='string'?'start_'+m.startupStage:null
      const startup=startupDetail(stage)
      if(filming){
        stepIndex=m.index
        total=run.labels.length
        if(m.phase==='private')capturing=false
        if(m.phase==='capturing'||!details&&m.phase==='running')capturing=true
        if(startup&&!startup.startupFailure)observe('starting',stage)
        else if(!passed)observe(m.phase==='private'?'private_sign_in':capturing?'recording':'starting')
        else if(capturing&&stepIndex===total)observe('finalizing')
      }
      run.completed=offset+Number(passed)
      run.next=offset+1
      privateStep=m.phase==='private'
      reason=startup?.instructions||(privateStep?'Sign in on the linked tab. When you’re back on the original website and private details are hidden, open ItsaDemo! there and choose Continue after sign-in.':
        m.phase==='opening'?'Opening the starting page…':'Step '+m.index+' · '+run.labels[offset]+(passed?' · Passed':' · Running…'))
      if(passed)report(reason)
    }else if(m.op==='result'&&state==='running'){
      privateStep=false
      const startup=startupDetail(m.issue)
      if(filming&&m.problem)observe(m.problem==='Playback stopped.'?'cancelled':'failed',
        startup?.startupFailure?m.issue:failure(m.problem))
      else if(filming&&!details)observe('reviewing')
      reason=m.problem?'Step '+m.index+' · '+(startup?.instructions||m.problem)+(m.video?' Video discarded.':''):
        m.video?'Video ready. Check upload progress or download it in the ItsaDemo recording tab.':'Playback complete through step '+m.index+'.'
      report(reason,!m.problem)
    }else if(m.op==='declined'){
      if(filming)observe(m.reason==='Playback cancelled.'?'declined':'failed')
      run=null
      reason=m.reason
    }else if(m.op==='ended'||m.op==='error'){
      if(m.op==='error')observe('failed',failure(m.error))
      else ended()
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
        try{reviewRecording()}catch(error){observe('failed','action');report(error.message,false);notify(error.message)}
        return
      }
    }else return
    refresh()
  },{signal})
  post('hello')

  function render(){
    if(state==='ready'||state==='running'){
      const running=state==='running'
      return `<section class="tabAuthor" data-playback="${running}">
        <div class="tabTitle">${ic('screen')}<strong>${running?(privateStep?'Capture off · Private sign-in':filming?'Recording video':'Playing in your tab'):'Tab linked'}</strong></div>
        <p>${esc(new URL(address).host)} · ${privateStep?'Use the extension to continue after sign-in.':running?'Watch the linked tab. Return here to stop.':'Ready in your browser'}</p>
        <p role="status">${esc(reason||(running?'Starting playback…':'Run scenario tests all steps from the starting page. Run step and Run from here use the current page.'))}</p>
        ${run&&(running||run.completed)?`<label class="tabProgress">${run.completed} of ${run.labels.length} ${run.labels.length===1?'step':'steps'} completed
          <progress max="${run.labels.length}" value="${run.completed}"></progress></label>`:''}
        ${running&&!privateStep&&run&&run.next<run.labels.length?`<small>Next · ${esc(run.labels[run.next])}</small>`:''}
        ${running?'<p>Stopping skips remaining steps. Completed actions stay in effect.</p>':
          !video?'<p>Update the extension for video recording and private sign-in.</p>':
          !run?'<p>Save your steps before recording to enable private upload. You can add audio in the video editor.</p>':''}
        <div class="row tabActions">${running?control('ext:focus',privateStep?'Go to sign-in tab':'Watch in tab','northeast')+control('ext:cancel',filming?'Stop and discard video':'Stop playback','','primary'):
          control('ext:focus','Go to tab','northeast')+control('ext:disconnect','Disconnect')}</div>
      </section>`
    }
    const done=reviewing(),waiting=state==='waiting',paused=state==='paused'
    const title={opening:'Connecting…',waiting:'Choose a tab',paused:'Paused',recording:'Capturing actions in your tab',picking:'Pick an element',review:'Review captured steps',ended:'Review captured steps'}[state]
    const tip=done?(reason==='Capture stopped.'?(pending.length?'':'No steps captured.'):reason):waiting?
      (intent==='capture'?'Choose Capture actions. Return here to review steps before adding them. No video is recorded.':
        intent==='run'&&video?'Choose Link for playback or video. Then select Run scenario here to review and approve the test.':
        intent==='video'&&video?'Choose Link for playback or video. You’ll return here to review the steps and approve the recording.':video?'Choose Link for playback or video, or Capture actions to build new steps.':playback?'Choose Use this tab for playback. Update the extension to record video.':'Choose Record this tab. Update the extension for playback.'):
      paused?'Capture is off. Sign in privately on the site, then resume only when private details are hidden.':state==='picking'?'Choose Go to tab and select an element. This adds a visibility check without pressing it. Capture then pauses.':
      'Use the linked tab to interact with the site. Captured steps appear here. Pause before signing in.'
    const count=pending.length
    const items=pending.map((s,i)=>`<li><div><strong>${esc(verbs[s.action])} ${esc(capturedTarget(s))}</strong>${s.value.length>48?`<details><summary>Show selector</summary><small>${esc(s.value)}</small></details>`:`<small>${esc(s.value)}</small>`}${s.value.includes(':nth-of-type(')?'<small>Matched by position. Verify the order before replay.</small>':''}
      ${s.action==='select'?`<small>${esc(s.input)}</small>`:''}
      ${s.action==='type'&&done?`<input data-test-text="${i}" aria-label="Test text for captured step ${i+1}" placeholder="Add test text" maxlength="2048" autocomplete="off" value="${esc(s.input)}">`:''}</div>
      ${done?control('ext:remove:'+i,'','close','plain','Remove captured step '+(i+1)):''}</li>`).join('')
    return `<section class="tabAuthor" data-waiting="${waiting}">
     <div class="tabTitle">${ic('cursor')}<strong>${esc(title)}</strong><span>${count} captured</span></div>
     ${!done&&!waiting&&state!=='opening'?`<small>${esc(new URL(address).host)} · ${paused?'No actions captured while paused':state==='picking'?'Waiting for a selection':'Actions only · no video'}</small>`:''}
     ${waiting?`<ol class="tabGuide"><li>Open <strong>${esc(new URL(address).host)}</strong> or switch to its tab.</li><li>On that site, open <strong>Extensions → ItsaDemo!</strong>. Pin it to keep Pause and Finish handy.</li><li>${esc(tip)}</li></ol>`:tip?`<p>${esc(tip)}</p>`:''}
     ${!done?`<div class="row">${waiting?`<a class="button primary" href="${esc(address)}" target="_blank" rel="noreferrer noopener">Open website ${ic('northeast')}</a>`:
      state!=='opening'?control('ext:focus','Go to tab','northeast',state==='picking'||state==='recording'?'primary':'')+control(paused?'ext:resume':'ext:pause',paused?'Resume':'Pause'):''}
      ${control('ext:stop',waiting?'Cancel':'Finish','',waiting?'':'accent')}</div>`:''}
     ${done&&pending.some(s=>s.action==='type')?`<p>Supply test text below. Typed values stayed on the website.</p>${control('ext:missing','Find empty text field','','plain')}`:''}
     ${items?`<ol>${items}</ol>`:''}
     ${done?`<div class="row">${control('ext:discard',count?'Discard':'Back')}
      ${count?control('ext:insert','Add '+count+' step'+(count===1?'':'s')+' after selection','plus','primary'):''}</div>`:''}
    </section>`
  }
  async function action(op,index){
    if(op==='start'){
      if(!available){
        const retry=await ask('Connect the browser extension',
          recorderInstallGuide({retry:true}),'Check again')
        if(retry&&!signal.aborted){
          post('hello')
          await new Promise(done=>setTimeout(done,900))
          if(signal.aborted||id)return
          if(available)return action('start',index)
          report('The extension didn’t respond. Save your work and refresh Workspace to reconnect.',false)
        }
        return
      }
      const url=URL.parse(getDraft().url)
      if(!url||url.username||url.password||!['https:','http:'].includes(url.protocol)||url.origin===location.origin)
        throw Error('Choose your application’s starting URL in Scenario settings first.')
      intent=index
      address=url.href
      id=crypto.randomUUID()
      state='opening'
      if(intent==='video')observe('linking')
      post('pair')
      const attempt=id
      setTimeout(()=>{
        if(id!==attempt||state!=='opening'||signal.aborted)return
        clear()
        available=false
        refresh()
      },5000)
    }else if(op==='missing'&&reviewing()){
      const empty=[...document.querySelectorAll('.tabAuthor [data-test-text]')].find(el=>!el.value.trim())
      if(empty)empty.focus()
      else report('All test text is filled in.')
      return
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
      if(filming){
        stepIndex=null;total=null;capturing=false
        observe('confirming')
      }
      run={first:plan.first,labels:plan.steps.map(s=>verbs[s.action]),completed:0}
      privateStep=false
      post('play',{plan})
    },
    edit(i,value){if(reviewing()&&pending[i]?.action==='type')pending[i].input=value},
    get dirty(){return pending.length>0}}
}
