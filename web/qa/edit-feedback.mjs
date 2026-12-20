import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtemp } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { start } from '../server.mjs'
import { sample } from '../public/model.mjs'
import { defaultCaptions } from '../public/caption-plan.mjs'
import { fixture } from './assembly-fixtures.mjs'

import { cuts,lengthOf,reviewPosition } from '../public/cut-plan.mjs'

// Every millisecond-rounded frame should return to itself, including holds
// on frames skipped by the moving portion of a fast clip.
for (const speed of [.5,1,2,3,4]) {
  const original=[{card:'opening',frames:72},{take:'a',first:5,last:89,speed,freezes:[{frame:6,frames:31},{frame:80,frames:5}]},
    {take:'a',first:20,last:89}]
  const draft=original.map((c,reviewIndex)=>({...c,reviewIndex}))
  const frames=draft.reduce((n,c)=>n+lengthOf(c),0)
  for (let i=0;i<=frames;i++) assert.equal(reviewPosition(original,draft,Math.round(i/30*1000)/1000),Math.min(i,frames-1))
  assert.equal(reviewPosition(original,draft.slice(1),1),undefined)
  assert.equal(reviewPosition(original,[draft[2],draft[1]],(frames-1)/30),69)
}

const server=start(0)
await once(server,'listening')
const origin='http://127.0.0.1:'+server.address().port
let browser
try {
  const {clip,run}=await fixture(true)
  Object.assign(clip,{title:'Project gallery',first:0,last:119,mute:true})
  const dir=await mkdtemp('web/.local/edit-feedback-')
  console.log(dir)
  const draft=sample('https://studio.invalid')
  const cues=[
    {start:0,end:40,text:'Start in the project gallery.'},
    {start:45,end:87,text:'Choose New project and enter a name.'},
    {start:87,end:130,text:'Select <Create> & check the gallery.'},
    {start:140,end:150,text:'Past the end. Keep private.'}
  ]
  const data={active:0,projects:[draft],entries:[{assembly:[{...clip,last:59},{...clip,first:60,title:'Name the project'}],subtitles:{...defaultCaptions(),burn:false,cues},
    versions:[{at:run.at,draft,runs:[run]}]}]}
  browser=await chromium.launch({channel:'chrome',headless:true,chromiumSandbox:true})
  const errors=[]
  async function tab() {
    const p=await browser.newPage({viewport:{width:1440,height:900}})
    p.on('pageerror',e=>{errors.push(e.message);console.log(e.message)})
    p.setDefaultTimeout(10000)
    return p
  }
  const page=await tab()
  const click=s=>page.locator(s).click()
  const state=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('itsademo.studio.v1')).entries[0])
  const render=async()=>{
    await page.waitForSelector('#cut-render:enabled')
    await click('#cut-render')
    await page.waitForSelector('#inspect-run:visible,#capture-alert:visible',{timeout:45000})
    assert.equal(await page.textContent('#capture-label'),'Assembly saved',await page.textContent('#capture-alert'))
    await click('#inspect-run')
    await page.waitForSelector('#approve:enabled')
  }
  const create=async()=>{
    await page.locator('#title-setting:not([open]) summary').click()
    await page.fill('#share-title','Your first project in Forma')
    await click('#share-create')
    await page.waitForSelector('#share-url:visible')
    return page.inputValue('#share-url')
  }

  const ready=()=>page.waitForSelector('#cut-render:enabled')
  const jump=async (frame,source)=>{
    await ready()
    assert.equal(await page.getAttribute('#seq-ruler','aria-valuenow'),String(frame))
    assert.equal(await page.inputValue('#cut-frame'),String(source))
  }
  const edit='#feedback-list article:nth-child(2) .feedback-edit'
  const reopen=async()=>{
    await click('#latest-take')
    await click('#inspect-run')
    await page.waitForSelector(edit)
  }
  await page.goto(origin+'/studio')
  await page.evaluate(d=>localStorage.setItem('itsademo.studio.v1',JSON.stringify(d)),data)
  await page.reload()
  await click('#assemble')
  await render()
  await click('#share-reviewed')
  const review=await create()
  await click('#share .close')
  const viewer=await tab()
  await viewer.goto(review)
  await viewer.waitForFunction(()=>document.querySelector('video').readyState>=1)
  for (const [at,text] of [[.5,'Start with the gallery.'],[2.4,'Hold this frame a little longer so I can read the project name.'],[3.4,'Show the final result.']]) {
    await viewer.locator('video').evaluate((v,t)=>v.currentTime=t,at)
    await viewer.fill('#note',text)
    await viewer.press('#note','Enter')
  }
  await viewer.fill('#reviewer','Taylor')
  await viewer.click('#send-notes')
  await viewer.waitForSelector('.sent')
  await click('#show-inbox')
  await page.waitForSelector(edit)
  await page.fill('#note','My unsaved review note')
  page.once('dialog',d=>d.dismiss())
  await click(edit)
  assert.ok(await page.isVisible('#review'))
  await page.fill('#note','')
  await click('#review .close')
  await click('#assemble')
  await ready()
  await page.fill('#cut-title','A different edit')
  await page.keyboard.press('Escape')
  await reopen()
  page.once('dialog',d=>d.dismiss())
  await click(edit)
  assert.ok(await page.isVisible('#review'))
  assert.equal((await state()).assembly[0].title,'A different edit')
  page.once('dialog',d=>d.accept())
  await click(edit)
  await jump(72,72)
  assert.equal(await page.textContent('#revision-count'),'2 / 3')
  assert.equal(await page.locator('#revision-marks button').count(),3)
  await page.waitForFunction(()=>document.querySelectorAll('.seq-tile canvas[data-loaded=yes]').length===2)
  await page.locator('#assembly').evaluate(el=>el.scrollTop=0)
  await page.screenshot({path:join(dir,'editor.png')})
  await click('#revision-prev')
  await jump(15,15)
  await click('#revision-marks button:nth-child(2)')
  await jump(72,72)
  await click('#revision-resolve')
  await page.waitForFunction(()=>document.querySelector('#revision-resolve').textContent==='Reopen')
  await click('[aria-label="Move chapter 2 up"]')
  await click('#revision-jump')
  await jump(12,72)
  await page.selectOption('#seq-speed','2')
  await click('#revision-jump')
  await jump(6,72)
  await click('#seq-split')
  await ready()
  await click('#revision-jump')
  await jump(6,72)
  await click('#cut-copy')
  await ready()
  await click('#revision-jump')
  await jump(6,72)
  await page.fill('#cut-first','75')
  await page.press('#cut-first','Tab')
  assert.equal(await page.innerText('#revision-jump'),'Outside cut')
  // Starting on an odd frame at 2× also skips the third note at frame 102.
  assert.equal(await page.locator('#revision-marks button').count(),1)
  await page.fill('#cut-first','76')
  await page.press('#cut-first','Tab')
  assert.equal(await page.locator('#revision-marks button').count(),2)
  await click('#cut-undo')
  await click('#cut-undo')
  await click('#revision-jump')
  await jump(6,72)
  await click('#seq-freeze')
  await click('#revision-next')
  await jump(81,102)
  await page.setViewportSize({width:390,height:844})
  assert.ok(await page.locator('#assembly').evaluate(el=>el.scrollWidth<=el.clientWidth))
  await page.locator('#revision-panel').screenshot({path:join(dir,'mobile.png')})
  await page.setViewportSize({width:1440,height:900})
  const prior=await state()
  assert.equal(prior.assembly.length,4)
  assert.ok(!JSON.stringify(prior).includes('Hold this frame'))
  assert.ok(!JSON.stringify(cuts(prior.assembly)).includes('reviewIndex'))
  await page.reload()
  await click('#assemble')
  await ready()
  await page.waitForSelector('#revision-marks button')
  assert.equal(await page.textContent('#revision-open'),'2 open')
  await click('#revision-pending')
  await jump(81,102)
  await click('#revision-fold')
  assert.ok(await page.isHidden('#revision-marks'))
  await click('#revision-fold')
  assert.ok(await page.isVisible('#revision-marks'))
  await page.keyboard.press('Escape')
  await reopen()
  assert.equal(await page.locator('#feedback-list [data-state=resolved]').count(),1)
  await click(edit)
  await jump(6,72)
  assert.deepEqual((await state()).assembly,prior.assembly)
  await click('#revision-resolve')
  await page.waitForFunction(()=>document.querySelector('#revision-open').textContent==='3 open')
  await render()
  assert.ok(await page.isHidden('#feedback-count'))
  const updated=await state()
  assert.notEqual(updated.versions[0].runs.at(-1).take,prior.assemblyReview.take)
  assert.deepEqual(updated.links,prior.links)
  assert.deepEqual(errors,[])
  console.log('Review to edit, draft protection, frame mapping, mobile, resolution, reload and fresh export passed')
} finally {
  await browser?.close()
  server.close()
}
