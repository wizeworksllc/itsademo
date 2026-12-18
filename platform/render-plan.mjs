import { cuts,totalFrames } from '../web/public/cut-plan.mjs'
import { captionPlan } from '../web/public/caption-plan.mjs'
import { mixPlan } from '../web/public/mix-plan.mjs'

export function normalize(input,draft=false) {
  const clips=draft && input.clips?.length===0?[]:cuts(input.clips,true,{allowCardsOnly:draft})
  const mix=mixPlan(input.mix)
  if (mix?.voice || mix?.music) throw Error('External tracks require local Workspace.')
  const captions=captionPlan(input.captions)
  const follow=input.follow?.captions?{captions:true}:undefined
  if (totalFrames(clips)>108000) throw Error('Keep a workspace video under one hour.')
  return {clips,mix,captions,follow}
}
