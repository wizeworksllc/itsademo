// The editor and worker draw in the same 1440 × 810 design space.
export function paintCard(ctx,kit,images,card,index,server=false) {
  const {accent,ink,font} = kit
  const w=ctx.canvas.width,h=ctx.canvas.height
  const scale=Math.min(w/1440,h/810)
  ctx.save()
  const fill=(color,x,y,width,height)=>{
    ctx.fillStyle=color
    ctx.fillRect(x,y,width,height)
  }
  fill(card.card==='divider'?ink:'#ffffff',0,0,w,h)
  ctx.translate((w-1440*scale)/2,(h-810*scale)/2)
  ctx.scale(scale,scale)
  ctx.imageSmoothingQuality='high'
  function art(img,x,y,maxW,maxH,center=false) {
    const factor=Math.min(maxW/img.width,maxH/img.height)
    const width=img.width*factor,height=img.height*factor
    ctx.drawImage(img,x-(center?width/2:0),y-height/2,width,height)
  }
  function face(px,bold) {
    const weight=bold && font==='Montserrat'?800:700
    ctx.font=server ? px+'px Card'+font+weight : weight+' '+px+'px '+font
  }
  function line(value,x,y,size,max,color,bold=false,center=false) {
    if (!value) return
    face(size,bold)
    const width=ctx.measureText(value).width
    if (width>max) face(size*max/width,bold)
    ctx.textAlign=center?'center':'left'
    ctx.textBaseline='middle'
    ctx.fillStyle=color
    ctx.fillText(value,x,y)
  }
  function heading(x,y,size,max,color,center=false) {
    const value=card.title.trim()
    face(size,true)
    let lines=[value]
    if (ctx.measureText(value).width>max*1.08) {
      const breaks=[...value.matchAll(/\s+/g)].map(m=>m.index)
      const width=s=>ctx.measureText(s).width
      const split=breaks.sort((a,b)=>Math.abs(width(value.slice(0,a))-width(value.slice(a)))-
        Math.abs(width(value.slice(0,b))-width(value.slice(b))))[0]
      if (split) lines=[value.slice(0,split),value.slice(split).trimStart()]
    }
    const fit=Math.min(size,...lines.map(l=>size*max/(ctx.measureText(l).width||1)))
    const gap=fit*1.09
    const bottom=y+(lines.length-1)*gap/2
    lines.forEach((text,i)=>line(text,x,bottom-(lines.length-1-i)*gap,fit,max,color,true,center))
    return bottom+fit*.58
  }
  if (card.card==='opening') {
    art(images.logo,112,122,285,90)
    const max=images.mark?715:1216
    const bottom=heading(112,396,100,max,ink)
    line(card.subtitle.trim(),112,bottom+61,38,max,accent)
    if (images.mark) {
      const cx=1104
      ctx.strokeStyle=accent
      ctx.lineWidth=7
      ctx.lineCap='round'
      for (const sign of [-1,1]) {
        const x=cx+sign*225,y=405+sign*253
        ctx.beginPath()
        ctx.moveTo(x-sign*65,y)
        ctx.arcTo(x,y,x,y-sign*65,25)
        ctx.lineTo(x,y-sign*65)
        ctx.stroke()
      }
      art(images.mark,cx,405,350,380,true)
    }
  } else if (card.card==='divider') {
    const rgb=ink.slice(1).match(/../g).map(c=>parseInt(c,16))
    const text=rgb[0]*.299+rgb[1]*.587+rgb[2]*.114>155?'#111214':'#ffffff'
    fill(accent,112,148,100,13)
    line(String(index+1).padStart(2,'0'),112,224,42,230,text)
    const bottom=heading(112,425,98,1216,text)
    line(card.subtitle.trim(),112,bottom+59,38,1216,text)
    fill(accent,0,792,1440,18)
  } else {
    art(images.logo,720,272,560,166,true)
    const bottom=heading(720,475,68,1216,ink,true)
    line(card.subtitle.trim(),720,bottom+54,36,1216,accent,false,true)
  }
  ctx.restore()
}
