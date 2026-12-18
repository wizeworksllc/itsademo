import { cuts,totalFrames } from '../web/public/cut-plan.mjs'
import { captionPlan } from '../web/public/caption-plan.mjs'
import { mixPlan } from '../web/public/mix-plan.mjs'

export function normalize(input,draft=false) {
  const clips=draft && input.clips?.length===0?[]:cuts(input.clips,true,{allowCardsOnly:draft})
  const mix=mixPlan(input.mix)
  const captions=captionPlan(input.captions)
  const links=['captions','voice','music'].filter(k=>input.follow?.[k]===true)
  const follow=links.length?Object.fromEntries(links.map(k=>[k,true])):undefined
  if (totalFrames(clips)>108000) throw Error('Keep a workspace video under one hour.')
  const plan={clips,mix,captions,follow}
  assetsOf(plan)
  return plan
}

export function assetsOf(plan){
  const refs=new Map()
  for(const key of ['music','voice']){
    const t=plan.mix?.[key]
    if(!t)continue
    if(t.id!==t.sha256||t.samples*4>32*1024**2)throw Error('Invalid audio track.')
    refs.set(t.id,{digest:t.id,kind:'audio',size:t.samples*4})
  }
  for(const c of plan.clips)for(const m of c.annotations||[])if(m.type==='image')
    refs.set(m.asset,{kind:'image',digest:m.asset})
  if(refs.size>16)throw Error('Use up to 16 different media files per edit.')
  return [...refs.values()]
}
