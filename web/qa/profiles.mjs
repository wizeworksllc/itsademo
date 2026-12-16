import assert from 'node:assert/strict'
import { EventEmitter,once } from 'node:events'
import { randomBytes } from 'node:crypto'
import { mkdir,mkdtemp } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { start } from '../server.mjs'
import { sample } from '../public/model.mjs'
import { checkReport,findVersion,matchesTake } from '../public/evidence.mjs'
import { profilePath } from '../../src/profile.js'

const root = fileURLToPath(new URL('../.local/',import.meta.url))
await mkdir(root,{recursive:true})
const dir = await mkdtemp(join(root,'profiles-'))
const chrome = {channel:'chrome',headless:true,chromiumSandbox:true,env:{...process.env},timeout:9000}
const site = 'https://gallery.invalid'
const browser = await chromium.launch(chrome)
process.env.ITSADEMO_QA_PREV_HOME = homedir()
process.env.USERPROFILE = process.env.HOME = process.env.ITSADEMO_QA_HOME = dir
assert.equal(homedir(),dir)
let profile, launches = 0
const launch = async (url,flags) => {
  assert.equal(url,site)
  assert.deepEqual(flags,['--new-window'])
  launches++
  const child = new EventEmitter()
  child.unref = ()=>{}
  profile = await chromium.launchPersistentContext(profilePath(site),chrome)
  const page = profile.pages()[0]
  await page.route('**/*',r=>r.fulfill({contentType:'text/html',body:'<p>Fixture</p>'}))
  await page.goto(site)
  await page.evaluate(()=>{localStorage.demo='active'})
  profile.once('close',()=>child.emit('close',0))
  setImmediate(()=>child.emit('spawn'))
  return child
}
const server = start(0,{launch:(...args)=>launch(...args).catch(error=>{console.error(error);throw error}),
  entry:fileURLToPath(new URL('profile-worker.mjs',import.meta.url))})
await once(server,'listening')
const origin = 'http://127.0.0.1:'+server.address().port
const id = randomBytes(32).toString('hex')
const post = (action,body,from=origin)=>fetch(origin+'/studio-api/'+id+'/'+action,{
  method:'POST',headers:{origin:from,'Content-Type':'application/json','X-Itsademo':'studio'},body:JSON.stringify(body)})
