// The "On Air" email look: a dark broadcast hero, a light body and a dark
// footer. Email clients ignore most modern CSS, so the layout is tables with
// inline styles. Only the fonts and the phone rules live in <style>; clients
// that drop it still get a readable email in Arial.
//
// Every value a template passes in is plain text, and this file escapes it.
// The only markup a template controls is what these helpers build.

export const brand={red:'#d92d32',ink:'#202124',body:'#3c4043',muted:'#5f6368',
  dim:'#9aa0a6',soft:'#c9cdd2',track:'#3c4043',page:'#f1f1f1',panel:'#f5f5f5',
  line:'#e9e9e9',white:'#ffffff',amberBg:'#fef3e2',amber:'#8a4b08'}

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

const mark=(assets,size)=>`<img src="${esc(assets)}/email/mark.png" width="${size}" height="${Math.round(size*105/96)}" alt="" style="display:block;border:0;outline:none">`

function header(assets) {
  return `<tr><td class="px" style="background:${brand.ink};padding:22px 28px 0">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td style="vertical-align:middle"><table role="presentation" cellpadding="0" cellspacing="0"><tr>
<td style="vertical-align:middle;padding-right:10px">${mark(assets,26)}</td>
<td style="vertical-align:middle;font-family:${head};font-weight:800;font-size:20px;line-height:24px;color:${brand.white}">ItsaDemo<span style="color:${brand.red}">!</span></td>
</tr></table></td>
<td align="right" style="vertical-align:middle"><table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:separate"><tr>
<td style="border:1px solid ${brand.red};border-radius:999px;padding:5px 12px;font-family:${mono};font-size:12px;line-height:14px;letter-spacing:1px;color:${brand.white};white-space:nowrap"><span style="color:${brand.red}">&#9679;</span>&nbsp;ON AIR</td>
</tr></table></td>
</tr></table></td></tr>`
}

// A red corner of the camera viewfinder. Borders on an empty cell draw in
// every client, Outlook too.
const corner=sides=>`<td width="26" height="26" style="width:26px;height:26px;font-size:0;line-height:0;${sides.map(s=>`border-${s}:3px solid ${brand.red}`).join(';')}">&nbsp;</td>`

