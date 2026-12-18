// No browser account, scenario, cookies or site access is needed for presence.
// Wake on a browser alarm even when Workspace isn't open.
{
 const store=chrome.storage.local
 const ready=store.setAccessLevel({accessLevel:'TRUSTED_CONTEXTS'})
 const alarm='browser-presence'
 const entries=async()=>Object.entries(await store.get(null)).filter(([key])=>key.startsWith('browser:'))
 async function pulse(){
  await ready
  let count=0
  for(const [key,device] of await entries()){
   if(!trusted.has(device.origin))continue
   try{
    const response=await fetch(device.origin+'/v1/browser-pulse',{method:'POST',credentials:'omit',
      redirect:'error',headers:{Authorization:'Bearer '+device.key},signal:AbortSignal.timeout(9000)})
    if(response.status===404){
      if((await store.get(key))[key]?.id===device.id)await store.remove(key)
    }else if(response.ok&&(await response.json()).pending)count++
   }catch{/* Offline. The server expires presence without dropping the pairing. */}
  }
  await chrome.action.setBadgeText({text:count?String(count):''})
  if(!(await entries()).length)await chrome.alarms.clear(alarm)
 }
 async function watch(){
  if((await entries()).length&&!await chrome.alarms.get(alarm))
    await chrome.alarms.create(alarm,{periodInMinutes:.5})
  await pulse()
 }
 chrome.alarms.onAlarm.addListener(a=>{if(a.name===alarm)void pulse()})
 chrome.runtime.onStartup.addListener(watch)
 chrome.runtime.onInstalled.addListener(watch)
 async function handleDevice(m,s){
  await ready
  if(s.url===chrome.runtime.getURL('popup.html')&&m.op==='inbox'){
   await pulse()
   return Promise.all((await entries()).map(async ([,device])=>({
    name:device.name,href:device.origin+'/workspace#devices/'+device.workspace
   })))
  }
  const url=URL.parse(s.url)
  if(!s.tab||s.frameId!==0||!trusted.has(url?.origin)||url.pathname!=='/workspace'||
     !/^[a-f0-9-]{36}$/.test(m.workspace))return null
  const slot='browser:'+url.origin+'/'+m.workspace
  let device=(await store.get(slot))[slot]
  if(m.op==='save'){
   if(!/^[a-f0-9]{64}$/.test(m.key)||!/^[a-f0-9-]{36}$/.test(m.id))throw Error()
   device={id:m.id,key:m.key,name:m.name,workspace:m.workspace,origin:url.origin,automatic:false}
   await store.set({[slot]:device})
   void watch()
  }else if(m.op==='forget'&&device?.id===m.id){
   await store.remove(slot)
   void pulse()
   return null
  }else if(m.op==='preference'&&device?.id===m.id){
   device.automatic=m.automatic===true
   await store.set({[slot]:device})
  }else if(m.op==='refresh')void pulse()
  // Accessible only to the isolated Workspace bridge, never window messages.
  return device??null
 }
 chrome.runtime.onMessage.addListener((m,s,respond)=>{
  if(s.id!==chrome.runtime.id||m.channel!=='browser-device')return
  handleDevice(m,s).then(respond,()=>respond(null))
  return true
 })
}
