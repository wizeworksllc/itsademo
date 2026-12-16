import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtemp,readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { start } from '../server.mjs'
import { sample } from '../public/model.mjs'
import { defaultCaptions } from '../public/caption-plan.mjs'
import { dir,fixture,key } from './assembly-fixtures.mjs'

const server=start(0)
await once(server,'listening')
const origin='http://127.0.0.1:'+server.address().port
let browser
try {
  const a=await fixture(false),b=await fixture(true)
  const folder=await mkdtemp('web/.local/saved-export-')
  console.log(folder)
  browser=await chromium.launch({channel:'chrome',headless:true,chromiumSandbox:true})
  const page=await browser.newPage({viewport:{width:1360,height:940}})
  page.setDefaultTimeout(10000)
  const errors=[],requests=[]
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
  page.on('request',r=>{if (r.url().endsWith('/assemble')) requests.push(r)})
  await page.goto(origin+'/studio')
  const brand=await page.evaluate(async()=>{
    const {builtin,storeKit}=await import('/brand-kit.mjs')
    return (await storeKit({...await builtin(),name:'Short demo',accent:'#026651'})).id
  })
  const draft=sample('https://studio.invalid')
  const name='Quick tour / Intro'
  const card={card:'opening',title:'Meet Forma',subtitle:'Create your first project',frames:30,brand}
  const subtitles={...defaultCaptions(),burn:true,cues:[{start:31,end:55,text:'Choose a template.'}]}
  const cut={name,at:Date.now(),clips:[card,{...b.clip,first:0,last:29},{...b.clip,first:60,last:74,title:'Finish'}],
    mix:{original:45},subtitles,index:0,offset:0,selection:0}
  const clean={...cut,name:'Clean edit',subtitles:{...subtitles,burn:false,cues:[
    {start:30,end:90,text:'Open the gallery.'},{start:90,end:120,text:'Beyond the cut'}]}}
  const entry={assembly:[a.clip],versions:[a,b].map(({run})=>({draft,at:run.at,runs:[run]})),
    savedCuts:[cut,clean,{...cut,name:'Missing media',clips:[{...b.clip,take:key()}]},
      {...cut,name:'Cards only',clips:[card]},{...cut,name:'Private recording',clips:[a.clip]}]}
  a.run.maskPlan={ranges:[]}
  const saved=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('itsademo.studio.v1')).entries[0])
  const click=sel=>page.locator(sel).click()
  const create=label=>page.getByRole('button',{name:'Create video from '+label,exact:true}).click()
  const idle=()=>page.waitForSelector('#saved-checking',{state:'hidden'})
  const open=async()=>{
    await click('#assemble')
    await page.waitForSelector('#cut-render:enabled')
  }
  await page.evaluate(data=>localStorage.setItem('itsademo.studio.v1',JSON.stringify(data)),{active:0,projects:[draft],entries:[entry]})
  await page.reload()
  await open()
  await click('#cut-copy')
  await click('#cut-saved')
  const before=await saved()
  assert.equal(before.assembly.length,2)
  await page.locator('#saved-cuts').screenshot({path:join(folder,'desktop.png')})
  for (const width of [390,320,620,621]) {
    await page.setViewportSize({width,height:844})
    assert.ok(await page.locator('#saved-cuts').evaluate(el=>el.scrollWidth<=el.clientWidth),'Overflow at '+width)
    if (width===390) await page.screenshot({path:join(folder,'mobile.png')})
  }
  await page.setViewportSize({width:1360,height:940})
  await create('Cards only')
  assert.match(await page.textContent('#saved-status'),/at least one recording/)
  let warning
  page.once('dialog',d=>{warning=d.message();return d.dismiss()})
  await create('Private recording')
  assert.match(warning,/Unmasked originals in chapters 1\./)
  await create('Missing media')
  await idle()
  assert.match(await page.textContent('#saved-status'),/unavailable/)
  const movie='**/'+b.run.take+'/movie'
  let resume
  const gate=new Promise(resolve=>{resume=resolve})
  await page.route(movie,async route=>{await gate;await route.continue().catch(()=>{})},{times:1})
  const waiting=page.waitForRequest(movie)
  await create(name)
  await waiting
  await click('#saved-stop')
  await idle()
  resume()
  assert.deepEqual(await saved(),before)
  const raw=await page.evaluate(()=>localStorage.getItem('itsademo.studio.v1'))
  await page.evaluate(v=>localStorage.setItem('itsademo.studio.v1',v+' '),raw)
  await create(name)
  await idle()
  assert.match(await page.textContent('#saved-status'),/could not be saved/)
  await page.evaluate(v=>localStorage.setItem('itsademo.studio.v1',v),raw)
  assert.equal(requests.length,0)
  console.log('Mobile layout, incomplete cut, privacy confirmation, unavailable source, cancellation and conflicting write passed')
  await create(name)
  await page.waitForSelector('#inspect-run:visible,#capture-alert:visible',{timeout:45000})
  assert.equal(await page.textContent('#capture-label'),'Assembly saved',await page.textContent('#capture-alert'))
  assert.equal(await page.textContent('#capture-heading'),name)
  assert.equal(requests.length,1)
  assert.ok(!requests[0].postData().includes(name))
  assert.equal(requests[0].postDataJSON().brand.name,'Short demo')
  const result=await saved()
  const out=result.versions[1].runs.at(-1)
  assert.equal(out.cutName,name)
  assert.deepEqual(out.captions,subtitles)
  const report=JSON.parse(await readFile(join(dir(out.take),'report.json'),'utf8'))
  assert.ok(!JSON.stringify(report).includes(name))
  assert.equal(report.frames,75)
  assert.deepEqual(report.clips.map(c=>c.title),cut.clips.map(c=>c.title))
  assert.deepEqual(report.captions,subtitles)
  assert.equal(report.mix.original,45)
  result.versions[1].runs.pop()
  assert.deepEqual(result,before)
  const download=page.waitForEvent('download')
  await click('#get-movie')
  const file=await download
  assert.equal(file.suggestedFilename(),'assembly-Quick-tour-Intro.mp4')
  assert.deepEqual(await readFile(await file.path()),await readFile(join(dir(out.take),'movie.mp4')))
  assert.equal(await page.textContent('#capture-lines'),'Burned-in captions · 1 line')
  await page.locator('#capture').screenshot({path:join(folder,'download.png')})
  const getLines=async(format,filename)=>{
    const download=page.waitForEvent('download')
    await click('#get-'+format)
    const file=await download
    assert.equal(file.suggestedFilename(),filename)
    return readFile(await file.path(),'utf8')
  }
  assert.match(await getLines('srt','assembly-Quick-tour-Intro.srt'),/00:00:01,033 --> 00:00:01,833\nChoose a template\./)
  await click('#capture .close')
  await click('#saved-cuts .close')
  await click('#cut-undo')
  assert.deepEqual((await saved()).assembly,[a.clip])
  await click('#cut-saved')
  // Interrupt polling after the server accepts the job. Reload must never resubmit.
  await page.route('**/status',route=>route.abort(),{times:1})
  await create(clean.name)
  await page.waitForSelector('#reconnect:visible')
  const pending=(await saved()).versions[1]
  assert.equal(pending.pendingCutName,clean.name)
  await page.reload()
  await page.waitForFunction(()=>!JSON.parse(localStorage.getItem('itsademo.studio.v1')).entries[0].versions[1].pending,null,{timeout:45000})
  const after=await saved()
  assert.equal(requests.length,2)
  assert.equal(after.versions[1].runs.at(-1).take,pending.pending)
  assert.equal(after.versions[1].runs.at(-1).cutName,clean.name)
  assert.equal(after.versions[1].pendingCutName,undefined)
  assert.deepEqual(after.assembly,entry.assembly)
  assert.deepEqual(after.savedCuts,before.savedCuts)
  await click('#versions')
  assert.equal(await page.locator('#records p').filter({hasText:name}).count(),1)
  const rows=page.locator('#records p').filter({hasText:clean.name})
  assert.equal(await rows.count(),1)
  await rows.first().getByText('Open take').click()
  assert.equal(await page.textContent('#capture-heading'),clean.name)
  await page.waitForSelector('#get-vtt:visible')
  assert.equal(await page.textContent('#capture-lines'),'Separate captions · 1 line')
  const text=await getLines('vtt','assembly-Clean-edit.vtt')
  assert.match(text,/^WEBVTT\n\n00:00:01\.000 --> 00:00:02\.500\nOpen the gallery\./)
  assert.ok(!text.includes('Beyond the cut'))
  await page.setViewportSize({width:390,height:844})
  assert.ok(await page.locator('#capture').evaluate(el=>el.scrollWidth<=el.clientWidth))
  await page.locator('#capture').screenshot({path:join(folder,'clean.png')})
  await click('#inspect-run')
  await page.waitForSelector('#review[open]')
  assert.deepEqual(errors,[])
  console.log('Branded cut, first recording version, captions, audio, MP4 download, undo, reload without resubmission, History and Review passed')
} finally {
  await browser?.close()
  server.close()
}
