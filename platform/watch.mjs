const player=document.querySelector('video'),message=document.querySelector('[role=status]')
function unavailable() {
  player.hidden=true
  message.textContent='This recording is unavailable. Ask the owner for a current link.'
}
player.onerror=unavailable
window.onhashchange=()=>location.reload()
try {
  const response=await fetch('/v1/watch',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({token:location.hash.slice(1)}),redirect:'error'})
  if (!response.ok) throw Error()
  player.src=(await response.json()).video
  player.hidden=false
  message.textContent='Public · Anyone with the link can watch.'
} catch {unavailable()}