try {
  const draft = sample(site)
  draft.scenes.length = 1
  draft.zoom = false
  const version = {draft}
  const report = {kind:'supervised',origin:site,finishedAt:new Date().toISOString(),status:'failed',events:[]}
  assert.equal(await findVersion(report,[version]),null)
  assert.equal(await matchesTake(report,version,'supervise'),true)
  assert.equal(await matchesTake({...report,origin:'https://other.invalid'},version,'supervise'),false)
  assert.throws(()=>checkReport({...report,status:'complete'}))
  assert.throws(()=>checkReport({...report,events:[{at:0,event:'unknown'}]}))
  for (const action of ['login','profile','supervise','start-profile','start-profile-window']) {
    assert.equal((await post(action,draft,'https://other.invalid')).status,403)
    for (const url of ['http://gallery.invalid','file:///tmp','https://user@example.test','--app=https://example.test'])
      assert.equal((await post(action,{...draft,url})).status,400)
  }
  assert.equal((await post('start-profile',draft)).status,409)
  assert.equal((await post('start',{...draft,profile:true})).status,400)
  assert.equal(launches,0)
  const page = await browser.newPage({viewport:{width:1250,height:900}})
  page.setDefaultTimeout(15000)
  const errors = [], starts = []
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
  page.on('request',r=>{if (/\/(start-profile|supervise)$/.test(r.url())) starts.push(r.url())})
  const click = sel=>page.locator(sel).click()
  const label = text=>page.waitForFunction(t=>document.querySelector('#capture-label').textContent===t,text)
  const mode = value=>click('input[name="capture-mode"][value="'+value+'"]')
  await page.goto(origin+'/studio')
  await click('#record')
  await mode('start-profile')
  assert.equal(await page.textContent('#profile-site'),'HTTPS required')
  assert.ok(await page.isDisabled('#start-run'))
  await click('#capture .close')
  await page.evaluate(d=>localStorage.setItem('itsademo.studio.v1',JSON.stringify({active:0,projects:[d]})),draft)
  await page.reload()
  await click('#record')
  await mode('start-profile')
  await click('#open-login')
  await page.waitForFunction(()=>document.querySelector('#profile-site').textContent==='Sign-in window open' ||
    document.querySelector('#profile-note').textContent.includes('retry'))
  assert.equal(await page.textContent('#profile-site'),'Sign-in window open',await page.textContent('#profile-note'))
  assert.equal(launches,1)
  assert.ok(await page.isDisabled('#start-run'))
  assert.equal((await post('login',{url:site})).status,409)
  assert.equal((await post('start-profile',draft)).status,409)
  assert.equal((await post('supervise',{url:site})).status,409)
  await profile.close()
  await page.waitForSelector('#start-run:enabled')
  assert.match(await page.textContent('#profile-note'),/Profile found/)
  assert.equal((await (await post('profile',{url:site+':444'})).json()).found,false)
  if (process.platform === 'win32') {
    await click('#include-window')
    assert.match(await page.textContent('#capture-summary'),/Address bar visible/)
    await click('#include-window')
  }
  await click('#start-run')
  await page.waitForSelector('#inspect-run:visible',{timeout:50000})
  assert.equal(await page.textContent('#capture-label'),'Recording complete',await page.textContent('#capture-alert'))
  const result = await (await fetch(starts[0].replace(/start-profile$/,'report'),{
    method:'POST',headers:{origin,'Content-Type':'application/json','X-Itsademo':'studio'}})).json()
  assert.equal(result.settings.profile,true)
  assert.ok(result.steps.every(s=>s.status==='done'))
  assert.ok(!JSON.stringify(result).includes(dir))
  await click('#capture .close')
  await click('#record')
  assert.ok(await page.isChecked('input[value="start"]'))
  console.log('Private sign-in handoff, isolated persistent Chrome, recording with saved state and fresh defaults passed')
  await mode('supervise')
  if (process.platform === 'win32') {
    assert.ok(await page.isHidden('#capture-scenes'))
    await click('#start-run')
    await label('Capture paused')
    assert.ok(await page.isHidden('#stop-run'))
    await label('Recording in Chrome')
    await page.reload()
    await click('#record')
    await label('Capture paused')
    await label('Recording complete')
    await click('#inspect-run')
    await page.waitForFunction(()=>document.querySelector('#video-check').textContent==='Hash matches')
    assert.equal(await page.textContent('#script-check'),'No script executed')
    assert.equal(await page.locator('.capture-event').count(),3)
    assert.ok(await page.isHidden('#fix'))
    await click('#save-run')
    await click('#review .close')
    await page.reload()
    await click('#latest-take')
    await label('Recording complete')
    assert.ok(await page.isHidden('#capture-scenes'))
    await click('#inspect-run')
    await page.waitForSelector('#edit-masks:visible')
    await page.locator('#movie').evaluate(video=>{video.currentTime=1.5})
    await click('#edit-masks')
    await click('#mask-add')
    assert.equal(await page.inputValue('#mask-frame'),'45')
    await page.waitForFunction(()=>Math.floor(document.querySelector('#mask-video').currentTime*30)===45)
    await click('#mask-in')
    const submitted = page.waitForResponse(res=>res.url().endsWith('/mask') && res.status()===202)
    await click('#render-masks')
    await submitted
    await page.reload()
    await click('#record')
    await label('Masked copy saved')
    assert.equal(launches,1)
    console.log('Supervised sample, frame positioning, mask rendering and reload recovery passed')
    await click('#capture .close')
    await page.setViewportSize({width:360,height:780})
    await page.fill('#url',site+'/discard')
    await click('#record')
    await mode('supervise')
    assert.ok(await page.locator('#capture').evaluate(el=>el.scrollWidth<=el.clientWidth))
    await click('#start-run')
    await label('Take discarded')
    assert.ok(await page.isHidden('#get-movie'))
    assert.ok(await page.isHidden('#get-report'))
    assert.equal(starts.length,3)
    await click('#capture .close')
    await click('.review-link')
    await page.setInputFiles('#media',{
      name:'external.run.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(report))})
    await page.waitForFunction(()=>document.querySelector('#script-check').textContent==='No script executed')
    assert.ok(await page.isDisabled('#save-run'))
    assert.ok(await page.isHidden('#fix'))
    assert.ok(await page.isHidden('#edit-masks'))
    console.log('Simulated panel events, reload, manual review, history and discard passed')
  } else {
    await page.waitForFunction(()=>document.querySelector('#profile-site').textContent==='Windows required')
    assert.ok(await page.isDisabled('#start-run'))
  }
  assert.deepEqual(errors,[])
} finally {
  await profile?.close()
  await browser.close()
  server.close()
}
