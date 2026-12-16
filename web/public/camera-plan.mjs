// Each key stores a source frame and the center of a crop with the source aspect ratio.
// Retain keys beyond the trim so a split in mid-motion preserves the easing curve.
export const maxKeys=24
export const wide={zoom:1,x:.5,y:.5}
export const limit=(n,lo,hi)=>Math.max(lo,Math.min(hi,n))
export function shot(zoom,x,y) {
  const half=.5/zoom
  return {zoom,x:limit(x,half,1-half),y:limit(y,half,1-half)}
}
export function checkedCamera(clip) {
  const keys=clip.camera
  if (keys===undefined) return {}
  if (clip.card || !Array.isArray(keys) || keys.length>maxKeys)
    throw Error('Use up to 24 camera keyframes per recording clip.')
  if (!keys.length) return {}
  return {camera:keys.map((key,i)=>{
    const {frame,x,y,zoom}=key || {}
    if (!Number.isSafeInteger(frame) || frame<0 || frame>2147483647 || (i && frame<=keys[i-1].frame) ||
        ![x,y,zoom].every(Number.isFinite) || zoom<1 || zoom>3 ||
        [x,y].some(n=>n<.5/zoom-1e-9 || n>1-.5/zoom+1e-9))
      throw Error('Check the order, position and zoom of the camera keyframes.')
    return {frame,x,y,zoom}
  })}
}
export function crop({x,y,zoom}) {
  const size=1/zoom
  return {left:x-size/2,top:y-size/2,right:x+size/2,bottom:y+size/2}
}
// Interpolate the edges instead of magnification to keep the same point
// stationary during a zoom. Match the CLI's smoothstep curve.
export function shotAt(keys,frame) {
  if (!keys?.length) return wide
  const i=keys.findLastIndex(k=>k.frame<=frame)
  if (i<0) return keys[0]
  const a=keys[i],b=keys[i+1]
  if (!b || a.frame===frame) return a
  const t=(frame-a.frame)/(b.frame-a.frame),p=t*t*(3-2*t)
  const zoom=a.zoom===b.zoom?a.zoom:limit(1/((1-p)/a.zoom+p/b.zoom),1,3)
  return shot(zoom,a.x+p*(b.x-a.x),a.y+p*(b.y-a.y))
}
