export const validDeviceName=name=>typeof name==='string'&&/^[\p{L}\p{N}][\p{L}\p{N} ._·-]{0,39}$/u.test(name)&&name===name.trim()
export const deviceNameHint='Start with a letter or number. Use up to 40 letters, numbers, spaces, periods, middle dots (·), dashes or underscores.'

const valid=v=>typeof v==='string'&&/^\d{1,5}(?:\.\d{1,5}){1,3}$/.test(v)
function older(a,b){
 const left=a.split('.').map(Number),right=b.split('.').map(Number)
 for(let i=0;i<4;i++){
  const difference=(left[i]||0)-(right[i]||0)
  if(difference)return difference<0
 }
 return false
}

// The installed manifest alone doesn't identify the code Chrome is running.
export function recorderState(latest,info,storeVersion=latest){
 if(info?.maintenance==='store')latest=storeVersion
 const release=valid(latest)?latest:null
 if(!info)return {kind:'absent',release}
 if(info.legacy)return {kind:'legacy',release}
 if(info.disconnected)return {kind:'refresh',release}
 const {bridge,runtime,worker,installed,files}=info
 const version=[files,installed,runtime,bridge].find(valid)
 // Both running scripts must support maintenance. An older worker or
 // content script cannot service the new buttons, even on a newer manifest.
 const maintenance=['store','folder','reload'].includes(info.maintenance)?info.maintenance:null
 if(release&&version&&older(version,release))return {kind:'update',version,release,maintenance}
 if(!valid(installed)||worker!==installed||valid(files)&&files!==installed)
  return {kind:'reload',version,release,maintenance}
 if(runtime!==installed||bridge!==installed)return {kind:'refresh',version,release}
 return {kind:release?'ready':'unknown',version,release,maintenance}
}

// A silent browser on first visit is normal (especially on a phone).
// Recheck an open tab without interrupting an active recording or upload.
export function monitorRecorder(update){
 let seen=false,probe,latest,fetched=0,pending
 const post=data=>window.postMessage({source:'itsademo-studio',...data},location.origin)
 window.addEventListener('message',event=>{
  const m=event.data
  if(event.source!==window||event.origin!==location.origin||m?.source!=='itsademo-recorder')return
  if(m.op==='available'){
   seen=true
   if(!m.build)probe?.finish({legacy:true})
  }
  if(m.op==='recorder-status'&&probe&&m.probe===probe.id)probe.finish(m)
 })
 async function release(){
  try{
   const response=await fetch('/recorder-version.json',{cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(5000)})
   if(response.ok){
    const {version,storeVersion}=await response.json()
    if(valid(version))return {version,storeVersion}
   }
  }catch{/* A network failure cannot tell us an extension needs reloading. */}
 }
 function check(force=false){
  if(pending)return pending
  const refresh=force||!latest||Date.now()-fetched>=60000
  const status=new Promise(resolve=>{
   const id=crypto.randomUUID()
   const timer=setTimeout(()=>probe.finish(seen?{disconnected:true}:null),3500)
   probe={id,finish(info){clearTimeout(timer);probe=null;resolve(info)}}
   post({op:'hello',probe:id})
  })
  pending=Promise.all([status,refresh?release():latest]).then(([info,version])=>{
   latest=version
   if(refresh)fetched=Date.now()
   update(recorderState(latest?.version,info,latest?.storeVersion))
  }).finally(()=>{pending=null})
  return pending
 }
 const active=()=>{if(!document.hidden&&seen)void check()}
 document.addEventListener('visibilitychange',active)
 window.addEventListener('focus',active)
 setInterval(()=>{if(!document.hidden&&seen)void check(true)},120000)
 void check()
 return check
}
// Shared by Workspace and MCP. Only these fixed codes cross the network.
const stages={
  review:['Opening the recorder tab','Keep the recorder tab open. If it stays blank, reload the extension and refresh Workspace.'],
  watermark:['Loading the recording watermark','Reload the extension and refresh Workspace before trying again.'],
  access:['Requesting tab capture access','Link the website again using the extension in that tab.'],
  output:['Preparing the recording canvas','Check that the extension is up to date and reload it.'],
  stream:['Opening the tab video stream','Stop other tab captures and link the website again.'],
  frame:['Waiting for the first video frame','Bring the website to the front and keep its window visible.'],
  encoder:['Starting the video encoder','Close other recordings and try a smaller window.']
}
const failures={timeout:'timed out',failed:'failed',disconnected:'lost connection'}
export function startupDetail(code){
  if(typeof code!=='string')return
  const match=/^start_([a-z]+)(?:_([a-z]+))?$/.exec(code)
  if(!match||match[0]!==code)return
  const [,stage,cause]=match
  if(!Object.hasOwn(stages,stage)||cause&&!Object.hasOwn(failures,cause))return
  const [label,advice]=stages[stage]
  return cause?{startupStage:stage,startupFailure:cause,instructions:label+' · '+failures[cause]+'. '+advice}:
    {startupStage:stage,instructions:label+'…'}
}
