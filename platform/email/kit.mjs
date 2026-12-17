// The "On Air" email look: a dark broadcast hero, a light body and a dark
// footer. Email clients ignore most modern CSS, so the layout is tables with
// inline styles. Only the fonts and the phone rules live in <style>; clients
// that drop it still get a readable email in Arial.
//
// Every value a template passes in is plain text, and this file escapes it.
// The only markup a template controls is what these helpers build.

export const brand={red:'#d92d32',ink:'#202124',body:'#3c4043',muted:'#5f6368',
  dim:'#9aa0a6',soft:'#c9cdd2',track:'#3c4043',page:'#f1f1f1',panel:'#f5f5f5',
  line:'#e9e9e9',white:'#ffffff',amberBg:'#fef3e2',amber:'#8a4b08',screen:'#2c2d30',
  failBg:'#fdecec',failLine:'#f5c2c3',failInk:'#8f1d21'}

// The marketing site serves the fonts and the logo mark.
export const ASSETS='https://itsademo.app'

const sans="Inter,'Helvetica Neue',Arial,sans-serif"
const head="Montserrat,'Helvetica Neue',Arial,sans-serif"
const mono="'JetBrains Mono',SFMono-Regular,Menlo,Consolas,monospace"

const entities={'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}
export const esc=value=>String(value).replace(/[&<>"']/g,c=>entities[c])

function href(url) {
  const parsed=new URL(url)
  if (!['https:','http:'].includes(parsed.protocol)) throw Error('Email links must use http or https.')
  return esc(parsed.href)
}

const table=(attrs='')=>`<table role="presentation" cellpadding="0" cellspacing="0"${attrs}>`
const full=(style='')=>table(` width="100%"${style?` style="${style}"`:''}`)
const mark=(assets,size)=>`<img src="${esc(assets)}/email/mark.png" width="${size}" height="${Math.round(size*105/96)}" alt="" style="display:block;border:0;outline:none">`
// U+FE0E keeps iOS from drawing these symbols as emoji.
const icons={play:'&#9654;&#xFE0E;',retry:'&#8635;&#xFE0E;'}

function header(assets,pill) {
  return `<tr><td class="px" style="background:${brand.ink};padding:22px 28px 0">
${full()}<tr>
<td style="vertical-align:middle">${table()}<tr>
<td style="vertical-align:middle;padding-right:10px">${mark(assets,26)}</td>
<td style="vertical-align:middle;font-family:${head};font-weight:800;font-size:20px;line-height:24px;color:${brand.white}">ItsaDemo<span style="color:${brand.red}">!</span></td>
</tr></table></td>
<td align="right" style="vertical-align:middle">${table(' style="border-collapse:separate"')}<tr>
<td style="border:1px solid ${brand.red};border-radius:999px;padding:5px 12px;font-family:${mono};font-size:12px;line-height:14px;letter-spacing:1px;color:${brand.white};white-space:nowrap"><span style="color:${brand.red}">&#9679;</span>&nbsp;${esc(pill)}</td>
</tr></table></td>
</tr></table></td></tr>`
}

// A red corner of the camera viewfinder. Borders on an empty cell draw in
// every client, Outlook too.
const corner=sides=>`<td width="26" height="26" style="width:26px;height:26px;font-size:0;line-height:0;${sides.map(s=>`border-${s}:3px solid ${brand.red}`).join(';')}">&nbsp;</td>`
const gap='<td style="font-size:0;line-height:0">&nbsp;</td>'

function viewfinder(inner,padding) {
  return `${full()}
<tr>${corner(['top','left'])}${gap}${corner(['top','right'])}</tr>
<tr><td colspan="3" class="vf" style="padding:${padding}">${inner}</td></tr>
<tr>${corner(['bottom','left'])}${gap}${corner(['bottom','right'])}</tr>
</table>`
}

const labels=(left,right)=>`${full()}<tr>
<td style="font-family:${mono};font-size:12px;line-height:16px;letter-spacing:1px;color:${brand.dim}">${esc(left)}</td>
<td align="right" style="font-family:${mono};font-size:12px;line-height:16px;letter-spacing:1px;color:${brand.dim}">${esc(right)}</td>
</tr></table>`

function headline({lines,accent,size=46,own=false},top=18) {
  const text=lines.map(esc).join('<br>')+(lines.length?(own?'<br>':' '):'')+'<span style="color:'+brand.red+'">'+esc(accent)+'</span>'
  return `<h1 class="h1" style="margin:${top}px 0 14px;font-family:${head};font-weight:800;font-size:${size}px;line-height:${Math.round(size*1.05)}px;letter-spacing:-1px;color:${brand.white}">${text}</h1>`
}

const lede=text=>`<p style="margin:0;font-family:${sans};font-size:16px;line-height:25px;color:${brand.soft}">${esc(text)}</p>`

// The video screen: a frame from the video when there is one, or a drawn dark
// 16:9 screen with a play button. The frame has its play button drawn in.
function poster({title,length,image,url}) {
  const screen=image?
    `<tr><td style="padding:0"><img src="${image==='cid:recording-still'?image:href(image)}" width="516" alt="${esc('Play '+title)}" style="display:block;width:100%;height:auto;border:0;border-radius:8px 8px 0 0"></td></tr>`:
    `<tr><td align="center" height="226" style="height:226px;vertical-align:middle">${table(' style="border-collapse:separate"')}<tr>
<td width="76" height="76" align="center" style="width:76px;height:76px;background:${brand.red};border-radius:38px;font-family:${sans};font-size:28px;line-height:76px;color:${brand.white}">${icons.play}</td>
</tr></table></td></tr>`
  return `<a href="${href(url)}" target="_blank" style="text-decoration:none;display:block">${full('background:'+brand.screen+';border-radius:8px;border-collapse:separate')}
${screen}
<tr><td style="padding:${image?'12px':'0'} 14px 12px">${full()}<tr>
<td style="font-family:${mono};font-size:12px;line-height:16px;color:${brand.dim}">${esc(title)}</td>
<td align="right">${table(' style="border-collapse:separate"')}<tr><td style="background:${brand.ink};border-radius:4px;padding:4px 8px;font-family:${mono};font-size:12px;line-height:14px;color:${brand.white}">${esc(length)}</td></tr></table></td>
</tr></table></td></tr>
</table></a>`
}

function timeline({steps,at}) {
  const done=Math.round(at*100)
  const bar=(width,color)=>width?`<td width="${width}%" style="padding:4px 0">${full()}<tr><td height="6" style="height:6px;font-size:0;line-height:0;background:${color};border-radius:3px">&nbsp;</td></tr></table></td>`:''
  const align=index=>index===0?'left':index===steps.length-1?'right':'center'
  const markOf=step=>step.done?' &#10003;':step.failed?' &#10005;':step.current?' &#9679;':''
  return `${full('margin-top:26px;border-collapse:separate')}<tr>
${bar(done,brand.red)}
<td width="14" height="14" style="width:14px;min-width:14px;height:14px;font-size:0;line-height:0;background:${brand.red};border-radius:7px">&nbsp;</td>
${bar(100-done,brand.track)}
</tr></table>
${full('margin-top:10px')}<tr>
${steps.map((step,index)=>`<td align="${align(index)}" style="font-family:${mono};font-size:11px;line-height:14px;letter-spacing:0.5px;color:${step.current?brand.white:brand.dim}">${esc(step.label.toUpperCase())}${markOf(step)}</td>`).join('\n')}
</tr></table>`
}

function hero(h) {
  const top=h.poster?
    labels(h.scene,h.clock)+'<div style="height:14px;line-height:14px;font-size:0">&nbsp;</div>'+viewfinder(poster(h.poster),'2px 14px')+headline(h.headline,24)+lede(h.lede):
    viewfinder(labels(h.scene,h.clock)+headline(h.headline)+lede(h.lede),'10px 32px 8px')
  return `<tr><td class="px" style="background:${brand.ink};padding:28px 28px 36px">
${top}
${timeline(h.timeline)}
</td></tr>`
}

// ---- Body blocks. Each returns table rows for the body column.

const row=(inner,top=16)=>`<tr><td style="padding-top:${top}px">${inner}</td></tr>`

function button({label,url,icon},primary) {
  const glyph=icon?icons[icon]+'&nbsp;&nbsp;':''
  return primary?
    `${table()}<tr><td style="background:${brand.red};border-radius:8px"><a href="${href(url)}" target="_blank" style="display:inline-block;padding:16px 28px;font-family:${sans};font-size:16px;line-height:20px;font-weight:700;color:${brand.white};text-decoration:none;border-radius:8px">${glyph}${esc(label)}</a></td></tr></table>`:
    `${table(' style="border-collapse:separate"')}<tr><td style="border:2px solid ${brand.ink};border-radius:8px"><a href="${href(url)}" target="_blank" style="display:inline-block;padding:14px 24px;font-family:${sans};font-size:16px;line-height:20px;font-weight:700;color:${brand.ink};text-decoration:none;border-radius:8px">${esc(label)}</a></td></tr></table>`
}

const blocks={
  p:({text})=>`<tr><td style="padding-top:16px;font-family:${sans};font-size:16px;line-height:26px;color:${brand.body}">${esc(text)}</td></tr>`,
  buttons({primary,secondary,chip}) {
    const cells=[button(primary,true),secondary && button(secondary,false),
      chip && `${table()}<tr><td style="background:${brand.amberBg};border-radius:999px;padding:7px 12px;font-family:${sans};font-size:13px;line-height:16px;font-weight:600;color:${brand.amber};white-space:nowrap">${esc(chip)}</td></tr></table>`].filter(Boolean)
    return row(`${table()}<tr>${cells.map((cell,i)=>`<td class="stack" style="vertical-align:middle;${i<cells.length-1?'padding-right:12px':''}">${cell}</td>`).join('')}</tr></table>`,24)
  },
  fallback:({url})=>`<tr><td style="padding-top:20px;font-family:${sans};font-size:13px;line-height:20px;color:${brand.muted}">Button not working? Paste this link into your browser:</td></tr>
${row(`${full()}<tr><td style="background:${brand.panel};border:1px solid ${brand.line};border-radius:8px;padding:12px 14px;font-family:${mono};font-size:12px;line-height:18px;color:${brand.body};word-break:break-all">${esc(url)}</td></tr></table>`,8)}`,
  details:({rows})=>row(`${full('border:1px solid '+brand.line+';border-collapse:separate;border-radius:10px')}
${rows.map(([key,value],i)=>`<tr><td style="padding:11px 16px;${i?'border-top:1px solid '+brand.line+';':''}font-family:${sans};font-size:14px;line-height:20px;color:${brand.muted}">${esc(key)}</td>
<td align="right" style="padding:11px 16px;${i?'border-top:1px solid '+brand.line+';':''}font-family:${sans};font-size:14px;line-height:20px;font-weight:600;color:${brand.ink}">${esc(value)}</td></tr>`).join('\n')}
</table>`),
  status:({title,text,meta})=>row(`${full('background:'+brand.failBg+';border:1px solid '+brand.failLine+';border-collapse:separate;border-radius:10px')}<tr>
<td width="28" style="padding:16px 0 16px 18px;vertical-align:top">${table(' style="border-collapse:separate"')}<tr><td width="28" height="28" align="center" style="width:28px;height:28px;background:${brand.red};border-radius:14px;font-family:${sans};font-size:14px;line-height:28px;font-weight:700;color:${brand.white}">&#10005;</td></tr></table></td>
<td style="padding:16px 18px 16px 14px;vertical-align:top">
<div style="font-family:${sans};font-size:15px;line-height:22px;font-weight:700;color:${brand.failInk}">${esc(title)}</div>
<div style="padding-top:4px;font-family:${sans};font-size:14px;line-height:21px;color:${brand.body}">${esc(text)}</div>
<div style="padding-top:6px;font-family:${mono};font-size:12px;line-height:16px;color:${brand.muted}">${esc(meta)}</div>
</td></tr></table>`),
  steps:({items})=>row(`${full()}
${items.map(([title,text],i)=>`<tr><td width="56" style="width:56px;padding:14px 0;border-top:1px solid ${brand.line};vertical-align:top;font-family:${head};font-weight:800;font-size:26px;line-height:26px;color:${brand.red}">${String(i+1).padStart(2,'0')}</td>
<td style="padding:14px 0;border-top:1px solid ${brand.line};vertical-align:top"><div style="font-family:${sans};font-size:16px;line-height:22px;font-weight:700;color:${brand.ink}">${esc(title)}</div>
<div style="padding-top:4px;font-family:${sans};font-size:14px;line-height:21px;color:${brand.muted}">${esc(text)}</div></td></tr>`).join('\n')}
</table>`),
  callout:({kicker,title,text,link})=>row(`${full('background:'+brand.panel+';border:1px solid '+brand.line+';border-collapse:separate;border-radius:12px')}<tr><td style="padding:20px 22px">
<div style="font-family:${mono};font-size:11px;line-height:14px;letter-spacing:1px;color:${brand.red}">${esc(kicker)}</div>
<div style="padding-top:8px;font-family:${head};font-weight:700;font-size:18px;line-height:24px;color:${brand.ink}">${esc(title)}</div>
<div style="padding-top:8px;font-family:${sans};font-size:14px;line-height:21px;color:${brand.body}">${esc(text)}</div>
<div style="padding-top:10px"><a href="${href(link.url)}" target="_blank" style="font-family:${sans};font-size:14px;line-height:20px;font-weight:700;color:${brand.red};text-decoration:none">${esc(link.label)} &rarr;</a></div>
</td></tr></table>`,24)
}

function footer(assets,{why,links}) {
  return `<tr><td class="px" style="background:${brand.ink};padding:30px 44px 32px">
${table()}<tr>
<td style="vertical-align:middle;padding-right:12px">${mark(assets,24)}</td>
<td style="vertical-align:middle;font-family:${head};font-weight:700;font-size:15px;line-height:20px;color:${brand.white}">Record. Script. Edit. Share.</td>
</tr></table>
<p style="margin:14px 0 0;font-family:${sans};font-size:13px;line-height:20px">${links.map(([label,url])=>`<a href="${href(url)}" target="_blank" style="color:${brand.white};text-decoration:underline">${esc(label)}</a>`).join('&nbsp;&nbsp;&nbsp;&nbsp;')}</p>
<p style="margin:14px 0 0;font-family:${sans};font-size:12px;line-height:19px;color:${brand.dim}">${esc(why)}</p>
</td></tr>`
}

function fonts(assets) {
  const face=(family,weight,file)=>`@font-face{font-family:'${family}';font-style:normal;font-weight:${weight};src:url('${esc(assets)}/${file}.woff2') format('woff2')}`
  return [face('Montserrat',700,'montserrat-700'),face('Montserrat',800,'montserrat-800'),
    face('Inter',400,'inter-400'),face('Inter',500,'inter-500'),face('Inter',700,'inter-700')].join('\n')
}

// Pad the preview text so clients do not fill the inbox line with body copy.
const filler='&#847;&zwnj;&nbsp;'.repeat(60)

// email: {subject, preheader, pill, hero, greeting, blocks, note, why, links}
export function layout(email,{assets=ASSETS}={}) {
  const body=email.blocks.map(block=>blocks[block.type](block)).join('\n')
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${esc(email.subject)}</title>
<style>
${fonts(assets)}
body{margin:0;padding:0;width:100%;-webkit-text-size-adjust:100%}
table{border-collapse:collapse}
a[x-apple-data-detectors]{color:inherit!important;text-decoration:none!important}
@media (max-width:620px){
.container{width:100%!important}
.px{padding-left:20px!important;padding-right:20px!important}
.vf{padding-left:16px!important;padding-right:16px!important}
.h1{font-size:36px!important;line-height:39px!important}
.stack{display:block!important;padding:0 0 12px 0!important}
}
</style>
</head>
<body style="margin:0;padding:0;background:${brand.page}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${brand.page}">${esc(email.preheader)}${filler}</div>
${full('background:'+brand.page)}<tr><td align="center" style="padding:32px 12px">
${table(` class="container" width="600" style="width:600px;max-width:600px;background:${brand.white};border-radius:16px;overflow:hidden"`)}
${header(assets,email.pill??'ON AIR')}
${hero(email.hero)}
<tr><td class="px" style="padding:40px 44px 36px">
${full()}
<tr><td style="font-family:${sans};font-size:18px;line-height:26px;font-weight:600;color:${brand.ink}">${esc(email.greeting)}</td></tr>
${body}
${email.note?row(`${full()}<tr><td style="border-top:1px solid ${brand.line};padding-top:18px;font-family:${sans};font-size:13px;line-height:20px;color:${brand.muted}">${esc(email.note)}</td></tr></table>`,24):''}
</table></td></tr>
${footer(assets,email)}
</table>
</td></tr></table>
</body>
</html>
`
}

const textOf={
  p:({text})=>[text],
  buttons:({primary,secondary,chip})=>[primary.label+':',primary.url,...secondary?[secondary.label+': '+secondary.url]:[],...chip?[chip+'.']:[]],
  fallback:()=>[],
  details:({rows})=>rows.map(([key,value])=>key+': '+value),
  status:({title,text,meta})=>[title,text,meta],
  steps:({items})=>items.map(([title,text],i)=>(i+1)+'. '+title+': '+text),
  callout:({title,text,link})=>[title,text,link.label+': '+link.url]
}

// The plain-text part: every client that blocks HTML, and screen readers that
// prefer it, get the same words.
export function plain(email) {
  const body=email.blocks.map(block=>textOf[block.type](block)).filter(lines=>lines.length)
  return [email.subject,'',email.greeting,'',...body.flatMap(lines=>[...lines,'']),
    ...email.note?[email.note,'']:[],'--',
    'ItsaDemo! Record. Script. Edit. Share.',...email.links.map(([label,url])=>label+': '+url),'',email.why].join('\n')
}
