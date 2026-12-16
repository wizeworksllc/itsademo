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

import { sourceAt,lengthOf,offsetAt,cuts } from '../public/cut-plan.mjs'
const draft=sample('https://studio.invalid')
const {clip}=await fixture(false,',geq=lum=32+N*1.5:cb=128:cr=128')
const folder=await mkdtemp('web/.local/timing-')
const server=start(0)
await once(server,'listening')
const origin='http://127.0.0.1:'+server.address().port
const preview=(clips,extra={})=>fetch(origin+'/studio-api/'+key()+'/preview',{method:'POST',
  headers:{origin,'Content-Type':'application/json','X-Itsademo':'studio'},body:JSON.stringify({clips,...extra})})
let browser
try {
  const hold={frame:26,frames:30}
  const freezes=[hold,{frame:27,frames:15},{frame:104,frames:12}]
  for (const bad of [{speed:0},{speed:'2'},{speed:10},{freezes:{}},{freezes:[hold,hold]},
    {freezes:[{...hold,frame:14}]},{freezes:[{...hold,frames:901}]},{freezes:[{...hold,frames:0}]}])
    assert.equal((await preview([{...clip,...bad}])).status,400)
  const cases=cuts([.5,1,2,3,4].map(speed=>({...clip,speed,freezes})).concat(
    [{...clip,first:104,speed:4,freezes:[{frame:104,frames:6}]},{...clip,first:104,speed:.5}]))
  const response=await preview(cases)
  if (!response.ok) throw Error(await response.text())
  const path=join(folder,'timing.mp4')
  await writeFile(path,Buffer.from(await response.arrayBuffer()))
  assert.deepEqual(await probe(path),{width:640,height:360,frames:cases.reduce((a,c)=>a+lengthOf(c),0),audio:true})
  const chapters=await chapterList(path)
  const pixels=ff('-i',path,'-vf','scale=4:4,format=yuv420p','-f','rawvideo','pipe:1')
  const source=ff('-i',join(dir(clip.take),'movie.mp4'),'-vf','scale=4:4,format=yuv420p','-f','rawvideo','pipe:1')
  const audio=ff('-i',path,'-ar','48000','-ac','1','-f','s16le','pipe:1')
  let start=0
  for (const [i,c] of cases.entries()) {
    assert.equal(chapters[i].frame,start)
    const expected=[]
    for (let n=c.first;n<=c.last;n++) {
      assert.equal(offsetAt(c,n),expected.length)
      if ((n-c.first)%(c.speed || 1)===0) expected.push(n)
      if (c.speed===.5) expected.push(n)
      const hold=c.freezes?.find(h=>h.frame===n)
      if (hold) expected.push(...Array(hold.frames).fill(n))
    }
    assert.equal(lengthOf(c),expected.length)
    for (const [j,n] of expected.entries()) {
      assert.equal(sourceAt(c,j),n)
      assert.ok(Math.abs(pixels[24*(start+j)]-source[24*n])<=1,JSON.stringify({i,j,n,expected:source[24*n],y:pixels[24*(start+j)]}))
    }
    if (i<5) {
      const begin=offsetAt(c,27)-30
      const end=offsetAt(c,28)
      function samples(from,to) {
        const values=[]
        for (let n=(start+from)*1600;n<(start+to)*1600;n++) values.push(audio.readInt16LE(n*2))
        return values
      }
      assert.ok(samples(begin+2,begin+28).every(x=>Math.abs(x)<50),'silence at '+i)
      assert.ok(samples(end-13,end-2).every(x=>Math.abs(x)<50),'second freeze at '+i)
      const tone=samples(end+2,end+12)
      const hz=tone.filter((x,k)=>x>0 && tone[k-1]<=0).length*3
      assert.ok(Math.abs(hz-440)<9,'pitch '+hz+' at '+i)
    }
    start+=lengthOf(c)
  }
  console.log('Playback rates, skipped frames, consecutive and final freezes, exact chapter clocks, silence and pitch passed',folder)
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
  const edited=async()=> (await saved()).assembly[0]
  const ready=()=>page.waitForSelector('#cut-render:enabled')
  await page.goto(origin+'/studio')
  await page.evaluate(d=>localStorage.setItem('itsademo.studio.v1',JSON.stringify(d)),data)
  await page.reload()
  await click('#assemble')
  await ready()
  await page.selectOption('#seq-speed','2')
  await set('#cut-frame',35)
  await click('#seq-freeze')
  assert.equal((await edited()).speed,2)
  assert.deepEqual((await edited()).freezes,[{frame:35,frames:60}])
  await set('#seq-duration',1.5)
  assert.deepEqual((await edited()).freezes,[{frame:35,frames:45}])
  assert.equal(await page.getAttribute('#seq-ruler','aria-valuemax'),'104')
  assert.equal(await page.getAttribute('#seq-ruler','aria-valuenow'),'18')
  const plan=await edited()
  await click('#cam-tab')
  await page.waitForSelector('.seq-tile canvas[data-loaded=yes]')
  await page.waitForFunction(()=>!document.querySelector('#cut-video').seeking)
  await page.locator('#assembly').evaluate(el=>el.scrollTop=0)
  await page.screenshot({path:join(folder,'editor.png')})
  const width=await page.locator('#seq-clips').evaluate(el=>el.clientWidth)
  const ratio=async selector=>(await page.locator(selector).boundingBox()).width/width
  assert.ok(Math.abs(await ratio('.seq-freeze')-45/105)<.005)
  assert.ok(Math.abs(await ratio('.ann-bar')-72/105)<.005)
  await page.press('#seq-ruler','Shift+ArrowRight')
  await page.waitForFunction(()=>!document.querySelector('#cut-video').seeking)
  assert.equal(await page.inputValue('#cut-frame'),'35')
  assert.equal(await page.getAttribute('#seq-ruler','aria-valuenow'),'48')
  assert.ok(await page.isDisabled('#seq-split'))
  await page.press('#seq-ruler','Shift+ArrowRight')
  assert.equal(await page.inputValue('#cut-frame'),'66')
  await click('#seq-split')
  const parts=(await saved()).assembly
  assert.equal(parts[1].first,66)
  assert.equal(parts[1].speed,2)
  assert.equal(parts[1].freezes,undefined)
  assert.equal(lengthOf(parts[0])+lengthOf(parts[1]),105)
  await click('#cut-undo')
  await set('#cut-first',42)
  assert.equal((await edited()).freezes,undefined)
  await click('#cut-undo')
  await click('.seq-freeze')
  await click('#seq-unfreeze')
  assert.equal((await edited()).freezes,undefined)
  await click('#cut-undo')
  assert.deepEqual(await edited(),plan)
  await click('#mix-chapters')
  await click('#cut-copy')
  await ready()
  await page.selectOption('#seq-speed','0.5')
  await click('.seq-freeze:nth-child(2)')
  await set('#seq-duration',.5)
  assert.deepEqual(await edited(),plan)
  assert.equal((await saved()).assembly[1].freezes[0].frames,15)
  await click('#cut-play')
  await page.waitForFunction(()=>document.querySelector('#seq-movie').currentTime>.2)
  assert.equal(await page.innerText('#seq-heading'),'Trim preview')
  assert.equal(await page.locator('#seq-movie').evaluate(v=>Math.round(v.duration*30)),255)
  assert.ok(+await page.getAttribute('#seq-ruler','aria-valuenow')>=105)
  await click('#seq-back')
  await click('#cut-remove')
  await ready()
  await page.reload()
  await click('#assemble')
  await ready()
  assert.deepEqual(await edited(),plan)
  await page.setViewportSize({width:390,height:844})
  await click('.seq-freeze')
  assert.ok(await page.locator('#assembly').evaluate(el=>el.scrollWidth<=el.clientWidth))
  await page.waitForSelector('.seq-tile canvas[data-loaded=yes]')
  await page.locator('#seq-panel').screenshot({path:join(folder,'phone.png')})
  await page.setViewportSize({width:1360,height:960})
  const captured=page.waitForResponse(r=>r.url().endsWith('/preview') && r.status()===200)
  await click('#seq-play')
  const previewPath=join(folder,'preview.mp4')
  await writeFile(previewPath,await (await captured).body())
  await page.waitForFunction(()=>document.querySelector('#seq-movie').currentTime>.8)
  await click('#seq-back')
  assert.equal(await page.inputValue('#cut-frame'),'35')
  await ready()
  await click('#cut-render')
  await page.waitForSelector('#inspect-run:visible,#capture-alert:visible',{timeout:30000})
  assert.equal(await page.textContent('#capture-label'),'Assembly saved',await page.innerText('#capture'))
  const result=(await saved()).versions[0].runs.at(-1)
  assert.deepEqual(result.clips[0].freezes,plan.freezes)
  const video=join(dir(result.take),'movie.mp4')
  assert.equal(await hashFile(join(dir(sampleClip.run.take),'movie.mp4')),sampleClip.run.video)
  ff('-i',video,'-map','0:v:0','-c','copy','-movflags','+faststart',join(folder,'Forma-timing.mp4'))
  for (const file of [previewPath,video]) {
    assert.equal((await probe(file)).frames,105)
    const rgb=ff('-i',file,'-vf','scale=160:90,format=rgb24','-f','rawvideo','pipe:1')
    const red=n=>{
      let count=0
      for (let y=32;y<=57;y++) for (let x=83;x<=151;x++) {
        const i=(n*14400+y*160+x)*3
        if (rgb[i]>150 && rgb[i+1]<125 && rgb[i+2]<130) count++
      }
      return count
    }
    for (let n=18;n<63;n++) assert.ok(red(n)>50,'highlight at '+n+' in '+file)
    assert.ok(red(0)<10 && red(80)<10)
  }
  await click('#inspect-run')
  await page.waitForSelector('#approve:enabled')
  await click('#review .close')
  await click('#versions')
  await click('#records .edit-assembly')
  await ready()
  assert.deepEqual((await edited()).freezes,plan.freezes)
  assert.equal(await page.inputValue('#seq-speed'),'2')
  assert.deepEqual(errors,[])
  console.log('Speed, freeze timing, source mapping, trim and full previews, mobile, undo, split, export and History passed',folder)
} finally {
  await browser?.close()
  server.close()
}
