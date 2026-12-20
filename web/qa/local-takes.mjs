import assert from 'node:assert/strict'
import { once } from 'node:events'
import { randomBytes } from 'node:crypto'
import { mkdir, mkdtemp, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { start } from '../server.mjs'
import { sample } from '../public/model.mjs'

const root = fileURLToPath(new URL('../.local/',import.meta.url))
await mkdir(root,{recursive:true})
const dir = await mkdtemp(join(root,'studio-run-'))
const server = start(0)
await once(server,'listening')
const origin = 'http://127.0.0.1:' + server.address().port
let browser
try {
  const id = randomBytes(32).toString('hex')
  const startURL = origin+'/studio-api/'+id+'/start'
  const headers = {origin,'x-itsademo':'studio','content-type':'application/json'}
  const post = (body,extra={}) => fetch(startURL,{method:'POST',headers:{...headers,...extra},body:JSON.stringify(body)})
  assert.equal((await post({}, {origin:'https://remote.example'})).status,403)
  assert.equal((await post({}, {'x-itsademo':''})).status,403)
  assert.equal((await post({...sample(origin),url:'file:///path'})).status,400)
  assert.equal((await post({...sample(origin),brand:'outside.json'})).status,400)
  assert.equal((await fetch(startURL)).status,405)
  assert.equal((await fetch(origin+'/.local/takes/'+id+'/movie.mp4')).status,404)
  console.log('Origin, method and draft checks passed')
  browser = await chromium.launch({channel:process.env.BROWSER||'chrome',headless:true,chromiumSandbox:true})
  const page = await browser.newPage({viewport:{width:1366,height:850}})
  page.setDefaultTimeout(10000)
  const errors = []
  page.on('pageerror',err=>{errors.push(err.message); console.log(err.message)})
  const requests = []
  page.on('request',r=>{ if (r.url().endsWith('/start')) requests.push(r.url()) })
  const click = sel => page.locator(sel).click()
  const screenshot = tag => page.screenshot({path:join(dir,tag+'.png')})
  const download = async sel => {
    const pending = page.waitForEvent('download')
    await click(sel)
    const file = await pending
    const path = join(dir,file.suggestedFilename())
    await file.saveAs(path)
    return path
  }
  await page.goto(origin+'/studio')
  console.log('Test folder',dir)
  await page.waitForSelector('.local-note')
  for(const mode of ['preview','script']){
    await click('#'+mode)
    await click('#expand-view')
    await page.waitForSelector('#large-view '+(mode==='preview'?'video':'#json'))
    await page.keyboard.press('Escape')
    await page.waitForSelector('.work > #screen')
  }
  await click('#brand-link')
  await page.waitForSelector('#brands .brand-layout:not([inert]) #logo-art[src]')
  await click('#apply-brand')
  await click('#record')
  const authored=sample(origin).scenes.reduce((count,scene)=>count+scene.steps.length,0)
  assert.ok((await page.innerText('#capture-summary')).includes(authored+' steps'))
  assert.ok(await page.locator('#capture-scenes li').count()>authored)
  await screenshot('plan')
  assert.equal(requests.length,0)
  await click('#start-run')
  try {
    await page.waitForSelector('#capture-scenes [data-state=active]')
    await screenshot('recording')
    assert.equal((await post(sample(origin))).status,409)
    await page.reload()
    await click('#record')
    await page.waitForSelector('#inspect-run:visible',{timeout:90000})
    assert.equal(requests.length,1)
    await screenshot('finished')
    assert.equal(await page.textContent('#capture-label'),'Recording complete')
    const report = JSON.parse(await readFile(await download('#get-report'),'utf8'))
    assert.equal(report.status,'complete')
    assert.equal(report.settings.embedded,true)
    assert.equal(report.settings.voice,false)
    assert.ok(report.steps.every(s=>s.status==='done'))
    assert.ok(!report.scenario.file)
    const movie = await readFile(await download('#get-movie'))
    assert.equal(movie.length,report.output.bytes)
    await click('#inspect-run')
    await page.waitForFunction(()=>document.querySelector('#video-check').textContent==='Hash matches')
    assert.match(await page.textContent('#script-check'),/Version 1/)
    await click('#save-run')
    await click('#review .close')
    await page.reload()
    await click('#latest-take')
    await page.waitForSelector('#inspect-run:visible')
    await click('#capture .close')
    await click('#versions')
    await click('#records p button')
    await page.waitForSelector('#inspect-run:visible')
    await click('#capture .close')
    console.log('Branded recording, reload recovery, movie and report downloads, review and history passed')
    await page.setViewportSize({width:390,height:844})
    await click('#detach')
    await click('#record')
    await screenshot('phone')
    assert.ok(await page.evaluate(()=>document.querySelector('#capture').scrollWidth<=innerWidth))
    await click('#start-run')
    await page.waitForSelector('#capture-scenes [data-state=active]')
    page.once('dialog',dialog=>dialog.accept())
    await click('#stop-run')
    await page.waitForFunction(()=>document.querySelector('#capture-label').textContent==='Recording stopped')
    await click('#capture .close')
    console.log('Mobile preflight and cancellation passed')
    await page.getByPlaceholder('Target').fill('Missing heading')
    await click('#record')
    await click('#start-run')
    await page.waitForSelector('#inspect-run:visible',{timeout:45000})
    assert.equal(await page.textContent('#capture-label'),'Recording failed')
    await click('#inspect-run')
    await click('#fix')
    assert.equal(await page.getByPlaceholder('Target').inputValue(),'Missing heading')
    assert.equal(requests.length,3)
    assert.deepEqual(errors,[])
    console.log('Failed take → inspect → edit failed step passed')
  } catch (error) {
    console.log(await page.textContent('#capture'))
    await screenshot('error')
    throw error
  }
} finally {
  await browser?.close()
  server.close()
}
