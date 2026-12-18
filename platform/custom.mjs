import { createHash } from 'node:crypto'
import { readEditable,toScenario } from '../web/public/model.mjs'

// A reference can name only an immutable snapshot, never a path or URL.
export function projectDraft(input) {
  if (!input || typeof input!=='object' || Array.isArray(input)) throw Error('Expected a Workspace project.')
  const {brand,...fields}=input
  const draft=readEditable(fields)
  if (brand!==undefined) {
    if (!brand || Object.keys(brand).length!==2 || typeof brand.id!=='string' || !/^[a-f0-9]{64}$/.test(brand.id) ||
        typeof brand.name!=='string' || !brand.name.trim() || brand.name.length>64) throw Error('Invalid brand reference.')
    draft.brand={name:brand.name,id:brand.id}
  }
  return draft
}

// Both the server and the paired CLI compile the portable editor fields.
// Never accept raw CLI steps, profile paths or file destinations from the API.
export function customRevision(input) {
  const draft=projectDraft(input)
  const scenario=toScenario(draft)
  const url=new URL(scenario.scenes[0].steps[0].url)
  if (url.protocol!=='https:' && !['localhost','127.0.0.1','[::1]'].includes(url.hostname))
    throw Error('Use HTTPS or a local loopback address for a paired recording.')
  const script=JSON.stringify(scenario,null,2)+'\n'
  const id=createHash('sha256').update(script).digest('hex')
  const steps=scenario.scenes.flatMap(s=>s.steps)
  const plan={site:url.origin,steps:steps.length,inputs:steps.filter(s=>['click','select','type'].includes(s.action)).length}
  return {id,project:'studio',draft,script,plan}
}

export function recordingOptions(plan,{target,profile,storage=null,snapshot=null,live=null,controller=null},approved={}) {
  if (controller!==null && (!live || typeof controller!=='string' || !/^B[A-Za-z0-9+/]{86}=$/.test(controller))) return false
  if (live!==null || snapshot!==null) {
    const id=live??snapshot
    return !!plan && (snapshot===null || live===null) && typeof id==='string' &&
      id===(live!==null?approved.live:approved.snapshot) && /^[a-f0-9]{64}$/.test(id) &&
      target==='managed' && (profile===undefined || profile===false) && storage===null
  }
  if (!plan) return (profile===undefined || profile===false) && storage===null
  return target==='device' && typeof profile==='boolean' && (!profile || plan.site.startsWith('https://')) &&
    ['workspace','local'].includes(storage)
}

// The CLI marks disabled presentation effects as skipped. Every action that
// interacts with the recorded application must still succeed.
export function stepsComplete(report,draft) {
  if (draft.brand && report.settings?.brand!==draft.brand.name) return false
  return report.steps.every(step=>step.status==='done' || (step.status==='skipped' &&
    ((!draft.zoom && ['focus','wide'].includes(step.action)) || (!draft.highlights && step.action==='highlight'))))
}
