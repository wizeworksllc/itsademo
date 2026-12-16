import { createHash } from 'node:crypto'
import { sample,toScenario } from '../web/public/model.mjs'

// Both sides independently rebuild the same three scenes. The only author
// inputs are the walkthrough title and the text typed into the sample form.
export function forma(origin,name='Create a project',example='Brand refresh') {
  const draft=sample(origin,example)
  if (![name,example].every(value=>typeof value==='string' && value===value.trim() &&
      value.length>0 && value.length<=60 && !/[\x00-\x1f\x7f]/.test(value)))
    throw Object.assign(Error('Use 1 to 60 characters for each name.'),{status:400})
  draft.name=name
  const script=JSON.stringify(toScenario(draft),null,2)+'\n'
  const id=createHash('sha256').update(script).digest('hex')
  return {id,project:'forma',draft,script}
}
