import {edit,nav,action,submit,state,assemble,play,closePlayer} from './workspace-qa.mjs'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdir,mkdtemp,readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { createCanvas } from '@napi-rs/canvas'
import { execFileSync,spawn } from 'node:child_process'
import { once } from 'node:events'
import { BlobServiceClient } from '@azure/storage-blob'
import { start } from './dev.mjs'
import { fixture } from './fixtures.mjs'
import { sha } from './jobs.mjs'

await mkdir('./platform/.local',{recursive:true})
const folder=await mkdtemp('./platform/.local/brands-')
console.log(folder)
const isolated=await fixture(),messages=[],errors=[]
const storage={ITSADEMO_MEDIA_BACKEND:'azurite',ITSADEMO_MEDIA_CONTAINER:'brands-'+randomUUID()}
const container=BlobServiceClient.fromConnectionString('UseDevelopmentStorage=true')
  .getContainerClient(storage.ITSADEMO_MEDIA_CONTAINER)
let browser,server,origin,worker
const renderToken=sha(randomUUID())
function startWorker() {
  const env=Object.fromEntries(Object.entries(process.env).filter(([name])=>
    /^(PATH|SYSTEMROOT|WINDIR|TEMP|TMP|HOME|USERPROFILE|ITSADEMO_FFMPEG|ITSADEMO_FFPROBE)$/i.test(name)))
  const flags=process.argv.includes('--docker-render')?['--docker-render']:[]
  worker=spawn(process.execPath,['platform/render-worker.mjs',...flags],{windowsHide:true,stdio:'inherit',
    env:{...env,ITSADEMO_RENDER_ORIGIN:origin,ITSADEMO_RENDER_TOKEN:renderToken}})
}
async function stopWorker() {
  if (!worker || worker.exitCode!==null || worker.signalCode!==null) return
  const stopped=once(worker,'exit')
  worker.kill()
  await stopped
}
try {
  server=await start({database:isolated.config,port:0,folder,storage,renderToken,
    dockerRecord:process.argv.includes('--docker-record'),authOptions:{send:async m=>messages.push(m)}})
  origin=server.origin
  startWorker()
  browser=await chromium.launch({channel:'chrome',headless:true,chromiumSandbox:true})
  const password=randomUUID()
  async function open(width,email='owner@example.com',register=false) {
    const page=await browser.newPage({viewport:{width,height:900}})
    page.setDefaultTimeout(12000)
    page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
    page.on('response',r=>{
      if (r.status()>=400 && r.url().includes('/v1/')) console.log(new URL(r.url()).pathname,r.status())
    })
    const login={email,password}
    const auth=async(path,data)=>assert.ok((await page.request.post(origin+'/api/auth/'+path,{headers:{origin},data})).ok())
    if (register) {
      await auth('sign-up/email',{...login,name:'Brand tester'})
      await auth('verify-email',{token:messages.at(-1).text.match(/#verify=(\S+)/)[1]})
    }
    await auth('sign-in/email',login)
    await page.goto(origin)
    await page.waitForSelector('.resume')
    return page
  }
  const post=(page,path,data={},scope)=>page.request.post(origin+'/v1/'+path,{headers:{origin,'X-Itsademo':'preview',
    ...(scope?{'X-Workspace':scope.active.id,'X-Project':scope.selected.id}:{})},data})
  const workspace=async page=>(await post(page,'workspace')).json()
  let desktop=await open(1380,undefined,true)
  const scope=await workspace(desktop)
  const api=async(path,data)=> {
    const res=await post(desktop,path,data,scope)
    assert.ok(res.ok(),path+' '+res.status())
    return res.json()
  }
  const openBrand=async page=>{
    await edit(page,scope.selected.id)
    await page.click('[data-ed="mode:Style"]')
    await page.click('[data-ed=brands]')
  }
  await openBrand(desktop)
  await desktop.waitForSelector('#kits button')
  await desktop.click('#new-brand')
  await desktop.fill('#kit-name','Field Notes')
  await desktop.fill('#kit-title','First steps')
  await desktop.fill('#hex-accent','#136b59')
  const logo=createCanvas(240,84),ctx=logo.getContext('2d')
  ctx.fillStyle='#136b59'
  ctx.fillRect(0,0,240,84)
  ctx.fillStyle='white'
  ctx.font='bold 32px sans-serif'
  ctx.fillText('Field Notes',28,54)
  const bytes=logo.toBuffer('image/png')
  await desktop.setInputFiles('#logo-file',{name:'logo.png',mimeType:'image/png',buffer:bytes})
  await desktop.waitForFunction(()=>document.querySelector('#logo-art').naturalWidth===240)
  await desktop.screenshot({path:join(folder,'brand.png')})
  await desktop.click('#apply-brand')
  await desktop.waitForSelector('#brands',{state:'hidden'})
  await desktop.waitForSelector('#brand-name:has-text("Field Notes")')
  const revision=await api('projects/open')
  assert.ok(revision.recordable && !revision.custom)
  const {id}=revision.draft.brand
  const kit=await api('brands/open',{id})
  assert.equal(sha(JSON.stringify(kit)),id)
  assert.equal(kit.logo,'data:image/png;base64,'+bytes.toString('base64'))
  assert.equal(kit.accent,'#136b59')
  const blob=container.getBlockBlobClient('workspaces/'+scope.active.id+'/brands/'+id+'.json')
  assert.equal(sha(await blob.downloadToBuffer()),id)
  assert.ok(!(await fetch(blob.url)).ok)
  assert.ok(!JSON.stringify((await isolated.db.query('SELECT * FROM brand_kits')).rows).includes('base64'))
  assert.equal((await post(desktop,'brands/save',{kit,version:0},scope)).status(),409)
  assert.equal((await post(desktop,'brands/save',{kit:{...kit,logo:'data:image/png;base64,AAAA'},version:1},scope)).status(),422)
  const visitor=await open(900,'visitor@example.com',true)
  const other=await workspace(visitor)
  assert.equal((await post(visitor,'brands/open',{id},other)).status(),404)
  assert.equal((await post(visitor,'projects/create',{draft:revision.draft},other)).status(),404)
  await visitor.close()
  console.log('Verified private blob, independent workspace, invalid artwork and competing saves.')
  const phone=await open(390)
  await openBrand(phone)
  await phone.waitForSelector('#kits button')
  assert.equal(await phone.inputValue('#kit-name'),'Field Notes')
  assert.ok(await phone.evaluate(()=>document.querySelector('#brands').scrollWidth<=innerWidth))
  await phone.screenshot({path:join(folder,'phone-brand.png')})
  await phone.fill('#kit-name','Second edition')
  await phone.click('#save-brand')
  await phone.waitForFunction(()=>document.querySelector('#brand-status').textContent==='Saved to library')
  assert.equal((await api('brands/library')).brands[0].name,'Second edition')
  assert.equal((await api('projects/open')).draft.brand.id,id)
  phone.once('dialog',dialog=>dialog.accept())
  await phone.click('#delete-brand')
  await phone.waitForFunction(()=>document.querySelector('#kit-name').value==='ItsaDemo!')
  assert.deepEqual((await api('brands/library')).brands,[])
  await phone.click('#brands .close')
  const download=async selector=>{
    const file=phone.waitForEvent('download')
    await phone.click(selector)
    return readFile(await (await file).path())
  }
  await phone.click('[data-ed="mode:Script"]')
  const backup=await download('[data-ed="file:project"]')
  assert.deepEqual(JSON.parse(backup).brand,kit)
  assert.ok((await download('[data-ed="file:cli"]')).includes(Buffer.from('brand-'+id+'/brand.json')))
  assert.deepEqual(await phone.evaluate(async()=> (await indexedDB.databases()).map(d=>d.name)),[])
  await phone.close()
  console.log('Verified a fresh phone session, project snapshot, portable project and CLI bundle.')
  await desktop.click('[data-ed="mode:Editor"]')
  await desktop.waitForSelector('[data-ed=video]')
  const current=await workspace(desktop)
  assert.notEqual(current.revision,scope.revision)
  await desktop.click('[data-ed=video]')
  await submit(desktop)
  await desktop.waitForSelector('#take-status:has-text("Cloud browser")')
  await state(()=>workspace(desktop),'completed')
  const job=(await workspace(desktop)).jobs[0]
  assert.equal(job.state,'completed')
  const capture=await api('jobs/'+job.id+'/report')
  assert.equal(capture.scenario.sha256,current.revision)
  assert.equal(capture.settings.brand,kit.name)
  assert.equal(capture.settings.embedded,true)
  await assemble(desktop,scope.selected.id)
  await desktop.click('#cut-add')
  await desktop.waitForSelector('#cut-render:enabled')
  await desktop.fill('#cut-last','35')
  await desktop.click('[data-card=opening]')
  assert.equal(await desktop.inputValue('#cut-headline'),'First steps')
  await desktop.waitForFunction(()=>document.querySelector('#cut-save').textContent==='Saved in workspace')
  await stopWorker()
  const accepted=desktop.waitForResponse(r=>r.url()===origin+'/v1/assembly/create')
  await desktop.click('#cut-render')
  assert.equal((await accepted).status(),202)
  await desktop.context().close()
  startWorker()
  desktop=await open(1380)
  await state(()=>workspace(desktop),'completed',45000)
  const assembled=(await workspace(desktop)).jobs[0]
  assert.ok(assembled.assembled)
  assert.equal(assembled.runner,'render-external')
  assert.equal(assembled.state,'completed')
  const report=await api('jobs/'+assembled.id+'/report')
  assert.equal(report.clips[0].brand,id)
  assert.equal(report.frames,108)
  await play(desktop,assembled.id)
  // Sample the encoded MP4 directly. A newly opened browser may still be
  // waiting for the compositor to present the first decoded video frame.
  const movie=await (await post(desktop,'jobs/'+assembled.id+'/movie',{},scope)).body()
  assert.equal(sha(movie),report.output.sha256)
  const rgb=execFileSync(process.env.ITSADEMO_FFMPEG || 'ffmpeg',['-v','error','-i','pipe:0',
    '-frames:v','1','-vf','format=rgb24,crop=1:1:124:90','-f','rawvideo','pipe:1'],{input:movie,windowsHide:true})
  assert.equal(rgb.length,3)
  assert.ok(rgb.every((channel,i)=>Math.abs(channel-[19,107,89][i])<10),'Unexpected rendered logo color '+rgb)
  await closePlayer(desktop)
  console.log('Verified branded Forma capture and assembly export from the original snapshot.')
  await nav(desktop,'Scenarios')
  await action(desktop,'import')
  await desktop.setInputFiles('#prompt [name=file]',{name:'project.json',mimeType:'application/json',buffer:backup})
  await submit(desktop)
  await desktop.click('[data-ed="mode:Style"]')
  await desktop.waitForSelector('.stylePanel:visible')
  assert.equal(await desktop.textContent('#brand-name'),'Field Notes')
  await desktop.click('[data-ed=detach]')
  await desktop.waitForSelector('#brand-name:has-text("Default")')
  await desktop.waitForSelector('#saved:not(.pending)')
  await desktop.reload()
  await desktop.click('[data-ed="mode:Style"]')
  await desktop.waitForSelector('.stylePanel:visible')
  assert.match(await desktop.textContent('#brand-name'),/default/i)
  await desktop.click('[data-ed="mode:Editor"]')
  await desktop.click('[data-ed=setup]')
  await desktop.waitForSelector('#prompt [name=method]')
  assert.equal(await desktop.inputValue('#prompt [name=method]'),'cloud')
  assert.equal((await api('projects/open')).draft.brand.id,id)
  assert.deepEqual(errors,[])
  console.log('Verified branded project import and independent detachment.')
} finally {
  await browser?.close()
  await stopWorker()
  await server?.close()
  await isolated.close()
  await container.deleteIfExists()
}
