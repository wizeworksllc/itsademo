// Use the same access controls for recent recordings and the full Studio library.
export function watchAccess(controls,post,changed) {
  controls.innerHTML=`<div><b id="audience-label"></b><small id="audience-note" role="status"></small></div>
    <button id="copy-watch-link" class="btn secondary" hidden>Copy link</button>
    <button id="change-access" class="btn secondary"></button>
    <input id="watch-url" aria-label="Public watch link" readonly hidden>`
  const $=id=>controls.querySelector('#'+id)
  let reviewing
  async function sharing(id,visibility) {
    const request=reviewing={id}
    const toggle=$('change-access'),copy=$('copy-watch-link'),note=$('audience-note'),url=$('watch-url')
    controls.hidden=false
    toggle.hidden=copy.hidden=url.hidden=true
    url.value=''
    $('audience-label').textContent='Checking access…'
    note.textContent=''
    try {
      const data=await post('jobs/'+id+'/visibility',{visibility})
      const shared=data.visibility==='public'
      // A visibility change can finish after the reviewer closes the dialog.
      if (visibility) await changed(id,shared)
      if (reviewing!==request) return
      $('audience-label').textContent=shared?'Public · Anyone with the link':'Private · Workspace only'
      note.textContent=shared?'Anyone with the link can watch. The video is unlisted.':'Only members of this workspace can watch.'
      toggle.hidden=false
      toggle.textContent=shared?'Make private':'Create public link'
      toggle.onclick=()=>sharing(id,shared?'private':'public')
      copy.hidden=!shared
      copy.onclick=async()=>{
        try {
          await navigator.clipboard.writeText(data.url)
          if (reviewing===request) note.textContent='Public watch link copied.'
        } catch {
          if (reviewing!==request) return
          url.hidden=false
          url.value=data.url
          url.select()
          note.textContent='Copy the selected link.'
        }
      }
    } catch {
      if (reviewing!==request) return
      $('audience-label').textContent='Access unconfirmed'
      toggle.hidden=false
      toggle.textContent='Check access'
      toggle.onclick=()=>sharing(id)
    }
  }
  return {show:sharing,close(){
    reviewing=null
    controls.hidden=true
    $('watch-url').value=''
    $('copy-watch-link').onclick=$('change-access').onclick=null
  }}
}
