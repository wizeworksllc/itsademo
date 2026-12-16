import { once } from 'node:events'
import { mkdtemp } from 'node:fs/promises'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { start } from '../server.mjs'
import { sample } from '../public/model.mjs'
import { defaultCaptions } from '../public/caption-plan.mjs'
import { matchCutFrame } from '../public/cut-plan.mjs'
import { fixture } from './assembly-fixtures.mjs'

const source={take:'same',sha256:'original',first:0,last:59}
const held={...source,freezes:[{frame:29,frames:30}]}
const card={card:'opening',frames:45,title:'Welcome'}
assert.equal(matchCutFrame([source],[card,held],35),110)
assert.equal(matchCutFrame([held],[source],48),29)
assert.equal(matchCutFrame([source],[{...source,first:30},{...source,last:29}],54),24)
assert.equal(matchCutFrame([source],[{...source,speed:2}],7),undefined)
assert.equal(matchCutFrame([source],[source,source],10),undefined)
assert.equal(matchCutFrame([source],[{...source,sha256:'other'}],10),undefined)
assert.equal(matchCutFrame([card],[source,card],11),71)
assert.equal(matchCutFrame([card],[{...card,title:'Another card'}],11),undefined)
console.log('Source matching across trims, holds, duplicates, speed changes and cards passed')

