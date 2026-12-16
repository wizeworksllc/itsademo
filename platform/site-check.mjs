// End-to-end test with a synthetic approved HTTPS page. No external traffic.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdir,mkdtemp } from 'node:fs/promises'
import { chromium } from 'playwright'
import { start } from './dev.mjs'
import { fixture } from './fixtures.mjs'
import { blank,step } from '../web/public/model.mjs'
import { verifyCopy } from './site-copy.mjs'

await mkdir('./platform/.local',{recursive:true})
const folder=await mkdtemp('./platform/.local/site-')
console.log(folder)
const isolated=await fixture(),messages=[],errors=[]
const config={database:isolated.config,folder,port:0,renderWorkers:0,authOptions:{send:async msg=>messages.push(msg)}}
let server,browser
try {
  server=await start({...config,workers:false})
  browser=await chromium.launch({channel:'chrome',headless:true,chromiumSandbox:true})
  const context=await browser.newContext({viewport:{width:390,height:844}})
  const {origin}=server
  const post=(path,data={},scope={})=>context.request.post(origin+path,{data,headers:{origin,'X-Itsademo':'preview',...scope}})
  const login={email:'site@example.com',password:randomUUID()}
  assert.ok((await post('/api/auth/sign-up/email',{...login,name:'Site tester'})).ok())
  assert.ok((await post('/api/auth/verify-email',{token:messages.at(-1).text.match(/#verify=(\S+)/)[1]})).ok())
  assert.ok((await post('/api/auth/sign-in/email',login)).ok())
  const ws=await (await post('/v1/workspace')).json()
  const workspace=ws.active.id,headers={'X-Workspace':workspace,'X-Project':ws.selected.id}
  const draft=blank()
  draft.name='Gallery tour'
  draft.url='https://gallery.example/'
  draft.scenes[0].steps=[step('click','Explore'),step('assert','Artworks','heading'),step('highlight','Artworks','heading')]
  const {project}=await (await post('/v1/projects/create',{draft},headers)).json()
  headers['X-Project']=project
  const home=async()=> (await post('/v1/workspace',{},headers)).json()
  const {revision}=await home()
  const file=(path,type,body)=>({url:draft.url+path,type,data:Buffer.from(body).toString('base64')})
  const copy={revision,captured:new Date().toISOString(),files:[
    file('','text/html','<h1>Gallery</h1><button>Explore</button><script src="/gallery.js"></script>'),
    file('gallery.js','text/javascript','document.querySelector("button").onclick=()=>document.querySelector("h1").textContent="Artworks"')]}
  const snapshot=verifyCopy(copy)
  const submit=(extra={})=>post('/v1/jobs',{target:'managed',request:randomUUID(),revision,snapshot,...extra},headers)
  assert.equal((await submit()).status(),400)
  await server.close()
  server=null
  server=await start({...config,port:Number(new URL(origin).port),site:{workspace,copy},dockerRecord:true})
  const approved=await home()
  assert.equal(approved.siteCopy.sha256,snapshot)
  assert.ok(!JSON.stringify(approved).includes(copy.files[0].data))
  for (const extra of [{snapshot:null},{snapshot:'f'.repeat(64)},{profile:true},{storage:'local'},{target:'device'}])
    assert.equal((await submit(extra)).status(),400)
  const open=async()=>{
    const page=await context.newPage()
    page.on('pageerror',e=>errors.push(e.message))
    await page.goto(origin)
    await page.selectOption('#projects',project)
    return page
  }
  const phone=await open()
  await phone.waitForSelector('#record:enabled')
  assert.ok((await phone.textContent('#cloud-detail')).includes('Offline copy'))
  assert.ok(!await phone.isVisible('#session-mode') && !await phone.isVisible('#storage'))
  assert.ok(await phone.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  await phone.screenshot({path:folder+'/mobile.png',fullPage:true})
  await phone.click('#record')
  await phone.waitForSelector('article')
  await phone.close()
  const review=await open()
  await review.waitForSelector('article[data-state=completed],article[data-state=failed]',{timeout:60000})
  const job=(await home()).jobs[0]
  assert.equal(job.state,'completed')
  assert.equal(job.runner,'managed-docker-1')
  assert.equal(job.snapshot,snapshot)
  const report=await (await post('/v1/jobs/'+job.id+'/report',{},headers)).json()
  assert.deepEqual(report.siteCopy,approved.siteCopy)
  assert.equal(report.scenario.sha256,revision)
  assert.equal(report.settings.profile,false)
  assert.ok(report.steps.every(s=>s.status==='done'))
  await review.locator('article').first().getByText('Review').click()
  await review.waitForFunction(()=>document.querySelector('video').readyState>=2)
  await review.click('#review .close')
  await review.close()
  await server.close()
  server=null
  // Remove the script. A request for the omitted file must stop the job
  // without loading from the real network or publishing a partial movie.
  const missing={...copy,files:copy.files.slice(0,1)}
  server=await start({...config,port:Number(new URL(origin).port),site:{workspace,copy:missing},dockerRecord:true})
  assert.equal((await submit()).status(),400)
  const blocked=await open()
  await blocked.waitForSelector('#record:enabled')
  await blocked.click('#record')
  await blocked.waitForSelector('article[data-state=failed]',{timeout:30000})
  assert.match(await blocked.locator('article').first().textContent(),/outside the approved copy/)
  const stopped=(await home()).jobs[0]
  assert.ok(stopped.blocked && !stopped.checksum)
  assert.equal((await post('/v1/jobs/'+stopped.id+'/report',{},headers)).status(),404)
  assert.ok((await post('/v1/projects/update',{draft:{...draft,name:'Updated tour'},version:1},headers)).ok())
  await blocked.waitForSelector('#pair-custom:visible')
  assert.ok(!await blocked.isVisible('#cloud'))
  assert.equal((await home()).siteCopy,null)
  assert.equal((await submit()).status(),400)
  assert.deepEqual(errors,[])
  console.log('Approved offline Studio copy recorded, closed tab recovered, playback verified, changed revision rejected.')
} finally {
  await browser?.close()
  await server?.close()
  await isolated.close()
}
