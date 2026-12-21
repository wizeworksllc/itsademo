import { esc,ask,notify } from './desk-ui.mjs'

const permissions={edit:'Create and edit scenarios',record:'See my devices and request recordings',videos:'View and download workspace videos'}
const where=d=>d.kind==='web'?`<strong>${esc(d.name)}</strong>`:
  d.kind==='local'?`an app on this computer (<strong>${esc(d.name)}</strong>)`:`the app that opens <strong>${esc(d.name)}:</strong> links`

// An assistant asked to sign in with OAuth. The owner chooses the workspace,
// permissions and lifetime. Cancel tells the assistant that access was denied.
export async function connectAssistant(id,{api,ws}){
 let request
 try{request=await api('oauth/review',{id})}
 catch(e){notify(e.message);return}
 const owned=ws.spaces.filter(s=>s.role==='owner')
 if(ws.active.role!=='owner'){
  if(!owned.length){notify('Only a workspace owner can connect an assistant.');return}
  return switchTo(owned[0].id,id)
 }
 const name=esc(ws.active.name)
 const picker=owned.length>1?`<label>Workspace<select name="space">${owned.map(s=>
   `<option value="${esc(s.id)}"${s.id===ws.active.id?' selected':''}>${esc(s.name)}</option>`).join('')}</select></label>`:''
 const form=await ask('Connect '+request.client+'?',`<p><strong>${esc(request.client)}</strong> wants to use ItsaDemo! through MCP.
   After you connect, you go back to ${where(request.destination)}. Only connect if you started this in your assistant just now.</p>
  ${picker}
  <p>It can read all scenarios in <strong>${name}</strong>, including URLs and sample text.</p>
  <strong>Additional permissions</strong>
  ${Object.entries(permissions).map(([p,text])=>`<label class="row"><input type="checkbox" name="${p}"${request.requested.includes(p)?' checked':''}> ${text}</label>`).join('')}
  <label>Connection expires in<select name="days"><option value="7">7 days</option><option selected value="30">30 days</option><option value="90">90 days</option></select></label>
  <small>Edits save immediately. You approve each recording on the device. Video access includes private recordings. Revoke this connection in Settings at any time.</small>`,
  'Connect',undefined,el=>{
   const select=el.querySelector('[name=space]')
   if(select)select.onchange=()=>{if(select.value!==ws.active.id)switchTo(select.value,id)}
  })
 let result
 try{
  result=form?await api('oauth/decide',{id,approve:true,days:Number(form.days),permissions:Object.keys(permissions).filter(p=>form[p])}):
   await api('oauth/decide',{id,approve:false})
 }catch(e){notify(e.message);return}
 notify(form?'Connected. Returning to your assistant.':'Declined. Returning to your assistant.')
 location.assign(result.redirect)
}

function switchTo(space,id){
 sessionStorage.setItem('space',space)
 sessionStorage.removeItem('project')
 location.replace('/workspace#authorize/'+id)
}
