export const annotationTypes=['text','arrow','callout','highlight','image']
export const overlayImages=new Map()
export const maxAnnotations=8
export const hasText=type=>type==='text' || type==='callout'
export const activeAt=(mark,frame)=>mark.first<=frame && mark.last>=frame
export const labelOf=mark=>mark.text || mark.type[0].toUpperCase()+mark.type.slice(1)
export const clamp=(value,min,max)=>Math.min(max,Math.max(min,value))

// Positions are fractions of the visible source image, excluding any bars.
// Timing uses inclusive source frames, like the trim controls.
export function checkedAnnotations(clip) {
  const marks=clip.annotations
  if (marks===undefined) return {}
  if (clip.card || !Array.isArray(marks) || marks.length>maxAnnotations)
    throw Error('Use up to eight annotations per recording.')
  if (!marks.length) return {}
  return {annotations:marks.map(m=>{
    const {type,first,last,x,y,u,v,size,color,text}=m || {}
    if (!annotationTypes.includes(type) || !Number.isSafeInteger(first) || !Number.isSafeInteger(last) ||
        first<clip.first || last>clip.last || first>last ||
        ![x,y,u,v].every(n=>Number.isFinite(n) && n>=0 && n<=1) ||
        !Number.isInteger(size) || size<50 || size>200 ||
        typeof color!=='string' || !/^#[a-f0-9]{6}$/i.test(color) ||
        (type==='highlight' && (u-x<.00999 || v-y<.00999)) ||
        (type==='arrow' && Math.hypot(u-x,v-y)<.00999))
      throw Error('Check annotation position, style and timing.')
    if (hasText(type) && (typeof text!=='string' || text.length>100 || !text.trim() || /[\x00-\x1f\x7f]/.test(text)))
      throw Error('Give each text label and callout up to 100 characters.')
    if(type==='image'&&(typeof m.asset!=='string'||!/^[a-f0-9]{64}$/.test(m.asset)))throw Error('Choose a valid image.')
    return {type,first,last,x,y,u,v,size,color,...(hasText(type)?{text}:type==='image'?{asset:m.asset}:{})}
  })}
}

export function trimAnnotations(clip) {
  if (!clip.annotations) return
  const marks=clip.annotations.filter(m=>m.last>=clip.first && m.first<=clip.last)
    .map(m=>({...m,first:Math.max(clip.first,m.first),last:Math.min(clip.last,m.last)}))
  if (marks.length) clip.annotations=marks
  else delete clip.annotations
}

// Shared by the editor, join stills and the local FFmpeg worker. Returns the
// painted bounds in pixels so editing handles follow the actual text layout.
export function paintMark(ctx,m,w,h,server=false) {
  const {type,color}=m
  const scale=Math.min(w,h)/810*m.size/100
  const x=m.x*w,y=m.y*h,u=m.u*w,v=m.v*h
  let bounds={x,y,w:u-x,h:v-y}
  ctx.save()
  ctx.lineCap=ctx.lineJoin='round'
  function outlineCurrent(weight) {
    ctx.lineWidth=(weight+4)*scale
    ctx.strokeStyle='#ffffffef'
    ctx.stroke()
    ctx.lineWidth=weight*scale
    ctx.strokeStyle=color
    ctx.stroke()
  }
  function dot(cx,cy,r) {
    ctx.beginPath()
    ctx.arc(cx,cy,r*scale,0,2*Math.PI)
    ctx.fillStyle=color
    ctx.fill()
    ctx.lineWidth=3*scale
    ctx.strokeStyle='#fff'
    ctx.stroke()
  }
  function box(left,top,width,height,radius) {
    ctx.beginPath()
    ctx.roundRect(left,top,width,height,Math.min(radius,width/2,height/2))
  }
  if (type==='image'){
    const image=overlayImages.get(m.asset)
    if(!image)throw Error('Missing overlay image.')
    const ratio=Math.min(w/image.width,h/image.height)*.32*m.size/100
    const width=image.width*ratio,height=image.height*ratio
    bounds={x:clamp(x-width/2,0,w-width),y:clamp(y-height/2,0,h-height),w:width,h:height}
    ctx.drawImage(image,bounds.x,bounds.y,width,height)
  } else if (type==='highlight') {
    box(x,y,u-x,v-y,12*scale)
    ctx.fillStyle=color+'24'
    ctx.fill()
    outlineCurrent(5)
  } else if (type==='arrow') {
    const angle=Math.atan2(v-y,u-x)
    const head=Math.min(32*scale,Math.hypot(u-x,v-y)*.45)
    ctx.beginPath()
    ctx.moveTo(x,y)
    ctx.lineTo(u,v)
    for (const sign of [-1,1]) {
      ctx.moveTo(u,v)
      ctx.lineTo(u-head*Math.cos(angle+sign*.55),v-head*Math.sin(angle+sign*.55))
    }
    outlineCurrent(8)
  } else {
    const callout=type==='callout'
    const pad=16*scale
    let font=(callout?26:34)*scale
    const max=w*.92-2*pad
    const face=()=>{ctx.font=server?font+'px AnnotationInter':'700 '+font+'px Inter'}
    face()
    const lines=[]
    let line=''
    for (const word of (m.text.trim() || 'Label').split(/\s+/)) {
      if (line && ctx.measureText(line+' '+word).width>max) {
        lines.push(line)
        line=''
      }
      line+=line?' '+word:word
    }
    lines.push(line)
    const widest=Math.max(...lines.map(s=>ctx.measureText(s).width),1)
    font*=Math.min(1,max/widest,(h*.85-pad*2)/(lines.length*font*1.25))
    face()
    const bw=Math.min(w*.92,Math.max(...lines.map(s=>ctx.measureText(s).width))+pad*2)
    const bh=lines.length*font*1.25+1.4*pad
    const left=clamp(x-bw/2,0,w-bw),top=clamp(y-bh/2,0,h-bh)
    bounds={x:left,y:top,w:bw,h:bh}
    if (callout) {
      ctx.beginPath()
      ctx.moveTo(left+bw/2,top+bh/2)
      ctx.lineTo(u,v)
      outlineCurrent(4)
      dot(u,v,10)
    }
    ctx.shadowColor='#10131d36'
    ctx.shadowBlur=18*scale
    ctx.shadowOffsetY=4*scale
    box(left,top,bw,bh,11*scale)
    ctx.fillStyle=callout?'#ffffff':'#161820f5'
    ctx.fill()
    ctx.shadowColor='transparent'
    ctx.clip()
    ctx.fillStyle=color
    ctx.fillRect(left,top,6*scale,bh)
    ctx.fillStyle=callout?'#191b21':'#fff'
    ctx.textAlign='center'
    ctx.textBaseline='middle'
    lines.forEach((s,i)=>ctx.fillText(s,left+bw/2+2*scale,top+bh/2+(i-(lines.length-1)/2)*font*1.25))
  }
  ctx.restore()
  return bounds
}
