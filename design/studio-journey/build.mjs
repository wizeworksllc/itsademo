import {readFileSync as read,writeFileSync as write,mkdirSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {resolve,dirname} from 'node:path'
import {fileURLToPath} from 'node:url'
process.chdir(dirname(fileURLToPath(import.meta.url)))
const out=resolve('../../platform/.local/studio-journey')
const source=resolve(process.argv[2]||'../../platform/.local/hosted-mr2CG9')
mkdirSync(out,{recursive:true})
const data=(type,b)=>'data:'+type+';base64,'+b.toString('base64')
function capture(name,marks) {
  const file=source+'/'+name+'.mp4', bytes=read(file)
  const images=marks.map((t,i)=>{
    const jpg=execFileSync('ffmpeg',['-v','error','-ss',String(t),'-i',file,'-frames:v','1','-q:v','2','-f','image2pipe','-c:v','mjpeg','pipe:1'],{windowsHide:true})
    if (!jpg.length) throw Error('Missing still')
    write(out+'/'+name+i+'.jpg',jpg)
    return data('image/jpeg',jpg)
  })
  return {images,marks,url:data('video/mp4',bytes),size:(bytes.length/1e6).toFixed(1)}
}
const assets={
  logo:data('image/png',read('../../images/logo-full.png')),
  forma:capture('device',[0.2,3.9,6.5,11.4]),
  store:capture('managed',[0,9.4,14,20.6,24])
}
const fonts=['inter-400','inter-500','inter-700','montserrat-700','montserrat-800'].map(font=>{
  const [family,weight]=font.split('-')
  const path='../../node_modules/@fontsource/'+family+'/files/'+family+'-latin-'+weight+'-normal.woff2'
  return '@font-face{font-family:'+family+';font-weight:'+weight+';src:url('+data('font/woff2',read(path))+')}'
}).join('\n')
const html=`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; font-src data:; media-src blob:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>ItsaDemo! · Studio walkthrough</title><style>${fonts}\n${read('journey.css')}</style></head>
<body><div id="app"></div><div role="status" id="notice"></div><script>const assets=${JSON.stringify(assets)};\n${read('journey.js')}</script></body></html>`
write(out+'/Studio.html',html)
console.log(out)
