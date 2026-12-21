import '/ui.mjs'
import { access } from '/access.mjs'

// OAuth returns to /. Only retain recognized, same-tab Workspace destinations.
// Verification and password reset tokens are handled exclusively by access().
const route=/^#(?:projects|assemble|oauth(?:-consent)?\?[\w.~*%&=+-]{1,16384}|prepare\/[A-Za-z0-9_-]{1,8000}|devices\/[a-f0-9-]{36}|[a-f0-9-]{36}\/[a-f0-9-]{36}(?:\/(?:tools|assemble(?:\/[a-f0-9-]{36})?|edit|queue|recordings|review\/[a-f0-9-]{36}))?)$/
const key='pendingWorkspace'
if(route.test(location.hash))sessionStorage.setItem(key,location.hash)
else if(location.search==='?workspace'||(location.hash&&location.hash!=='#google-error'))sessionStorage.removeItem(key)
if(location.search==='?workspace')history.replaceState(null,'','/'+location.hash)
const changes=new BroadcastChannel('itsademo-platform')
function enter(){
 const pending=sessionStorage.getItem(key)
 const target=route.test(pending)?pending:''
 sessionStorage.removeItem(key)
 location.replace('/workspace'+target)
}
async function resume(){
 const session=await fetch('/auth-session').then(r=>r.ok?r.json():null).catch(()=>null)
 if(session?.signedIn)enter()
 else document.getElementById('access').hidden=false
}
const accountLink=await access(()=>{changes.postMessage('session');enter()})
if(accountLink){
 const accessPanel=document.getElementById('access')
 accessPanel.hidden=false
 const heading=document.getElementById('access-title')
 heading.tabIndex=-1
 const password=document.getElementById('password')
 if(password.autocomplete==='new-password'&&password.offsetWidth)password.focus()
 else heading.focus()
}
else {
 changes.onmessage=resume
 await resume()
}
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
