import { createHash } from 'node:crypto'
import { readDraft,toScenario } from '../web/public/model.mjs'

// Both the server and the paired CLI compile the portable editor fields.
// Never accept raw CLI steps, profile paths or file destinations from the API.
export function customRevision(input) {
  const draft=readDraft(input)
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

export function recordingOptions(plan,target,profile,storage) {
  if (!plan) return (profile===undefined || profile===false) && storage===null
  return target==='device' && typeof profile==='boolean' && (!profile || plan.site.startsWith('https://')) &&
    ['workspace','local'].includes(storage)
}

// The CLI marks disabled presentation effects as skipped. Every action that
// interacts with the recorded application must still succeed.
export function stepsComplete(report,draft) {
  return report.steps.every(step=>step.status==='done' || (step.status==='skipped' &&
    ((!draft.zoom && ['focus','wide'].includes(step.action)) || (!draft.highlights && step.action==='highlight'))))
}
