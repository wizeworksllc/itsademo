import { createHash } from 'node:crypto'
import { sample,toScenario } from '../web/public/model.mjs'
import { projectDraft } from './custom.mjs'
import { defaults } from '../web/public/brand-kit.mjs'

// Only presentation switches and an immutable kit may accompany the sample.
// The runner still rebuilds every URL, action and selector independently.
export function presentation(draft) {
  if (!draft) return null
  return {...(draft.brand?{brand:draft.brand}:{}),...Object.fromEntries(defaults.map(key=>[key,draft[key]]))}
}
export function forma(origin,name='Create a project',example='Brand refresh',style=null) {
  const draft=projectDraft({...sample(origin,example),...presentation(style)})
  if (![name,example].every(value=>typeof value==='string' && value===value.trim() &&
      value.length>0 && value.length<=60 && !/[\x00-\x1f\x7f]/.test(value)))
    throw Object.assign(Error('Use 1 to 60 characters for each name.'),{status:400})
  draft.name=name
  const script=JSON.stringify(toScenario(draft),null,2)+'\n'
  const id=createHash('sha256').update(script).digest('hex')
  return {id,project:'forma',draft,script}
}
