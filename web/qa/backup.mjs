import { once } from 'node:events'
import { mkdtemp,readFile,access } from 'node:fs/promises'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { start } from '../server.mjs'
import { sample,blank } from '../public/model.mjs'
import { defaultCaptions } from '../public/caption-plan.mjs'
import { projectPlan,prefixSize,indexSize,decodeIndex } from '../public/backup-plan.mjs'
import { fixture,dir,key,ff } from './assembly-fixtures.mjs'

assert.throws(()=>projectPlan({project:blank(),entry:{versions:[{pending:key()}]}}),/Finish/)
const server=start(0)
await once(server,'listening')
const origin='http://127.0.0.1:'+server.address().port
const destination=start(0)
await once(destination,'listening')
const other='http://127.0.0.1:'+destination.address().port
let browser
try {
  const {clip,run}=await fixture(true)
  const folder=await mkdtemp('web/.local/backup-')
  console.log(folder)
  const sound=key(),path=join(folder,'sound.wav')
  ff('-f','lavfi','-i','sine=frequency=880:duration=0.3',path)
  const response=await fetch(origin+'/studio-api/'+sound+'/audio-import',{method:'POST',headers:{
    origin,'Content-Type':'application/octet-stream','X-Itsademo':'studio'},body:await readFile(path)})
  assert.equal(response.status,201)
  const {sha256,samples,peaks}=await response.json()
  const mix={original:25,voice:{id:sound,sha256,samples,peaks,start:18,volume:90,loop:false,fadeIn:0,fadeOut:0}}
  const subtitles={...defaultCaptions(),cues:[{start:32,end:60,text:'Choose the template.'}]}
  browser=await chromium.launch({channel:'chrome',headless:true,chromiumSandbox:true})
  const errors=[]
  async function fresh(base=origin) {
    const page=await browser.newPage({viewport:{width:1360,height:900}})
    page.setDefaultTimeout(9000)
    page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
    await page.goto(base+'/studio')
    return page
  }
  const library=page=>page.evaluate(()=>JSON.parse(localStorage.getItem('itsademo.studio.v1')))
  const original=await fresh()
  const brand=await original.evaluate(async()=>{
    const {storeKit,builtin}=await import('/brand-kit.mjs')
    return storeKit({...await builtin(),accent:'#026651',name:'Private sample'})
  })
  const draft={...sample('https://studio.invalid'),brand}
  const card={card:'opening',title:'Welcome',subtitle:'Take a look',frames:30,brand:brand.id}
  const cut={name:'Quick demo',at:Date.now(),clips:[card,clip],subtitles,mix,index:1,offset:5,selection:0}
  const secret=key()
  const entry={assembly:[clip],mix,subtitles,savedCuts:[cut],follow:{voice:true,captions:true},
    versions:[{at:run.at,draft,runs:[run],label:'First pass'}],links:{review:{token:secret}}}
  const data={projects:[draft],active:0,entries:[entry]}
  await original.evaluate(d=>localStorage.setItem('itsademo.studio.v1',JSON.stringify(d)),data)
  await original.reload()
  async function render(page) {
    await page.click('#assemble')
    await page.click('#cut-saved')
    await page.locator('.saved-render').first().click()
    await page.waitForSelector('#inspect-run:visible,#capture-alert:visible',{timeout:45000})
    assert.equal(await page.textContent('#capture-label'),'Assembly saved',await page.textContent('#capture-alert'))
    await page.click('#capture .close')
    await page.click('#saved-cuts .close')
    await page.click('#assembly .close')
  }
  await render(original)
  const baseline=await library(original)
  const exported=baseline.entries[0].versions[0].runs[1]
  exported.video=JSON.parse(await readFile(join(dir(exported.take),'report.json'),'utf8')).output.sha256
  baseline.entries[0].approval={take:exported.take,sha256:exported.video,at:Date.now()}
  baseline.entries[0].assemblyReview={take:exported.take,sha256:exported.video}
  projectPlan({project:draft,entry:baseline.entries[0]})
  await original.evaluate(d=>localStorage.setItem('itsademo.studio.v1',JSON.stringify(d)),baseline)
  await original.reload()
  await original.click('#library')
  await original.screenshot({path:join(folder,'projects.png')})
  await original.click('.back-up')
  await original.locator('#backup').screenshot({path:join(folder,'backup.png')})
  assert.equal(await original.textContent('#backup-counts'),'1 version · 2 videos · 1 saved cut · 1 audio file',await original.textContent('#backup-message'))
  const downloading=original.waitForEvent('download')
  await original.click('#backup-apply')
  await original.waitForSelector('#backup-apply',{state:'hidden'})
  assert.match(await original.textContent('#backup-message'),/Download started/)
  const file=await downloading
  const archive=await readFile(await file.path())
  assert.match(file.suggestedFilename(),/\.itsademo$/)
  const prefix=archive.subarray(0,prefixSize)
  const bytes=archive.subarray(prefixSize,prefixSize+indexSize(prefix))
  const index=await decodeIndex(prefix,bytes,archive.length)
  assert.equal(index.data.assets.length,3)
  for (const privateId of [secret,sound,run.take,exported.take]) assert.ok(!bytes.includes(privateId))
  assert.deepEqual(await library(original),baseline)
  console.log('Saved cut render, named version, archive download, deduplication and private ID isolation passed')

  const page=await fresh(other)
  const before=await library(page)
  const input=async buffer=>{
    await page.setInputFiles('#backup-file',{name:'project.itsademo',mimeType:'application/octet-stream',buffer})
    await page.waitForSelector('#backup-apply:visible,#backup-message.failed')
  }
  const close=()=>page.click('#backup-cancel')
  await page.click('#library')
  await page.setViewportSize({width:320,height:680})
  assert.ok(await page.locator('#projects').evaluate(el=>el.scrollWidth<=el.clientWidth))
  await page.setViewportSize({width:390,height:844})
  await page.screenshot({path:join(folder,'projects-mobile.png')})
  const bad=Buffer.from(archive)
  bad[prefixSize+4]^=1
  await input(bad)
  assert.match(await page.textContent('#backup-message'),/damaged/)
  await close()
  await input(archive.subarray(0,-1))
  assert.match(await page.textContent('#backup-message'),/size mismatch/)
  await close()
  const damaged=Buffer.from(archive)
  damaged[damaged.length-1]^=1
  await input(damaged)
  await page.click('#backup-apply')
  await page.waitForSelector('#backup-message.failed')
  assert.match(await page.textContent('#backup-message'),/media file is damaged/)
  await close()
  await input(archive)
  await page.screenshot({path:join(folder,'restore.png')})
  await close()
  assert.deepEqual(await library(page),before)
  assert.equal(await page.evaluate(async id=>{
    const {loadKit}=await import('/brand-kit.mjs')
    return loadKit({id}).then(()=>true,()=>false)
  },brand.id),false)
  // A failed browser write rolls back the new take directories.
  const raw=await page.evaluate(()=>localStorage.getItem('itsademo.studio.v1'))
  await page.evaluate(s=>localStorage.setItem('itsademo.studio.v1',s+' '),raw)
  await input(archive)
  const rollback=page.waitForResponse(r=>r.url().endsWith('/restore-discard'))
  const attempt=page.waitForResponse(r=>r.url().endsWith('/restore'))
  await page.click('#backup-apply')
  const {ids}=await (await attempt).json()
  assert.equal((await rollback).status(),200)
  for (const id of ids) await assert.rejects(access(dir(id)),{code:'ENOENT'})
  assert.match(await page.textContent('#backup-message'),/Could not save/)
  await close()
  await page.evaluate(s=>localStorage.setItem('itsademo.studio.v1',s),raw)
  await input(archive)
  await page.click('#backup-apply')
  await page.waitForSelector('#backup',{state:'hidden'})
  const restored=await library(page)
  assert.equal(restored.active,1)
  assert.deepEqual(restored.projects[0],before.projects[0])
  assert.deepEqual(restored.projects[1],draft)
  const meta=restored.entries[1],v=meta.versions[0]
  assert.equal(v.label,'First pass')
  assert.ok(!meta.links && !meta.approval)
  assert.equal(meta.assemblyReview.take,v.runs[1].take)
  assert.equal(v.runs[1].clips[1].take,v.runs[0].take)
  assert.equal(meta.savedCuts[0].clips[1].take,v.runs[0].take)
  assert.equal(meta.assembly[0].take,v.runs[0].take)
  assert.deepEqual(meta.savedCuts[0].subtitles,subtitles)
  assert.equal(meta.mix.voice.id,meta.savedCuts[0].mix.voice.id)
  for (const [old,id,filename] of [[run.take,v.runs[0].take,'movie.mp4'],[exported.take,v.runs[1].take,'movie.mp4'],[sound,meta.mix.voice.id,'track.pcm']]) {
    assert.notEqual(old,id)
    assert.deepEqual(await readFile(join(dir(old),filename)),await readFile(join(dir(id),filename)))
  }
  await page.setViewportSize({width:1360,height:900})
  await page.reload()
  await render(page)
  const result=(await library(page)).entries[1].versions[0].runs.at(-1)
  assert.notEqual(result.take,v.runs[1].take)
  const report=JSON.parse(await readFile(join(dir(result.take),'report.json'),'utf8'))
  assert.equal(report.frames,120)
  assert.equal(report.mix.voice.sha256,sha256)
  assert.deepEqual(report.captions,subtitles)
  await page.click('#library')
  assert.match(await page.locator('#list>div').last().textContent(),/Restored copy/)
  await page.click('#new')
  await page.click('#library')
  await page.locator('.back-up').last().click()
  const emptyDownload=page.waitForEvent('download')
  await page.click('#backup-apply')
  const emptyArchive=await readFile(await (await emptyDownload).path())
  await close()
  await input(emptyArchive)
  await page.click('#backup-apply')
  await page.waitForSelector('#backup',{state:'hidden'})
  const last=await library(page)
  assert.equal(last.projects.length,4)
  assert.deepEqual(last.projects.at(-1),blank())
  assert.deepEqual(last.entries.at(-1).versions,[])
  for (const action of ['backup','restore','restore-discard','restore-commit']) {
    const res=await fetch(other+'/studio-api/'+key()+'/'+action,{method:'POST',headers:{origin,
      'X-Itsademo':'studio','Content-Type':action==='restore'?'application/octet-stream':'application/json'},body:'{}'})
    assert.equal(res.status,403)
  }
  assert.deepEqual(errors,[])
  console.log('Damaged index, truncation, media corruption, cancel, write rollback, fresh browser restore, independent files, reload and re-render passed')
} finally {
  await browser?.close()
  server.close()
  destination.close()
}
