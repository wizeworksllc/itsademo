import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtemp } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { start } from '../server.mjs'
import { sample } from '../public/model.mjs'
import { defaultCaptions } from '../public/caption-plan.mjs'
import { fixture } from './assembly-fixtures.mjs'

const server=start(0)
await once(server,'listening')
const origin='http://127.0.0.1:'+server.address().port
let browser
try {
  const {clip,run}=await fixture(true)
  Object.assign(clip,{title:'Project gallery',first:0,last:119,mute:true})
  const dir=await mkdtemp('web/.local/shared-captions-')
  console.log(dir)
  const draft=sample('https://studio.invalid')
  const cues=[
    {start:0,end:40,text:'Start in the project gallery.'},
    {start:45,end:87,text:'Choose New project and enter a name.'},
    {start:87,end:130,text:'Select <Create> & check the gallery.'},
    {start:140,end:150,text:'Past the end. Keep private.'}
  ]
  const data={active:0,projects:[draft],entries:[{assembly:[clip],subtitles:{...defaultCaptions(),burn:false,cues},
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
  const api=url=>origin+'/view/'+new URL(url).hash.slice(1)
  const info=async url=>(await fetch(api(url))).json()
  const refresh=async p=>p.evaluate(()=>window.dispatchEvent(new Event('pageshow')))
  const remove=async()=>{
    await click('#share-update')
    await page.waitForSelector('#share-update:not(.remove):visible')
  }
  await page.goto(origin+'/studio')
  await page.evaluate(d=>localStorage.setItem('itsademo.studio.v1',JSON.stringify(d)),data)
  await page.reload()
  await click('#assemble')
  await render()
  await click('#share-reviewed')
  await page.waitForSelector('#share-include:visible')
  assert.ok(!await page.isChecked('#share-include'))
  await click('#share-preview summary')
  assert.equal(await page.locator('#share-preview li').count(),3)
  assert.ok(!(await page.innerText('#share-preview')).includes('Keep private'))
  await page.locator('#share').screenshot({path:join(dir,'author.png')})
  const review=await create()
  const initial=await info(review)
  assert.ok(!initial.track)
  const viewer=await tab()
  await viewer.goto(review)
  await viewer.waitForSelector('#player:visible')
  assert.ok(await viewer.isHidden('#read'))
  await viewer.fill('#note','Check my draft note.')
  await viewer.press('#note','Enter')
  await click('#share-update')
  await page.waitForSelector('#share-update.remove')
  const shared=await info(review)
  assert.equal(shared.revision,initial.revision)
  const textURL=api(review)+'/'+shared.track+'.json'
  const response=await fetch(textURL)
  assert.match(response.headers.get('cache-control'),/no-store/)
  const track=await response.json()
  assert.deepEqual(track,{burned:false,cues:[...cues.slice(0,2),{...cues[2],end:120}]})
  await refresh(viewer)
  await viewer.waitForSelector('#cc[aria-pressed=true]')
  await viewer.waitForFunction(()=>document.querySelector('video').textTracks[0]?.cues?.length===3)
  await viewer.click('#read')
  await viewer.fill('#search','[?')
  assert.ok(await viewer.isVisible('#no-lines'))
  await viewer.fill('#search','GALLERY')
  assert.equal(await viewer.locator('#lines button:visible').count(),2)
  await viewer.click('#lines button:last-child')
  await viewer.waitForSelector('#lines button:last-child[aria-current=true]')
  assert.equal(await viewer.evaluate(()=>document.querySelector('video').textTracks[0].activeCues[0].getCueAsHTML().textContent),cues[2].text)
  await viewer.fill('#search','')
  await viewer.click('#cc')
  assert.equal(await viewer.evaluate(()=>document.querySelector('video').textTracks[0].mode),'disabled')
  await viewer.click('#cc')
  await viewer.click('#lines button:first-child')
  await viewer.waitForSelector('#lines button:first-child[aria-current=true]')
  await viewer.waitForFunction(()=>document.querySelector('video').readyState>=2)
  await viewer.screenshot({path:join(dir,'review.png')})
  await viewer.setViewportSize({width:390,height:844})
  assert.ok(await viewer.evaluate(()=>document.body.scrollWidth<=innerWidth))
  await viewer.screenshot({path:join(dir,'mobile.png'),fullPage:true})
  await remove()
  assert.equal((await fetch(textURL)).status,404)
  await refresh(viewer)
  await viewer.waitForSelector('#text-controls',{state:'hidden'})
  assert.equal(await viewer.locator('track,#lines button').count(),0)
  assert.match(await viewer.innerText('#list'),/Check my draft note/)
  await viewer.click('#send-notes')
  await viewer.waitForSelector('.sent')
  console.log('Private review, opt-in, search, native cues, mobile, removal and feedback passed')
  await click('#share .close')
  await click('#approve')
  await click('#share-reviewed')
  await page.check('#share-include')
  const approved=await create()
  const original=await info(approved)
  assert.ok(original.track)
  const embed=await tab()
  await embed.goto(approved.replace('/watch#','/embed#'))
  await embed.waitForFunction(()=>document.querySelector('video').textTracks[0]?.cues?.length===3)
  assert.ok(await embed.isHidden('#text-controls'))
  const watch=await tab()
  await watch.goto(approved)
  await watch.click('#read')
  await watch.waitForFunction(()=>document.querySelector('video').textTracks[0]?.cues?.length===3)
  await watch.locator('video').evaluate(async video=>{
    await video.play()
    video.pause()
  })
  await watch.fill('#search','project')
  await watch.locator('#search').blur()
  await watch.waitForFunction(()=>document.querySelector('video').textTracks[0]?.activeCues?.length===1)
  await watch.waitForTimeout(400)
  await watch.screenshot({path:join(dir,'watch.png')})
  await click('#share .close')
  await click('#review .close')
  await click('#assemble')
  await click('#cap-tab')
  await click('#cap-burn')
  await render()
  page.once('dialog',d=>d.accept())
  await click('#approve')
  await page.waitForFunction(()=>document.querySelector('#approve').textContent==='Approved')
  const replacement=await info(approved)
  assert.notEqual(replacement.revision,original.revision)
  assert.equal(replacement.track,undefined)
  assert.equal((await fetch(api(approved)+'/'+original.track+'.json')).status,404)
  await click('#share-reviewed')
  await page.waitForSelector('#share-update:visible')
  await click('#share-update')
  await page.waitForSelector('#share-update.remove')
  await refresh(watch)
  await watch.waitForFunction(()=>document.querySelectorAll('#lines button').length===3 && !document.querySelector('track'))
  assert.ok(await watch.isHidden('#cc'))
  assert.ok(await watch.isVisible('#read'))
  const current=await info(approved)
  const owner=(await state()).links.approved
  const manage=payload=>fetch(origin+'/studio-api/'+owner+'/link-captions',{method:'POST',
    headers:{origin,'Content-Type':'application/json','X-Itsademo':'studio'},body:JSON.stringify(payload)})
  const edit={take:(await state()).approval.take,revision:current.revision,track:current.track,cues:null}
  assert.equal((await manage({...edit,revision:original.revision})).status,409)
  assert.equal((await manage({...edit,cues:[{start:1,end:5,text:'Wrong caption'}]})).status,400)
  page.once('dialog',d=>d.accept())
  await click('#share-revoke')
  await page.waitForSelector('#share-new:visible')
  await refresh(watch)
  await watch.waitForSelector('#notice:visible')
  assert.equal(await watch.locator('#lines button').count(),0)
  assert.equal((await fetch(api(approved)+'/'+current.track+'.json')).status,404)
  assert.deepEqual(errors,[])
  console.log('Approved viewer, embed, replacement, burned text, stale updates and revocation passed')
} finally {
  await browser?.close()
  server.close()
}