const server=start(0)
await once(server,'listening')
const origin='http://127.0.0.1:'+server.address().port
let browser
try {
  const folder=await mkdtemp('web/.local/cut-playback-')
  console.log(folder)
  const {clip,run}=await fixture(true)
  const gallery={...clip,title:'Project gallery',first:0,last:59}
  const next={...clip,title:'New project',first:60,last:119}
  const subtitles={...defaultCaptions(),cues:[{start:0,end:60,text:'Browse projects.'},{start:60,end:120,text:'Choose New project.'}]}
  const draft=sample('https://studio.invalid')
  const cut={name:'Gallery walkthrough',at:Date.now(),clips:[gallery,next],mix:{original:60},
    subtitles:{...subtitles,burn:false},selection:0,index:0,offset:0}
  const entry={assembly:[{...next,speed:2},gallery],subtitles,mix:{original:80},savedCuts:[cut],
    versions:[{at:run.at,draft,runs:[run]}]}
  const data={active:0,projects:[draft],entries:[entry]}
  browser=await chromium.launch({channel:'chrome',headless:true,chromiumSandbox:true})
  const page=await browser.newPage({viewport:{width:1360,height:1020}})
  const errors=[],requests=[]
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
  page.on('request',r=>{if (/\/(preview|assemble)$/.test(r.url())) requests.push(r)})
  page.setDefaultTimeout(10000)
  const click=s=>page.locator(s).click()
  const saved=()=>page.evaluate(()=>localStorage.getItem('itsademo.studio.v1'))
  const open=async()=>{
    await page.evaluate(d=>localStorage.setItem('itsademo.studio.v1',JSON.stringify(d)),data)
    await page.reload()
    await click('#assemble')
    await page.waitForSelector('#cut-render:enabled')
    await click('#cut-saved')
  }
  const preview=()=>page.getByRole('button',{name:'Preview '+cut.name}).click()
  async function ready(id,at) {
    await page.waitForFunction(({id,at})=>{
      const el=document.querySelector('#playback-'+id)
      return !el.hidden && !el.seeking && el.readyState>=2 && Math.floor(el.currentTime*30+.0001)===at
    },{id,at},{timeout:30000})
  }
  await page.goto(origin+'/studio')
  await open()
  const baseline=await saved()
  await page.route('**/preview',route=>route.abort(),{times:1})
  await preview()
  await page.waitForSelector('#playback-retry:visible')
  await click('#playback-retry')
  await ready('a',0)
  assert.equal(requests.length,2)
  assert.equal(requests[1].postDataJSON().mix.original,60)
  assert.ok(!requests[1].postDataJSON().captions)
  await page.waitForFunction(()=>document.querySelector('#playback-a').textTracks[0]?.activeCues?.[0]?.text==='Browse projects.')
  await page.selectOption('#playback-chapter','1')
  await ready('a',60)
  await click('#playback-next')
  await ready('a',61)
  await click('#playback-prev')
  await ready('a',60)
  await page.locator('#playback-a').evaluate(v=>{v.muted=true;v.currentTime=80.5/30})
  await ready('a',80)
  await page.check('#playback-inspect')
  assert.ok(await page.locator('#playback-a').evaluate(v=>v.paused && !v.controls))
  await page.locator('#cut-playback').screenshot({path:join(folder,'compare.png')})
  await click('#playback-current')
  await ready('b',10)
  assert.ok(await page.locator('#playback-b').evaluate(v=>v.paused && !v.controls))
  assert.equal(requests.length,3)
  assert.equal(requests[2].postDataJSON().mix.original,80)
  assert.equal(requests[2].postDataJSON().captions.burn,true)
  assert.equal(await page.locator('#playback-b track').count(),0)
  assert.equal(await page.locator('#playback-b').evaluate(v=>v.muted),true)
  assert.match(await page.textContent('#playback-hint'),/Matched footage/)
  await click('#playback-saved')
  await ready('a',80)
  await page.selectOption('#playback-align','time')
  await click('#playback-current')
  await ready('b',80)
  await click('#playback-saved')
  await ready('a',80)
  await page.selectOption('#playback-align','source')
  await page.locator('#playback-a').evaluate(v=>v.currentTime=95.5/30)
  await click('#playback-current')
  await ready('b',89)
  assert.match(await page.textContent('#playback-hint'),/No unique frame match.*last frame/)
  await page.setViewportSize({width:390,height:844})
  assert.ok(await page.locator('#cut-playback').evaluate(el=>el.scrollWidth<=el.clientWidth))
  assert.ok(await page.locator('#playback-clock').evaluate(el=>el.clientHeight<24))
  await page.screenshot({path:join(folder,'mobile.png')})
  await page.uncheck('#playback-inspect')
  await page.selectOption('#playback-chapter','0')
  await ready('b',0)
  await page.locator('#playback-b').evaluate(v=>v.play())
  await click('#playback-saved')
  await page.waitForFunction(()=>!document.querySelector('#playback-a').paused && document.querySelector('#playback-b').paused)
  await page.keyboard.press('Escape')
  assert.ok(await page.isVisible('#saved-cuts'))
  assert.equal(await page.locator('#cut-playback video[src],#cut-playback track').count(),0)
  assert.equal(requests.length,3)
  assert.equal(await saved(),baseline)
  // Hold the request before it reaches the local worker, then dismiss the preview.
  const pending=page.waitForRequest(r=>r.url().endsWith('/preview'))
  let release
  const gate=new Promise(resolve=>release=resolve)
  await page.route('**/preview',async route=>{await gate;await route.abort()},{times:1})
  await preview()
  await pending
  await click('#playback-back')
  release()
  assert.equal(await saved(),baseline)
  assert.equal(await page.locator('#cut-playback video[src]').count(),0)
  run.maskPlan={masks:[]}
  await open()
  const before=requests.length
  await preview()
  assert.match(await page.textContent('#playback-state'),/unmasked originals/i)
  await click('#playback-back')
  assert.equal(requests.length,before)
  delete run.maskPlan
  entry.assembly=cut.clips
  entry.subtitles=cut.subtitles
  entry.mix=cut.mix
  await open()
  await preview()
  assert.ok(await page.isHidden('#playback-options'))
  await ready('a',0)
  await click('#playback-close')
  const ref=await page.evaluate(async()=>{
    const {storeKit,builtin}=await import('/brand-kit.mjs')
    return storeKit({...await builtin(),name:'Original artwork'})
  })
  cut.clips=[{...card,subtitle:'Tour',brand:ref.id},gallery,next]
  await open()
  const branded=await saved()
  await preview()
  await ready('a',0)
  assert.equal(requests.at(-1).postDataJSON().brand.name,'Original artwork')
  assert.equal(await page.locator('#playback-a').evaluate(v=>Math.round(v.duration*30)),165)
  await click('#playback-back')
  assert.equal(await saved(),branded)
  assert.ok(requests.every(r=>r.url().endsWith('/preview')))
  assert.deepEqual(errors,[])
  console.log('Preview retry, source and timestamp switching, brand snapshots, subtitles, audio, caching, mobile, privacy warning, cancellation and unchanged draft passed')
} finally {
  await browser?.close()
  server.close()
}