function timeline({steps,at}) {
  const done=Math.round(at*100)
  const bar=(width,color)=>`<td width="${width}%" style="padding:4px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td height="6" style="height:6px;font-size:0;line-height:0;background:${color};border-radius:3px">&nbsp;</td></tr></table></td>`
  const align=index=>index===0?'left':index===steps.length-1?'right':'center'
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:26px;border-collapse:separate"><tr>
${bar(done,brand.red)}
<td width="14" height="14" style="width:14px;min-width:14px;height:14px;font-size:0;line-height:0;background:${brand.red};border-radius:7px">&nbsp;</td>
${bar(100-done,brand.track)}
</tr></table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:10px"><tr>
${steps.map((step,index)=>`<td align="${align(index)}" style="font-family:${mono};font-size:11px;line-height:14px;letter-spacing:0.5px;color:${step.current?brand.white:brand.dim}">${esc(step.label.toUpperCase())}${step.done?' &#10003;':step.current?' &#9679;':''}</td>`).join('\n')}
</tr></table>`
}

function hero({scene,clock,lines,accent,lede,timeline:steps}) {
  const headline=lines.map(esc).join('<br>')+' <span style="color:'+brand.red+'">'+esc(accent)+'</span>'
  return `<tr><td class="px" style="background:${brand.ink};padding:28px 28px 36px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">
<tr>${corner(['top','left'])}<td style="font-size:0;line-height:0">&nbsp;</td>${corner(['top','right'])}</tr>
<tr><td colspan="3" class="vf" style="padding:10px 32px 8px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td style="font-family:${mono};font-size:12px;line-height:16px;letter-spacing:1px;color:${brand.dim}">${esc(scene)}</td>
<td align="right" style="font-family:${mono};font-size:12px;line-height:16px;letter-spacing:1px;color:${brand.dim}">${esc(clock)}</td>
</tr></table>
<h1 class="h1" style="margin:18px 0 14px;font-family:${head};font-weight:800;font-size:46px;line-height:48px;letter-spacing:-1px;color:${brand.white}">${headline}</h1>
<p style="margin:0;font-family:${sans};font-size:16px;line-height:25px;color:${brand.soft}">${esc(lede)}</p>
</td></tr>
<tr>${corner(['bottom','left'])}<td style="font-size:0;line-height:0">&nbsp;</td>${corner(['bottom','right'])}</tr>
</table>
${timeline(steps)}
</td></tr>`
}

function action({label,url,expires}) {
  return `<tr><td style="padding-top:20px">
<table role="presentation" cellpadding="0" cellspacing="0"><tr>
<td class="stack" style="vertical-align:middle;padding-right:14px">
<table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="background:${brand.red};border-radius:8px">
<a href="${href(url)}" target="_blank" style="display:inline-block;padding:16px 28px;font-family:${sans};font-size:16px;line-height:20px;font-weight:700;color:${brand.white};text-decoration:none;border-radius:8px">&#9654;&#xFE0E;&nbsp;&nbsp;${esc(label)}</a>
</td></tr></table></td>
<td class="stack" style="vertical-align:middle"><table role="presentation" cellpadding="0" cellspacing="0"><tr>
<td style="background:${brand.amberBg};border-radius:999px;padding:7px 12px;font-family:${sans};font-size:13px;line-height:16px;font-weight:600;color:${brand.amber};white-space:nowrap">${esc(expires)}</td>
</tr></table></td>
</tr></table></td></tr>
<tr><td style="padding-top:20px;font-family:${sans};font-size:13px;line-height:20px;color:${brand.muted}">Button not working? Paste this link into your browser:</td></tr>
<tr><td style="padding-top:8px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td style="background:${brand.panel};border:1px solid ${brand.line};border-radius:8px;padding:12px 14px;font-family:${mono};font-size:12px;line-height:18px;color:${brand.body};word-break:break-all">${esc(url)}</td>
</tr></table></td></tr>`
}

function footer(assets,{why,links}) {
  return `<tr><td class="px" style="background:${brand.ink};padding:30px 44px 32px">
<table role="presentation" cellpadding="0" cellspacing="0"><tr>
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

// email: {subject, preheader, hero, greeting, paragraphs, action, note, why, links}
export function layout(email,{assets=ASSETS}={}) {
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
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${brand.page}"><tr><td align="center" style="padding:32px 12px">
<table role="presentation" class="container" width="600" cellpadding="0" cellspacing="0" style="width:600px;max-width:600px;background:${brand.white};border-radius:16px;overflow:hidden">
${header(assets)}
${hero(email.hero)}
<tr><td class="px" style="padding:40px 44px 36px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">
<tr><td style="font-family:${sans};font-size:18px;line-height:26px;font-weight:600;color:${brand.ink}">${esc(email.greeting)}</td></tr>
${email.paragraphs.map(text=>`<tr><td style="padding-top:16px;font-family:${sans};font-size:16px;line-height:26px;color:${brand.body}">${esc(text)}</td></tr>`).join('\n')}
${action(email.action)}
<tr><td style="padding-top:24px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="border-top:1px solid ${brand.line};padding-top:18px;font-family:${sans};font-size:13px;line-height:20px;color:${brand.muted}">${esc(email.note)}</td></tr></table></td></tr>
</table></td></tr>
${footer(assets,email)}
</table>
</td></tr></table>
</body>
</html>
`
}

// The plain-text part: every client that blocks HTML, and screen readers that
// prefer it, get the same words.
export function plain(email) {
  return [email.subject,'',email.greeting,'',...email.paragraphs.flatMap(text=>[text,'']),
    email.action.label+':',email.action.url,'',email.action.expires+'.','',email.note,'','--',
    'ItsaDemo! Record. Script. Edit. Share.',...email.links.map(([label,url])=>label+': '+url),'',email.why].join('\n')
}
