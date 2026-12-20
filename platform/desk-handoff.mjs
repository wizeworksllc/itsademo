import {ask,esc,flatten,nameOf,options} from './desk-ui.mjs'
import {readTabDraft} from './model.mjs'

// Treat every link as untrusted. Opening it does not save or execute anything.
export async function reviewProposal(payload,ws){
 let draft
 try{
  if(!/^[A-Za-z0-9_-]{1,8000}$/.test(payload))throw Error()
  const bytes=Uint8Array.from(atob(payload.replaceAll('-','+').replaceAll('_','/')),ch=>ch.charCodeAt(0))
  draft=readTabDraft(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)))
  const url=new URL(draft.url)
  if(url.search||url.hash)throw Error()
 }catch{
  throw Error('This recording link is incomplete or invalid. Ask for a new link or import the project file.')
 }
 const owners=ws.spaces.filter(s=>s.role==='owner')
 const steps=flatten(draft)
 const answer=await ask('Review proposed scenario',`<p><strong>${esc(draft.name)}</strong><br>${esc(new URL(draft.url).href)}</p>
 <details open><summary>${steps.length} ${steps.length===1?'step':'steps'}${steps.some(({item})=>item.action==='signIn')?' · Private sign-in required':''}</summary>
 <ol class="reviewSteps proposalSteps" tabindex="0" aria-label="Steps to review">${steps.map(({item})=>'<li>'+esc(nameOf(item))+(item.input?' · '+esc(item.input):'')+'</li>').join('')}</ol></details>
 <details><summary>Full scenario and narration</summary><code>${esc(JSON.stringify(draft,null,2))}</code></details>
 <label>Save a new scenario in<select name="space">${options(owners.map(s=>[s.id,s.name]),ws.active.id)}</select></label>
 <label class="check"><input type="checkbox" name="choose" checked>Choose a recording device after saving</label>
 <small>Anyone with the link can read this draft. Check for private details before saving. You approve recording separately.</small>`,'Save scenario')
 if(answer&&owners.some(s=>s.id===answer.space))return {space:answer.space,draft,choose:!!answer.choose}
}
