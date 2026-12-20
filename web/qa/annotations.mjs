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

const draft=sample('https://studio.invalid')
const {clip}=await fixture(false)
const folder=await mkdtemp('web/.local/annotations-')
const server=start(0)
await once(server,'listening')
const origin='http://127.0.0.1:'+server.address().port
const preview=(clips,extra={})=>fetch(origin+'/studio-api/'+key()+'/preview',{method:'POST',
  headers:{origin,'Content-Type':'application/json','X-Itsademo':'studio'},body:JSON.stringify({clips,...extra})})
let browser
try {
  const mark={type:'highlight',x:.2,y:.25,u:.8,v:.75,color:'#ff0000',size:100,first:25,last:44}
  for (const bad of [{first:0},{last:105},{x:-1},{type:'filter'},{color:'red'},{size:300},{type:'text',text:''}])
    assert.equal((await preview([{...clip,annotations:[{...mark,...bad}]}])).status,400)
  const annotations=[mark,{...mark,type:'arrow',first:35,last:50},
    {...mark,type:'callout',first:60,last:60,text:"Choose 'Project' [1]; 100%"},
    {...mark,type:'text',first:70,last:82,text:'Add a project'}]
  const response=await preview([{...clip,annotations},{...clip,last:24}])
  if (!response.ok) throw Error(await response.text())
  const path=join(folder,'timing.mp4')
  await writeFile(path,Buffer.from(await response.arrayBuffer()))
  assert.deepEqual(await probe(path),{width:640,height:360,frames:100,audio:true})
  assert.deepEqual((await chapterList(path)).map(c=>c.frame),[0,90])
  const pixels=ff('-i',path,'-vf','scale=160:90,format=gray','-f','rawvideo','pipe:1')
  const marks=pixels.length/(160*90)
  assert.equal(marks,100)
  for (let i=0;i<marks;i++) {
    // Check the fixed corner badge separately from the timed marks.
    const frame=pixels.subarray(i*14400,(i+1)*14400)
    const badge=p=>p%160>=139 && Math.floor(p/160)>=81
    assert.ok(frame.some((v,p)=>v>128 && badge(p)),'Missing watermark on frame '+i)
    const visible=frame.some((v,p)=>v>48 && !badge(p))
    assert.equal(visible,annotations.some(m=>i+15>=m.first && i+15<=m.last),'frame '+i)
  }
  console.log('Validated malformed plans, overlapping artwork, single-frame callout, trimmed boundaries, audio and chapter offsets')
  const sampleClip=await fixture(true)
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
  const marked=async()=> (await saved()).assembly[0].annotations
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
  await click('#ann-tab')
  await click('[data-mark=highlight]')
  const startX=(await marked())[0].x
  await click('#ann-adjust [data-offset="1,0"]')
  assert.ok((await marked())[0].x>startX)
  await click('#cut-undo')
  await ready()
  await drag('#ann-stage',.69,.62,.51,.49)
  assert.ok(Math.abs((await marked())[0].u-.51)<.005)
  await drag('#ann-stage',.41,.43,.867,.248)
  assert.ok(Math.abs((await marked())[0].x-.767)<.005)
  await set('#ann-last',49)
  await click('#ann-jump')
  await click('[data-mark=callout]')
  await set('#ann-text','Create your first project')
  await drag('#ann-stage',.65,.55,.782,.25)
  await drag('#ann-stage',.38,.36,.565,.25)
  const note=(await marked())[1]
  assert.ok(Math.abs(note.u-.782)<.005 && Math.abs(note.x-.565)<.005,JSON.stringify(note))
  await set('#ann-last',47)
  await set('#cut-frame',28)
  await page.waitForSelector('.seq-tile canvas[data-loaded=yes]')
  await page.locator('#assembly').evaluate(el=>el.scrollTop=0)
  await page.screenshot({path:join(folder,'editor.png')})
  await click('[data-mark=arrow]')
  await drag('#ann-stage',.61,.35,.82,.45)
  assert.ok(Math.abs((await marked())[2].u-.82)<.005)
  await click('[data-mark=text]')
  await page.fill('#ann-text',' ')
  assert.ok(await page.isDisabled('#cut-render'))
  assert.match(await page.innerText('#ann-help'),/Enter a label/)
  await set('#ann-text','Explore the gallery')
  await set('#ann-last',55)
  await page.press('#ann-stage','Shift+ArrowRight')
  assert.ok((await marked())[3].x>.5)
  const before=await marked()
  const selector='#ann-lanes>div:nth-child(4) button'
  await drag(selector,.5,.5,.75,.5)
  assert.equal((await marked())[3].first,35)
  await drag(selector,.98,.5,.80,.5)
  assert.equal((await marked())[3].last,57)
  await click('#cut-undo')
  await click('#cut-undo')
  assert.deepEqual(await marked(),before)
  await set('#cut-frame',40)
  await click('#seq-split')
  const split=(await saved()).assembly
  assert.ok(split[0].annotations.every(m=>m.last===39))
  assert.ok(split[1].annotations.every(m=>m.first===40))
  await click('#cut-undo')
  await set('#cut-first',50)
  assert.equal((await marked()).length,2)
  await click('#cut-undo')
  assert.deepEqual(await marked(),before)
  await click('#mix-chapters')
  await click('#cut-copy')
  await ready()
  await click('#ann-tab')
  await click('#ann-remove')
  assert.equal((await marked()).length,4)
  assert.equal((await saved()).assembly[1].annotations.length,3)
  await click('#mix-chapters')
  await click('#cut-remove')
  await ready()
  await page.reload()
  await click('#assemble')
  await ready()
  assert.deepEqual(await marked(),before)
  await click(selector)
  await page.waitForSelector('#ann-text:visible')
  assert.equal(await page.inputValue('#ann-text'),'Explore the gallery')
  await page.setViewportSize({width:390,height:844})
  assert.ok(await page.locator('#assembly').evaluate(el=>el.scrollWidth<=el.clientWidth))
  await page.locator('.cut-side').screenshot({path:join(folder,'phone.png')})
  await page.setViewportSize({width:1360,height:960})
  await click('#ann-remove')
  await click('#ann-remove')
  assert.equal((await marked()).length,2)
  const captured=page.waitForResponse(r=>r.url().endsWith('/preview') && r.status()===200)
  await click('#seq-play')
  await page.waitForFunction(()=>!document.querySelector('#seq-movie').paused)
  await page.waitForFunction(()=>document.querySelector('#seq-movie').currentTime>.35)
  await page.screenshot({path:join(folder,'preview.png')})
  const previewPath=join(folder,'preview.mp4')
  await writeFile(previewPath,await (await captured).body())
  await click('#ann-return')
  await ready()
  await click('#cut-render')
  await page.waitForSelector('#inspect-run:visible,#capture-alert:visible',{timeout:30000})
  assert.equal(await page.textContent('#capture-label'),'Assembly saved',await page.innerText('#capture'))
  const result=(await saved()).versions[0].runs.at(-1)
  assert.equal(result.clips[0].annotations[1].text,'Create your first project')
  const video=join(dir(result.take),'movie.mp4')
  assert.equal((await probe(video)).frames,90)
  assert.equal(await hashFile(join(dir(sampleClip.run.take),'movie.mp4')),sampleClip.run.video)
  ff('-i',video,'-frames:v','1',join(folder,'frame.png'))
  // Compare the four highlight edges at one common resolution. Allow for
  // chroma subsampling and different preview and export compression.
  for (const file of [previewPath,video]) {
    const rgb=ff('-i',file,'-frames:v','1','-vf','scale=480:270,format=rgb24','-f','rawvideo','pipe:1')
    const xs=[],ys=[]
    for (let y=46;y<89;y++) for (let x=364;x<470;x++) {
      if (y>=62 && y<=73) continue // The callout line crosses the left edge.
      const n=(480*y+x)*3
      if (rgb[n]>155 && rgb[n+1]<115 && rgb[n+2]<120) { xs.push(x);ys.push(y) }
    }
    const edges=[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)]
    assert.ok(edges.every((n,i)=>Math.abs(n-[368,52,464,82][i])<=3),file+' '+edges)
  }
  await click('#inspect-run')
  await page.waitForSelector('#approve:enabled')
  assert.deepEqual(errors,[])
  console.log('Canvas handles, timing bars, trim, split, undo, independent copy, mobile, preview and verified export passed',folder)
} finally {
  await browser?.close()
  server.close()
}
