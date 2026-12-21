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
 if(!res.ok)throw Error(res.status===429?'Too many attempts. Wait a minute and try again.':result?.message||'Unable to connect the assistant. Try again.')
 return result
}

// Signed in now: start the assistant's authorization again. Better Auth
// sends the browser on to the consent page with a fresh signature.
export function resume(query){
 const params=new URLSearchParams([...new URLSearchParams(query)].filter(([key])=>!signing.has(key)))
 // This page has just checked the sign-in. Asking for it again would loop.
 params.delete('max_age')
 const prompt=(params.get('prompt')??'').split(' ').filter(p=>p&&p!=='login'&&p!=='create').join(' ')
 if(prompt)params.set('prompt',prompt)
 else params.delete('prompt')
 location.replace('/api/auth/oauth2/authorize?'+params)
}

async function finish(query,accept){
 const done=await auth('oauth2/consent',{accept,oauth_query:query})
 const target=done?.url??done?.redirect_uri
 if(!target)throw Error('Unable to return to the assistant. Connect it again.')
 notify(accept?'Connected. Returning to your assistant.':'Declined. Returning to your assistant.')
 location.assign(target)
}

// The owner picks the workspace, permissions and expiry, then approves.
// The choice is saved first, as one connection that the consent refers to.
export async function connectAssistant(query,ws){
 let client
 try{client=await auth('itsademo/oauth-review',{oauth_query:query})}
 catch(e){notify(e.message);return}
 const owned=ws.spaces.filter(s=>s.role==='owner')
 const name=esc(client.name)
 if(!owned.length){
  notify('Only a workspace owner can connect an assistant.')
  return finish(query,false)
 }
 const current=owned.some(s=>s.id===ws.active.id)?ws.active.id:owned[0].id
 const form=await ask('Connect '+client.name+'?',`<p><strong>${name}</strong> wants to use ItsaDemo! through MCP.
   After you connect, you go back to ${where(client.destination)}. Only connect if you started this in your assistant just now.</p>
  <label>Workspace<select name="workspace">${owned.map(s=>
   `<option value="${esc(s.id)}"${s.id===current?' selected':''}>${esc(s.name)}</option>`).join('')}</select></label>
  <p>It can read all scenarios in this workspace, including URLs and sample text.</p>
  <strong>Additional permissions</strong>
  ${Object.entries(permissions).map(([p,text])=>`<label class="row"><input type="checkbox" name="${p}"> ${text}</label>`).join('')}
  <label>Connection expires in<select name="days"><option value="7">7 days</option><option selected value="30">30 days</option><option value="90">90 days</option></select></label>
  <small>Edits save immediately. You approve each recording on the device. Video access includes private recordings. Revoke this connection in Settings at any time.</small>`,'Connect')
 try{
  if(form)await auth('itsademo/oauth-grant',{oauth_query:query,workspace:form.workspace,days:Number(form.days),
   permissions:Object.keys(permissions).filter(p=>form[p])})
  await finish(query,!!form)
 }catch(e){notify(e.message)}
}
