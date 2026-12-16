export const maskLimit = 64
export function validatePlan(plan) {
  const {width,height,frames,sha256,ranges} = plan || {}
  if (![width,height,frames].every(v=>Number.isSafeInteger(v) && v>0) ||
      typeof sha256!=='string' || !/^[0-9a-f]{64}$/.test(sha256) ||
      !Array.isArray(ranges) || !ranges.length || ranges.length>maskLimit)
    throw Error('Choose a mask plan with 1 to '+maskLimit+' masks and the original video fingerprint.')
  const normalized = ranges.map(range=>{
    const {first,last,boxes} = range || {}
    if (![first,last].every(Number.isSafeInteger) || first<0 || last<first || last>=frames ||
        !Array.isArray(boxes) || boxes.length!==1) throw Error('Check mask frame ranges.')
    const {x,y,width:w,height:h,color} = boxes[0] || {}
    if (![x,y,w,h].every(Number.isSafeInteger) || x<0 || y<0 || w<1 || h<1 || x+w>width || y+h>height ||
        typeof color!=='string' || !/^#[a-f0-9]{6}$/i.test(color)) throw Error('Check mask position, size and color.')
    return {first,last,boxes:[{x,y,width:w,height:h,color}]}
  })
  return {width,height,frames,sha256,ranges:normalized}
}
