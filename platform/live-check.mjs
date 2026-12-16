// Opt-in integration test. The only external service is HTTPBin's demo API.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdir,mkdtemp,readFile,writeFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import { start } from './dev.mjs'
import { fixture } from './fixtures.mjs'
import { readEditable } from '../web/public/model.mjs'
import { sha } from './jobs.mjs'

await mkdir('./platform/.local',{recursive:true})
const folder=await mkdtemp('./platform/.local/live-workspace-')
console.log(folder)
const isolated=await fixture(),messages=[],errors=[]
const interactive=process.argv.includes('--private')
let server,browser
try {
  server=await start({database:isolated.config,port:0,folder,renderWorkers:0,dockerRecord:true,
    publicSites:true,liveMicrosoft:interactive,authOptions:{send:async msg=>messages.push(msg)}})
  const {origin}=server
  browser=await chromium.launch({channel:'chrome',headless:true,chromiumSandbox:true})
  const context=await browser.newContext({viewport:{width:390,height:844}})
  const post=(path,data={},scope={})=>context.request.post(origin+path,{data,headers:{origin,'X-Itsademo':'preview',...scope}})
  const login={email:'live@example.com',password:randomUUID()}
  assert.ok((await post('/api/auth/sign-up/email',{...login,name:'Live tester'})).ok())
  assert.ok((await post('/api/auth/verify-email',{token:messages.at(-1).text.match(/#verify=(\S+)/)[1]})).ok())
  assert.ok((await post('/api/auth/sign-in/email',login)).ok())
  const ws=await (await post('/v1/workspace')).json()
  const headers={'X-Workspace':ws.active.id,'X-Project':ws.selected.id}
  const draft=readEditable(JSON.parse(await readFile(new URL('./examples/live-uuid.json',import.meta.url),'utf8')))
  const created=await (await post('/v1/projects/create',{draft},headers)).json()
  headers['X-Project']=created.project
  const home=async()=> (await post('/v1/workspace',{},headers)).json()
  const {revision,live,siteCopy,microsoft}=await home()
  assert.equal(!!microsoft,interactive)
  if (interactive) {
    assert.notEqual(microsoft.id,live.id)
    const signedOut={target:'managed',revision,request:randomUUID(),live:microsoft.id}
    assert.equal((await post('/v1/jobs',signedOut,headers)).status(),400)
  }
  assert.equal(siteCopy,null)
  assert.deepEqual(live.origins,['https://httpbin.org'])
  for (const extra of [{live:null},{live:'f'.repeat(64)},{snapshot:live.id},{storage:'local'},{profile:true}]) {
    assert.equal((await post('/v1/jobs',{target:'managed',revision,request:randomUUID(),live:live.id,...extra},headers)).status(),400)
  }
  const open=async()=>{
    const page=await context.newPage()
    page.on('pageerror',e=>errors.push(e.message))
    await page.goto(origin)
    await page.selectOption('#projects',created.project)
    return page
  }
  const phone=await open()
  await phone.waitForSelector('#record:enabled')
  assert.match(await phone.textContent('#record'),/Record live site/)
  assert.equal(await phone.isVisible('#storage'),false)
  assert.ok(await phone.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  await phone.screenshot({path:folder+'/phone.png',fullPage:true})
  if (interactive) await phone.check('#private-start')
  await phone.click('#record')
  if (interactive) {
    await phone.waitForSelector('#private-screen:visible')
    assert.ok(await phone.evaluate(()=>document.querySelector('#private-panel').scrollWidth<=document.querySelector('#private-panel').clientWidth))
    assert.equal((await home()).jobs[0].state,'preparing')
    await phone.screenshot({path:folder+'/private.png'})
    await phone.click('#private-check')
    await phone.waitForSelector('#private-resume:visible')
    await phone.click('#private-back')
    await phone.click('#private-check:visible:enabled')
    await phone.click('#private-resume:visible:enabled')
    await phone.waitForSelector('#private-panel',{state:'hidden'})
    assert.equal(await phone.evaluate(()=>document.querySelector('#private-screen').width),0)
  }
  await phone.waitForSelector('article[data-state=recording]')
  await phone.close()
  const review=await open()
  await review.waitForSelector('article[data-state=completed],article[data-state=failed]',{timeout:80000})
  const job=(await home()).jobs[0]
  assert.equal(job.state,'completed')
  assert.equal(job.live,live.id)
  assert.equal(job.interactive,interactive)
  assert.equal(job.runner,'managed-docker-1')
  const report=await (await post('/v1/jobs/'+job.id+'/report',{},headers)).json()
  assert.equal(report.live.policy,live.id)
  assert.equal(!!report.live.privateStart,interactive)
  assert.ok(report.live.documents>=1 && report.live.apiResponses>=(interactive?1:2))
  assert.equal(report.scenario.sha256,revision)
  assert.ok(report.steps.every(s=>s.status==='done'))
  assert.equal(report.settings.profile,false)
  await review.locator('article').first().getByText('Review').click()
  await review.waitForFunction(()=>document.querySelector('video').readyState>=2)
  const pending=review.waitForEvent('download')
  await review.click('#download')
  const download=await pending
  await download.saveAs(folder+'/movie.mp4')
  assert.equal(sha(await readFile(folder+'/movie.mp4')),report.output.sha256)
  await writeFile(folder+'/report.json',JSON.stringify(report,null,2))
  await review.click('#review .close')
  if (interactive) {
    await review.check('#private-start')
    await review.selectOption('#private-provider','microsoft')
    await review.click('#record')
    await review.waitForSelector('#private-screen:visible')
    assert.equal((await home()).jobs[0].live,microsoft.id)
    assert.equal(await review.isVisible('#private-text'),false)
    await review.click('#private-check')
    await review.getByText(/before checking the start page/).waitFor()
    assert.equal(await review.isVisible('#private-resume'),false)
    await review.click('#private-cancel')
    await review.waitForSelector('article[data-state=cancelled]')
    const stopped=(await home()).jobs[0]
    assert.ok(stopped.interactive && !stopped.checksum && stopped.state==='cancelled')
    assert.equal((await post('/v1/jobs/'+stopped.id+'/report',{},headers)).status(),404)
    await review.uncheck('#private-start')
  }
  await review.click('#record')
  await review.waitForSelector('article[data-state=recording]')
  await review.locator('article').first().getByText('Cancel',{exact:true}).click()
  await review.locator('article').first().and(review.locator('[data-state=cancelled]')).waitFor()
  const cancelled=(await home()).jobs[0]
  assert.ok(!cancelled.checksum && cancelled.state==='cancelled')
  // Use a documentation domain allowed by HTTPBin and absent from the site's policy.
  const redirect={...draft,url:'https://httpbin.org/redirect-to?url=https%3A%2F%2Fexample.org%2F'}
  assert.ok((await post('/v1/projects/update',{draft:redirect,version:1},headers)).ok())
  const changed=await home()
  assert.notEqual(changed.revision,revision)
  const attempt=await post('/v1/jobs',{target:'managed',revision:changed.revision,request:randomUUID(),live:live.id},headers)
  assert.equal(attempt.status(),202)
  await review.waitForSelector('article[data-state=failed]')
  const refused=(await home()).jobs[0]
  assert.ok(refused.blocked && !refused.checksum)
  assert.equal((await post('/v1/jobs/'+refused.id+'/report',{},headers)).status(),404)
  assert.deepEqual(errors,[])
  console.log('Live HTTPS recording verified after tab close. Playback, MP4, cancellation and redirect denial passed.',report.live)
} finally {
  await browser?.close()
  await server?.close()
  await isolated.close()
}
