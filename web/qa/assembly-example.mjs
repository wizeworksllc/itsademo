// Studio-only demo. Record the bundled Forma app in an isolated browser, then
// use the same card, preview and export controls available to authors.
import { once } from 'node:events'
import { mkdir,mkdtemp,readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { start } from '../server.mjs'
import { chapterList } from '../local-assembly.mjs'
import { hashFile } from '../../src/evidence.js'

const server=start(0)
await once(server,'listening')
const origin='http://127.0.0.1:'+server.address().port
let browser
try {
  await mkdir('web/.local',{recursive:true})
  const dir=await mkdtemp('web/.local/assembly-example-')
  browser=await chromium.launch({channel:'chrome',headless:true,chromiumSandbox:true})
  const page=await browser.newPage({viewport:{width:1360,height:960}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(12000)
  const click=s=>page.locator(s).click()
  const ready=()=>page.waitForSelector('#cut-render:enabled')
  async function result(label) {
    await page.waitForSelector('#inspect-run:visible,#capture-alert:visible',{timeout:65000})
    assert.equal(await page.textContent('#capture-label'),label,await page.innerText('#capture'))
  }
  async function save(id,name) {
    const pending=page.waitForEvent('download')
    await click(id)
    const file=join(dir,name)
    await (await pending).saveAs(file)
    return file
  }
  await page.goto(origin+'/studio')
  await page.waitForSelector('#timeline button')
  assert.equal(new URL(await page.inputValue('#url')).origin,origin)
  await click('#record')
  await click('#start-run')
  await result('Recording complete')
  await click('#capture .close')
  await click('#assemble')
  await click('#cut-add')
  await ready()
  await page.fill('#cut-title','Create a project in Forma')
  await click('[data-card="closing"]')
  await page.fill('#cut-headline','Make your own demo')
  await page.fill('#cut-subtitle','itsademo.app')
  await click('[data-card="opening"]')
  await page.fill('#cut-headline','Your first project')
  await page.fill('#cut-subtitle','A quick tour of Forma')
  await click('[data-transition="wipe"]')
  await click('#cut-preview')
  await page.waitForSelector('#cut-join-canvas:visible')
  await page.waitForSelector('#cut-join-canvas',{state:'hidden'})
  await page.waitForSelector('.seq-item:not(.card) canvas[data-loaded=yes]')
  await page.locator('#assembly').evaluate(el=>el.scrollTop=0)
  await page.screenshot({path:join(dir,'editor.png')})
  await click('#seq-play')
  await page.waitForFunction(()=>!document.querySelector('#seq-movie').paused,null,{timeout:45000})
  const preview=await page.locator('#seq-movie').evaluate(v=>({width:v.videoWidth,height:v.videoHeight,frames:Math.round(v.duration*30)}))
  assert.equal(preview.width,960)
  assert.equal(preview.height,540)
  await page.waitForFunction(()=>document.querySelector('#seq-movie').currentTime>3.3)
  assert.equal(await page.getAttribute('.cut-row:nth-child(2) button:first-child','aria-pressed'),'true')
  await page.screenshot({path:join(dir,'playing.png')})
  await page.waitForFunction(()=>document.querySelector('#seq-movie').ended,null,{timeout:30000})
  await page.press('#seq-ruler','Home')
  for (let i=0;i<7;i++) await page.press('#seq-ruler','Shift+ArrowRight')
  await click('#seq-split')
  await ready()
  assert.equal(await page.inputValue('#cut-first'),'138')
  assert.equal(await page.locator('.cut-row').count(),4)
  await page.waitForFunction(()=>document.querySelectorAll('.seq-item:not(.card) canvas[data-loaded=yes]').length===2)
  await page.press('#seq-ruler','Shift+ArrowRight')
  await page.waitForFunction(()=>document.querySelector('#cut-video').readyState>=3 && !document.querySelector('#cut-video').seeking)
  await page.waitForSelector('#seq-split:enabled')
  await page.screenshot({path:join(dir,'split.png')})
  await click('#cut-undo')
  await ready()
  assert.equal(await page.inputValue('#cut-frame'),'138')
  assert.equal(await page.locator('.cut-row').count(),3)
  await click('#cut-render')
  await result('Assembly saved')
  const file=await save('#get-movie','Forma.mp4')
  const report=JSON.parse(await readFile(await save('#get-report','Forma.run.json'),'utf8'))
  assert.equal(await hashFile(file),report.output.sha256)
  assert.equal(preview.frames,report.frames)
  assert.deepEqual((await chapterList(file)).map(c=>c.title),['Your first project','Create a project in Forma','Make your own demo'])
  await click('#inspect-run')
  await page.waitForSelector('#approve:enabled')
  assert.equal(await page.textContent('#video-check'),'Hash matches')
  assert.deepEqual(errors,[])
  console.log(file,report.output.seconds+'s',report.frames+' frames',await chapterList(file))
} finally {
  await browser?.close()
  server.close()
}
