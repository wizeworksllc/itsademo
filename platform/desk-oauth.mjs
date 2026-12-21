import { esc,ask,notify } from './desk-ui.mjs'

// Better Auth's own parameters on a signed query. The rest is the
// assistant's original authorize request.
const signing=new Set(['sig','exp','ba_iat','ba_pl','ba_param'])
const permissions={edit:'Create and edit scenarios',record:'See my devices and request recordings',videos:'View and download workspace videos'}
const where=d=>d.kind==='web'?`<strong>${esc(d.name)}</strong>`:
  d.kind==='local'?`an app on this computer (<strong>${esc(d.name)}</strong>)`:`the app that opens <strong>${esc(d.name)}:</strong> links`

async function auth(path,body){
 const res=await fetch('/api/auth/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
 const result=await res.json().catch(()=>null)
 if(!res.ok)throw Object.assign(Error(res.status===429?'Too many attempts. Wait a minute and try again.':
  result?.message||'Unable to connect the assistant. Try again.'),{status:res.status})
 return result
}

// Signed in now: start the assistant's authorization again. Better Auth
// sends the browser on to the consent page with a fresh signature.
export async function resume(query){
 const params=new URLSearchParams([...new URLSearchParams(query)].filter(([key])=>!signing.has(key)))
 const prompts=(params.get('prompt')??'').split(' ').filter(Boolean)
 if(params.has('max_age')||prompts.includes('login')){
  // The assistant wants a new sign-in. An older session does not count. Anyone
  // can make such a link, so only the person ends the session. An expired link
  // (400) starts again below with a fresh signature.
  const client=await auth('itsademo/oauth-review',{oauth_query:query}).catch(e=>{if(e.status===400)return null;throw e})
  if(!client)return location.replace('/api/auth/oauth2/authorize?'+params)
  if(!client.fresh){
   if(!await ask('Sign in again?',`<p><strong>${esc(client.name)}</strong> asks you to sign in again before it connects. This signs you out of ItsaDemo! in this browser.</p>`,'Sign in again'))
    return location.replace('/workspace')
   await auth('sign-out',{})
   return location.replace('/?workspace#oauth?'+query)
  }
 }
 // That sign-in is done. Asking for it again would loop.
 params.delete('max_age')
 const rest=prompts.filter(p=>p!=='login'&&p!=='create').join(' ')
 if(rest)params.set('prompt',rest)
 else params.delete('prompt')
 location.replace('/api/auth/oauth2/authorize?'+params)
}

async function finish(query,accept){
 const done=await auth('oauth2/consent',{accept,oauth_query:query})
 const target=done?.url??done?.redirect_uri
 if(!target)throw Error('Unable to return to the assistant. Connect it again.')
 sessionStorage.removeItem('assistantRequest')
 notify(accept?'Connected. Returning to your assistant.':'Declined. Returning to your assistant.')
 location.assign(target)
}

// Another dialog may be open. ask() would answer null, which means Cancel here.
async function free(){
 const box=document.querySelector('#prompt')
 while(box.open)await new Promise(done=>box.addEventListener('close',done,{once:true}))
}

// Keep the request until the owner decides, so a reload does not lose it. The
// server encrypts it for this person. The tab never stores the request itself.
export async function keep(query){
 try{sessionStorage.setItem('assistantRequest',(await auth('itsademo/oauth-review',{oauth_query:query})).sealed)}
 catch(e){
  if(e.status!==400)throw e
  sessionStorage.removeItem('assistantRequest')
  notify(e.message)
 }
}

// The owner picks the workspace, permissions and expiry, then approves.
// The choice is saved first, as one connection that the consent refers to.
export async function connectAssistant(sealed,ws){
 const drop=message=>{sessionStorage.removeItem('assistantRequest');notify(message)}
 let client
 try{client=await auth('itsademo/oauth-review',{sealed})}
 catch(e){
  // Only the server knows if the link still counts. Other failures keep it for a reload.
  if(e.status===400)return drop(e.message)
  throw e
 }
 const {query}=client
 const owned=ws.spaces.filter(s=>s.role==='owner')
 if(!owned.length){
  notify('Only a workspace owner can connect an assistant.')
  return finish(query,false)
 }
 const current=owned.some(s=>s.id===ws.active.id)?ws.active.id:owned[0].id
 const connected=owned.filter(s=>client.connected.includes(s.id)).map(s=>esc(s.name))
 const content=`<p><strong>${esc(client.name)}</strong> wants to use ItsaDemo! through MCP.
   After you connect, you go back to ${where(client.destination)}. Only connect if you started this in your assistant just now.</p>
  <label>Workspace<select name="workspace">${owned.map(s=>
   `<option value="${esc(s.id)}"${s.id===current?' selected':''}>${esc(s.name)}</option>`).join('')}</select></label>
  ${connected.length?`<p>It is already connected to <strong>${connected.join(', ')}</strong>. Connecting it to the same workspace again replaces that connection, also on your other computers.</p>`:''}
  <p>It can read all scenarios in this workspace, including URLs and sample text.</p>
  <strong>Additional permissions</strong>
  ${Object.entries(permissions).map(([p,text])=>`<label class="row"><input type="checkbox" name="${p}"> ${text}</label>`).join('')}
  <label>Connection duration<select name="days"><option value="7">7 days</option><option selected value="30">30 days</option><option value="90">90 days</option><option value="active">Keep connected while in use</option></select></label>
  <small>Keep connected renews this connection and any repeat recording permission when the assistant uses it. Access ends after 90 days of inactivity or when revoked. A paired browser checking in does not count as use.</small>
  <small>Edits save immediately. Recordings need device approval unless you enable repeat access for this connection in Record video. Manage browser trust in Devices. Video access includes private recordings. Revoke this connection in Settings at any time.</small>`
 // After a failure the same choices come back with the reason, to try again.
 for(let last,problem='';;){
  await free()
  const form=await ask('Connect '+client.name+'?',content,'Connect',undefined,element=>{
   for(const [key,value] of Object.entries(last??{})){
    const field=element.elements[key]
    if(field.type==='checkbox')field.checked=true
    else field.value=value
   }
   element.querySelector('.error').textContent=problem
  })
  try{
   if(form)await auth('itsademo/oauth-grant',{oauth_query:query,workspace:form.workspace,days:form.days==='active'?'active':Number(form.days),
    permissions:Object.keys(permissions).filter(p=>form[p])})
   return await finish(query,!!form)
  }catch(e){
   // Cancel always closes, also when the assistant cannot be told.
   if(!form)return drop('Not connected. You can close the request in your assistant.')
   last=form
   problem=e.message
  }
 }
}
