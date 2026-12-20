import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { once } from 'node:events'
import { mkdtemp,writeFile } from 'node:fs/promises'
import { key,dir,ff,fixture } from './assembly-fixtures.mjs'
import { join } from 'node:path'
import { start } from '../server.mjs'
import { hashFile } from '../../src/evidence.js'
import { sample } from '../public/model.mjs'
import { chapterList } from '../local-assembly.mjs'
import { probe } from '../local-masks.mjs'

import { shotAt,crop,wide } from '../public/camera-plan.mjs'
const draft=sample('https://studio.invalid')
const {clip}=await fixture(false,',drawbox=x=356:y=150:w=24:h=20:c=white:t=fill')
const folder=await mkdtemp('web/.local/camera-')
const server=start(0)
await once(server,'listening')
const origin='http://127.0.0.1:'+server.address().port
const preview=(clips,extra={})=>fetch(origin+'/studio-api/'+key()+'/preview',{method:'POST',
  headers:{origin,'Content-Type':'application/json','X-Itsademo':'studio'},body:JSON.stringify({clips,...extra})})
let browser
try {
  const camera=[{frame:15,...wide},{frame:30,x:.6,y:.4,zoom:2},{frame:52,x:.6,y:.4,zoom:2},
    {frame:72,x:.46,y:.59,zoom:2.5},{frame:95,...wide}]
  for (const bad of [{frame:10},{frame:15},{frame:30.5},{x:1},{y:-1},{zoom:3.1},{zoom:'2'}])
    assert.equal((await preview([{...clip,camera:[camera[0],{...camera[1],...bad}]}])).status,400)
  assert.equal((await preview([{...clip,camera:Array.from({length:25},(_,frame)=>({frame,...wide}))}])).status,400)
  const response=await preview([{...clip,camera,last:63},{...clip,camera,first:64}])
  if (!response.ok) throw Error(await response.text())
  const path=join(folder,'motion.mp4')
  await writeFile(path,Buffer.from(await response.arrayBuffer()))
  assert.deepEqual(await probe(path),{width:640,height:360,frames:90,audio:true})
  assert.deepEqual((await chapterList(path)).map(c=>c.frame),[0,49])
  const pixels=ff('-i',path,'-vf','scale=320:180,format=gray','-f','rawvideo','pipe:1')
  for (let n=0;n<90;n++) {
    const view=shotAt(camera,n+15),{left,top}=crop(view)
    const expected=[(184-left*320)*view.zoom,(80-top*180)*view.zoom,12*view.zoom,10*view.zoom]
    // The 640 × 360 export has a fixed 72 × 22 badge at (560,330).
    // At half size its bright pixels are separate from the moving marker.
    let x=0,y=0,count=0,badge=0
    for (let i=0;i<57600;i++) if (pixels[n*57600+i]>128) {
      if(i%320>=279 && Math.floor(i/320)>=164){badge++;continue}
      x+=i%320+.5;y+=Math.floor(i/320)+.5;count++
    }
    assert.ok(badge>200,'Missing fixed watermark on frame '+n)
    assert.ok(Math.abs(x/count-expected[0])<1 && Math.abs(y/count-expected[1])<1 &&
      Math.abs(Math.sqrt(count)-Math.sqrt(expected[2]*expected[3]))<1,
      JSON.stringify({n,x:x/count,y:y/count,count,expected}))
  }
  console.log('Zoom, hold, pan, split in motion, return, output size, sound and chapter boundaries passed',folder)
  // The camera must leave pillarboxing untouched, even when zooming into a corner.
  const portrait=await fixture(false,',transpose=1,drawbox=x=0:y=0:w=iw:h=ih:c=white:t=fill')
  const sweep=Array.from({length:24},(_,i)=>({frame:15+i,zoom:3,x:i%2?.2:.8,y:i%2?.8:.2}))
  const mixed=await preview([{...clip,last:15},{...portrait.clip,last:38,camera:sweep}])
  if (!mixed.ok) throw Error(await mixed.text())
  const portraitPath=join(folder,'portrait.mp4')
  await writeFile(portraitPath,Buffer.from(await mixed.arrayBuffer()))
  const bars=ff('-i',portraitPath,'-vf','scale=160:90,format=gray','-f','rawvideo','pipe:1')
  assert.equal(bars.length,25*14400)
  for (let i=1;i<25;i++) {
    const line=bars.subarray(i*14400+45*160,i*14400+46*160)
    assert.ok(line[52]<20 && line[57]>230 && line[102]>230 && line[107]<20)
  }
  const sampleClip=await fixture(true)
  Object.assign(sampleClip.clip,{first:0,last:119,title:'Create a project',mute:true,
    annotations:[{type:'highlight',x:.77,y:.19,u:.963,v:.303,color:'#d92d32',size:75,first:12,last:65}]})
  const data={active:0,projects:[draft],entries:[{assembly:[sampleClip.clip],versions:[{at:sampleClip.run.at,draft,runs:[sampleClip.run]}]}]}
  browser=await chromium.launch({channel:'chrome',headless:true,chromiumSandbox:true})
  const page=await browser.newPage({viewport:{width:1360,height:960}})
  const errors=[]
  page.on('pageerror',err=>{errors.push(err.message);console.error(err.message)})
  page.setDefaultTimeout(11000)
  const click=s=>page.locator(s).click()
  const set=async(s,value)=>{
    await page.fill(s,String(value))
    await page.press(s,'Tab')
  }
  const saved=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('itsademo.studio.v1')).entries[0])
  const pathOf=async()=> (await saved()).assembly[0].camera
  const ready=()=>page.waitForSelector('#cut-render:enabled')
  const drag=async(selector,x,y,toX,toY)=>{
    const target=page.locator(selector)
    await target.scrollIntoViewIfNeeded()
    const box=await target.boundingBox()
    await page.mouse.move(box.x+x*box.width,box.y+y*box.height)
    await page.mouse.down()
    await page.mouse.move(box.x+toX*box.width,box.y+toY*box.height,{steps:7})
    await page.mouse.up()
  }
  await page.goto(origin+'/studio')
  await page.evaluate(d=>localStorage.setItem('itsademo.studio.v1',JSON.stringify(d)),data)
  await page.reload()
  await click('#assemble')
  await ready()
  await click('#cam-tab')
  await set('#cut-frame',15)
  await page.waitForFunction(()=>document.querySelector('#cut-video').readyState>=2)
  await drag('#cam-stage',.86,.25,.86,.25)
  assert.deepEqual(await pathOf(),[{frame:0,...wide},{frame:15,x:.75,y:.25,zoom:2}])
  await click('#cam-adjust [data-offset="-1,0"]')
  assert.ok((await pathOf())[1].x<.75)
  await click('#cut-undo')
  await ready()
  await page.press('#cam-zoom','ArrowRight')
  assert.equal((await pathOf())[1].zoom,2.01)
  await click('#cut-undo')
  await ready()
  await drag('#cam-map',.75,.25,.65,.30)
  assert.ok(Math.abs((await pathOf())[1].x-.65)<.005)
  await drag('#cam-stage',.45,.5,.18,.68)
  assert.equal((await pathOf())[1].x,.75)
  await set('#cut-frame',62)
  await click('#cam-hold')
  await set('#cut-frame',78)
  await click('#cam-wide')
  const plan=await pathOf()
  assert.deepEqual(plan,[{frame:0,...wide},{frame:15,x:.75,y:.25,zoom:2},{frame:62,x:.75,y:.25,zoom:2},{frame:78,...wide}])
  await set('#cam-list>div:nth-child(3) input',64)
  assert.equal((await pathOf())[2].frame,64)
  const step=await page.locator('#seq-clips').evaluate(el=>el.clientWidth/120)
  const diamond=page.locator('.cam-key[data-frame="64"]')
  const target=await diamond.boundingBox()
  await page.mouse.move(target.x+9,target.y+9)
  await page.mouse.down()
  await page.mouse.move(target.x+9-2*step,target.y+9,{steps:5})
  await page.mouse.up()
  assert.deepEqual(await pathOf(),plan)
  assert.equal(await page.inputValue('#cut-frame'),'62')
  await set('#cut-frame',9)
  await click('#seq-split')
  const parts=(await saved()).assembly
  assert.deepEqual(parts[0].camera,plan)
  assert.deepEqual(parts[1].camera,plan)
  await click('#cam-reset')
  assert.deepEqual(await pathOf(),plan)
  assert.equal((await saved()).assembly[1].camera,undefined)
  await click('#cut-undo')
  await click('#cut-undo')
  await set('#cut-first',19)
  assert.equal(await page.locator('.cam-key').count(),2)
  await click('#cut-undo')
  await click('#cam-list>div:nth-child(2) button:last-child')
  assert.equal((await pathOf()).length,3)
  await click('#cut-undo')
  await page.reload()
  await click('#assemble')
  await ready()
  assert.deepEqual(await pathOf(),plan)
  await click('.cam-key[data-frame="15"]')
  await page.waitForSelector('#cam-map:visible')
  await page.waitForSelector('.seq-tile canvas[data-loaded=yes]')
  await page.waitForFunction(()=>!document.querySelector('#cut-video').seeking)
  await page.locator('#assembly').evaluate(el=>el.scrollTop=0)
  await page.screenshot({path:join(folder,'editor.png')})
  await page.setViewportSize({width:390,height:844})
  assert.ok(await page.locator('#assembly').evaluate(el=>el.scrollWidth<=el.clientWidth))
  await page.locator('.cut-side').screenshot({path:join(folder,'phone.png')})
  await page.setViewportSize({width:1360,height:960})
  await click('#ann-tab')
  assert.ok(await page.isHidden('#cam-stage'))
  await click('#cam-tab')
  const captured=page.waitForResponse(r=>r.url().endsWith('/preview') && r.status()===200)
  await click('#seq-play')
  const previewPath=join(folder,'preview.mp4')
  await writeFile(previewPath,await (await captured).body())
  await page.waitForFunction(()=>document.querySelector('#seq-movie').currentTime>.35)
  await click('#cam-return')
  await ready()
  await click('#cut-render')
  await page.waitForSelector('#inspect-run:visible,#capture-alert:visible',{timeout:30000})
  assert.equal(await page.textContent('#capture-label'),'Assembly saved',await page.innerText('#capture'))
  const result=(await saved()).versions[0].runs.at(-1)
  assert.deepEqual(result.clips[0].camera,plan)
  const video=join(dir(result.take),'movie.mp4')
  assert.equal((await probe(video)).frames,120)
  assert.equal(await hashFile(join(dir(sampleClip.run.take),'movie.mp4')),sampleClip.run.video)
  ff('-i',video,'-map','0:v:0','-c','copy','-movflags','+faststart',join(folder,'Forma-camera.mp4'))
  for (const file of [previewPath,video]) {
    const rgb=ff('-ss','0.7','-i',file,'-frames:v','1','-vf','scale=480:270,format=rgb24','-f','rawvideo','pipe:1')
    const xs=[],ys=[]
    for (let y=0;y<192;y++) for (let x=240;x<480;x++) {
      const n=(480*y+x)*3
      if (rgb[n]>155 && rgb[n+1]<115 && rgb[n+2]<120) {xs.push(x);ys.push(y)}
    }
    const edges=[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)]
    assert.ok(edges.every((n,i)=>Math.abs(n-[259,103,444,164][i])<=3),file+' '+edges)
  }
  await click('#inspect-run')
  await page.waitForSelector('#approve:enabled')
  await click('#review .close')
  await click('#versions')
  await click('#records .edit-assembly')
  await ready()
  assert.deepEqual(await pathOf(),plan)
  assert.deepEqual(errors,[])
  console.log('Camera gestures, timing, undo, split, mobile, annotations, preview, verified export and History passed',folder)
} finally {
  await browser?.close()
  server.close()
}
