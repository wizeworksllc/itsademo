import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { once } from 'node:events'
import { mkdtemp,writeFile,readFile } from 'node:fs/promises'
import { key,dir,ff,fixture } from './assembly-fixtures.mjs'
import { join } from 'node:path'
import { start } from '../server.mjs'
import { hashFile } from '../../src/evidence.js'
import { sample } from '../public/model.mjs'
import { chapterList } from '../local-assembly.mjs'
import { probe } from '../local-masks.mjs'

import { defaultCaptions,readSubtitles,writeSubtitles,captionPlan,captionRange } from '../public/caption-plan.mjs'
const draft=sample('https://studio.invalid')
const {clip}=await fixture(false)
const folder=await mkdtemp('web/.local/captions-')
const server=start(0)
await once(server,'listening')
const origin='http://127.0.0.1:'+server.address().port
const preview=(clips,extra={})=>fetch(origin+'/studio-api/'+key()+'/preview',{method:'POST',
  headers:{origin,'Content-Type':'application/json','X-Itsademo':'studio'},body:JSON.stringify({clips,...extra})})
let browser
try {
  const track={...defaultCaptions(),cues:[
    {start:1,end:2,text:'First frame only'},
    {start:6,end:17,text:'1 < 2 & 3 > 0\n100% [done]'},
    {start:17,end:30,text:'Second line'},
    {start:56,end:59,text:'Last line'}
  ]}
  for (const format of ['srt','vtt']) {
    const output=writeSubtitles(track,format)
    assert.deepEqual(readSubtitles('\uFEFF'+output.replaceAll('\n','\r\n')),track.cues)
  }
  assert.equal(readSubtitles('WEBVTT\n\nNOTE Ignore\n\nu1\n00:00.000 --> 00:01.000 align:start\n<b>Here</b>')[0].text,'Here')
  assert.throws(()=>readSubtitles('1\n00:00:01,000 --> 00:00:00,500\nOops'))
  const clips=[{...clip,speed:3,freezes:[{frame:20,frames:10}]},{...clip,last:34}]
  assert.deepEqual(captionRange(track,11,9).cues,[
    {...track.cues[1],start:0,end:6},{...track.cues[2],start:6,end:9}])
  assert.equal(captionRange(track,31,12),undefined)
  for (const bad of [{size:999},{theme:'constructor'},{position:'right'},{burn:'false'},
    {cues:[track.cues[1],track.cues[0]]},{cues:[{start:0,end:4,text:'   '}]},{cues:Array(501).fill(track.cues[0])}])
    assert.equal((await preview(clips,{captions:{...track,...bad}})).status,400)
  for (const mode of ['bottom','top','off']) {
    const captions=captionPlan({...track,burn:mode!=='off',position:mode==='top'?'top':'bottom'})
    const response=await preview(clips,{captions})
    if (!response.ok) throw Error(await response.text())
    const path=join(folder,mode+'.mp4')
    await writeFile(path,Buffer.from(await response.arrayBuffer()))
    assert.deepEqual(await probe(path),{width:640,height:360,frames:60,audio:true})
    assert.deepEqual((await chapterList(path)).map(c=>c.frame),[0,40])
    const pixels=ff('-i',path,'-vf','scale=160:90,format=gray','-f','rawvideo','pipe:1')
    for (let i=0;i<60;i++) {
      const show=captions.cues.some(c=>i>=c.start && i<c.end)
      const raw=pixels.subarray(i*14400,(i+1)*14400)
      assert.equal(raw.subarray(0,7200).some(v=>v>60),show && mode==='top',mode+' frame '+i+' top')
      assert.equal(raw.subarray(7200).some(v=>v>60),show && mode==='bottom',mode+' frame '+i+' bottom')
    }
  }
  console.log('SRT and WebVTT, invalid tracks, exact frame boundaries, speed, freeze, audio and chapters passed',folder)
  const sampleClip=await fixture(true)
  Object.assign(sampleClip.clip,{first:0,last:119,title:'Create a project',mute:true,
    camera:[{frame:0,x:.5,y:.5,zoom:1},{frame:18,x:.75,y:.25,zoom:2},
      {frame:62,x:.75,y:.25,zoom:2},{frame:78,x:.5,y:.5,zoom:1}],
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
  const edited=async()=> (await saved()).subtitles
  const ready=()=>page.waitForSelector('#cut-render:enabled')
  await page.goto(origin+'/studio')
  await page.evaluate(d=>localStorage.setItem('itsademo.studio.v1',JSON.stringify(d)),data)
  await page.reload()
  await click('#assemble')
  await ready()
  await click('#cap-tab')
  await click('#cap-add')
  assert.ok(await page.isDisabled('#cut-render'))
  await set('#cap-text','Select New project to get started.')
  await set('#cap-end',1.8)
  await ready()
  const first=(await edited()).cues[0]
  assert.deepEqual(first,{start:0,end:54,text:'Select New project to get started.'})
  await set('#cut-frame',19)
  assert.match(await page.innerText('#cap-add'),/Split caption/)
  await click('#cap-add')
  assert.deepEqual((await edited()).cues,[{...first,end:19},{start:19,end:54,text:''}])
  await click('#cut-undo')
  assert.deepEqual((await edited()).cues,[first])
  await set('#cut-frame',70)
  await click('#cap-add')
  await set('#cap-text','Give the project a name.')
  await set('#cap-start',1)
  assert.match(await page.innerText('#cap-status'),/neighboring/)
  await set('#cap-start',2.4)
  await page.selectOption('#cap-theme','yellow')
  await page.selectOption('#cap-position','top')
  await page.selectOption('#cap-size','120')
  const plan=await edited()
  const move=async (locator,by)=>{
    const box=await page.locator(locator).boundingBox()
    const x=box.x+box.width/2,y=box.y+box.height/2
    const scale=await page.locator('#seq-clips').evaluate(el=>el.getBoundingClientRect().width/120)
    await page.mouse.move(x,y)
    await page.mouse.down()
    await page.mouse.move(x+by*scale,y,{steps:6})
    await page.mouse.up()
  }
  await move('.cap-bar:first-child',4)
  assert.equal((await edited()).cues[0].start,4)
  await move('.cap-bar:first-child i:last-child',-6)
  assert.equal((await edited()).cues[0].end,52)
  await click('#cut-undo')
  await click('#cut-undo')
  assert.deepEqual(await edited(),plan)
  await click('#cap-burn')
  assert.ok(await page.isHidden('#cap-stage'))
  await click('#cap-burn')
  await click('#cap-remove')
  assert.equal((await edited()).cues.length,1)
  await click('#cut-undo')
  const importText=async (name,data)=>page.setInputFiles('#cap-file',{name,mimeType:'text/plain',buffer:Buffer.from(data)})
  await importText('broken.srt','not a caption')
  await page.waitForSelector('#cap-status:visible')
  assert.deepEqual(await edited(),plan)
  for (const format of ['srt','vtt']) {
    const download=page.waitForEvent('download')
    await click('#cap-'+format)
    const file=join(folder,'captions.'+format)
    await (await download).saveAs(file)
    assert.deepEqual(readSubtitles(await readFile(file,'utf8')),plan.cues)
    await importText('change.'+format,writeSubtitles(track,format))
    await page.waitForFunction(()=>document.querySelectorAll('#cap-list button').length===4)
    await click('#cut-undo')
    assert.deepEqual(await edited(),plan)
  }
  await page.selectOption('#seq-speed','2')
  assert.match(await page.innerText('#cap-status'),/past the video/)
  assert.deepEqual(await edited(),plan)
  await click('#cut-undo')
  await page.selectOption('#cap-position','bottom')
  await page.selectOption('#cap-theme','dark')
  const finalTrack=await edited()
  await page.reload()
  await click('#assemble')
  await ready()
  await click('.cap-bar:first-child')
  await set('#cut-frame',25)
  await page.waitForSelector('#cap-stage:visible')
  await page.waitForSelector('.seq-tile canvas[data-loaded=yes]')
  await page.waitForFunction(()=>!document.querySelector('#cut-video').seeking)
  await page.locator('#assembly').evaluate(el=>el.scrollTop=0)
  await page.screenshot({path:join(folder,'editor.png')})
  await page.setViewportSize({width:390,height:844})
  assert.ok(await page.locator('#assembly').evaluate(el=>el.scrollWidth<=el.clientWidth))
  await page.locator('.cut-side').screenshot({path:join(folder,'phone.png')})
  await page.setViewportSize({width:1360,height:960})
  const captured=page.waitForResponse(r=>r.url().endsWith('/preview') && r.status()===200)
  await click('#seq-play')
  const previewPath=join(folder,'preview.mp4')
  await writeFile(previewPath,await (await captured).body())
  await page.waitForFunction(()=>document.querySelector('#seq-movie').currentTime>.25)
  await click('#seq-back')
  await ready()
  await click('#cut-render')
  await page.waitForSelector('#inspect-run:visible,#capture-alert:visible',{timeout:30000})
  assert.equal(await page.textContent('#capture-label'),'Assembly saved',await page.innerText('#capture'))
  const result=(await saved()).versions[0].runs.at(-1)
  assert.deepEqual(result.captions,finalTrack)
  const video=join(dir(result.take),'movie.mp4')
  assert.equal(await hashFile(join(dir(sampleClip.run.take),'movie.mp4')),sampleClip.run.video)
  ff('-i',video,'-map','0:v:0','-c','copy','-movflags','+faststart',join(folder,'Forma-captions.mp4'))
  for (const file of [previewPath,video]) {
    assert.equal((await probe(file)).frames,120)
    const pixels=ff('-i',file,'-vf','scale=320:180,format=gray','-f','rawvideo','pipe:1')
    for (const n of [0,25,53,54,65,71,72,119]) {
      const region=pixels.subarray(n*57600+156*320+130,n*57600+156*320+190)
      const dark=region.filter(x=>x<55).length
      assert.equal(dark>35,n<54 || n>=72,file+' at '+n+' dark '+dark)
    }
  }
  await click('#inspect-run')
  await page.waitForSelector('#approve:enabled')
  await click('#review .close')
  await click('#versions')
  await click('#records .edit-assembly')
  await ready()
  assert.deepEqual(await edited(),finalTrack)
  await click('#cap-tab')
  await click('#cap-burn')
  await click('#cut-render')
  await page.waitForSelector('#inspect-run:visible,#capture-alert:visible',{timeout:30000})
  assert.equal(await page.textContent('#capture-label'),'Assembly saved')
  const clean=(await saved()).versions[0].runs.at(-1)
  assert.equal(clean.captions.burn,false)
  assert.equal(JSON.parse(await readFile(join(dir(clean.take),'report.json'),'utf8')).captions,undefined)
  await click('#inspect-run')
  await page.waitForSelector('#approve:enabled')
  assert.deepEqual(errors,[])
  console.log('Caption editing, drag, timing, styles, persistence, file downloads, mobile, preview, export and history passed',folder)
} finally {
  await browser?.close()
  server.close()
}
