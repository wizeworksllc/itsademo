// Assemble reviewer materials separately from the two store uploads.
import assert from 'node:assert/strict'
import {readFile,writeFile} from 'node:fs/promises'
import {createCanvas,loadImage} from '@napi-rs/canvas'
import {zip} from '../web/public/brand-kit.mjs'
import {out,manifest,filename,names,hash} from './build.mjs'

const files=[]
const read=file=>readFile(out+'/'+file)
async function graphic(path,data,width,height){
 const image=await loadImage(data)
 assert.equal(image.width+'x'+image.height,width+'x'+height,path)
 files.push([path,data])
}
for(const name of names){
 const channel=name==='edge'?'msedge':name
 const binary=await read(filename(name))
 const receipt=await read(channel+'.json')
 const result=JSON.parse(receipt)
 assert.ok(result.version===manifest.version&&result.sha256===hash(binary),'Run npm run store:test again for '+name)
 files.push(['uploads/'+filename(name),binary],['checks/'+name+'.json',receipt])
 for(const shot of ['04-video','02-review-steps','01-linked-tab','03-approve']){
  const file=shot+'.png'
  await graphic(name+'/'+file,await read(channel+'-'+file),1280,800)
 }
}
files.push(['uploads/SHA256SUMS',await read('SHA256SUMS')])
await graphic('chrome/icon.png',await read('chrome-icon.png'),128,128)
await graphic('edge/logo.png',await read('edge-logo.png'),300,300)
const logo=await loadImage('images/logo-full.png')
for(const [width,height] of [[440,280],[1400,560]]){
 const tile=createCanvas(width,height),ctx=tile.getContext('2d')
 ctx.scale(height/280,height/280)
 const center=width*140/height
 const gradient=ctx.createLinearGradient(0,0,center*2,280)
 gradient.addColorStop(0,'#ff4036')
 gradient.addColorStop(1,'#a30729')
 ctx.fillStyle=gradient
 ctx.fillRect(0,0,2*center,280)
 ctx.translate(center,0)
 function rect(x,y,w,h,r,color){
  ctx.beginPath()
  ctx.roundRect(x,y,w,h,r)
  ctx.fillStyle=color
  ctx.fill()
 }
 for(const radius of [305,240,185]){
  rect(-radius,140-radius,radius*2,radius*2,radius,'#ff665520')
 }
 ctx.save()
 ctx.shadowColor='#63001466'
 ctx.shadowOffsetY=height/26
 ctx.shadowBlur=height/10
 rect(-158,36,316,208,14,'white')
 ctx.restore()
 rect(-158,36,316,26,[14,14,0,0],'#202124')
 for(const x of [-142,-132,-122])rect(x,47,5,5,3,'#ffffffbb')
 rect(134,45,8,8,4,'#ff413b')
 ctx.drawImage(logo,-122,105,244,244*logo.height/logo.width)
 for(let i=0;i<3;i++)rect(-139+i*94,206,90,18,4,i===0?'#ffccc9':'#e6e6e9')
 rect(-105,200,2,30,1,'#df202d')
 rect(-109,197,10,7,2,'#df202d')
 const path='promo-'+width+'x'+height+'.png'
 const image=tile.toBuffer('image/png')
 await writeFile(out+'/'+path,image)
 await graphic('artwork/'+path,image,width,height)
}
for(const file of ['README.md','listing.md','reviewer.md','disclosures.md']){
 files.push([file,await readFile('browser-stores/'+file)])
}
files.push(['sample/forma.itsademo.json',await readFile('web/public/forma.itsademo.json')])
const kit=out+'/ItsaDemo-store-kit-'+manifest.version+'.zip'
await writeFile(kit,Buffer.from(await zip(files).arrayBuffer()))
console.log(kit,files.length+' files')
