// Opt-in integration tests against HTTPBin or the public Sauce Labs training store.
import assert from 'node:assert/strict'
import { randomBytes,randomUUID } from 'node:crypto'
import { execFile,execFileSync,fork } from 'node:child_process'
import { promisify } from 'node:util'
import { once } from 'node:events'
import { access,mkdir,mkdtemp,readFile,writeFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import { start } from './dev.mjs'
import { cacheConfig,openCache } from './session-cache.mjs'
import { fixture } from './fixtures.mjs'
import { readEditable } from '../web/public/model.mjs'
import { sha } from './jobs.mjs'
import { setTimeout as wait } from 'node:timers/promises'

await mkdir('./platform/.local',{recursive:true})
const folder=await mkdtemp('./platform/.local/live-workspace-')
console.log(folder)
const isolated=await fixture(),messages=[],errors=[]
const store=process.argv.includes('--store')
const shared=process.argv.includes('--shared')
const connections=shared || process.argv.includes('--connections')
const recovery=process.argv.includes('--recovery')
const capacity=process.argv.includes('--capacity')
const external=process.argv.includes('--external')
const runnerToken=external?randomBytes(32).toString('hex'):undefined
const storage=process.argv.includes('--azurite')?
  {ITSADEMO_MEDIA_BACKEND:'azurite',ITSADEMO_MEDIA_CONTAINER:'qa-'+randomUUID()}:{}
let container
if (storage.ITSADEMO_MEDIA_BACKEND==='azurite') {
  const {BlobServiceClient}=await import('@azure/storage-blob')
  container=BlobServiceClient.fromConnectionString('UseDevelopmentStorage=true')
    .getContainerClient(storage.ITSADEMO_MEDIA_CONTAINER)
}
let stopScaler

// Exercise a real separate process with no database, storage or user credentials.
async function scale(origin) {
  const env=Object.fromEntries(Object.entries(process.env).filter(([name])=>
    /^(PATH|SYSTEMROOT|WINDIR|TEMP|TMP|HOME|USERPROFILE)$/i.test(name)))
  env.ITSADEMO_API_ORIGIN=origin
  env.ITSADEMO_RUNNER_TOKEN=runnerToken
  const execute=()=>promisify(execFile)(process.execPath,['platform/record-worker.mjs'],{env,windowsHide:true,timeout:150000})
  const url=origin+'/v1/runner/backlog'
  const backlog=async()=>{
    const response=await fetch(url,{headers:{Authorization:'Bearer '+runnerToken}})
    assert.equal(response.status,200)
    assert.equal(response.headers.get('cache-control'),'no-store')
    const metric=await response.json()
    assert.deepEqual(Object.keys(metric),['backlog'])
    assert.ok(Number.isInteger(metric.backlog))
    return metric.backlog
  }
  assert.equal((await fetch(url)).status,403)
  assert.equal(await backlog(),0)
  assert.equal((await execute()).stdout,'')
  if (process.argv.includes('--watch')) {
    const child=fork(new URL('./record-worker.mjs',import.meta.url),['--watch'],{env,windowsHide:true,execArgv:[]})
    const exit=once(child,'exit')
    return async passed=>{
      if (child.connected) child.disconnect()
      const [code]=await exit
      if (passed) {
        assert.equal(code,0)
        assert.equal(await backlog(),0)
      }
    }
  }
  let stopped=false,started=0
  const running=new Set()
  async function poll() {
    while (!stopped) {
      if (running.size<2 && await backlog()>0 && !stopped) {
        started++
        const child=execute().catch(e=>errors.push(e.message)).finally(()=>running.delete(child))
        running.add(child)
        await wait(750)
      }
      await wait(200)
    }
  }
  const done=poll().catch(e=>errors.push(e.message))
  return async passed=>{
    stopped=true
    await done
    await Promise.all(running)
    if (!passed) return
    assert.deepEqual(errors,[])
    assert.ok(started>0)
    assert.equal(await backlog(),0)
    console.log('External recorder executions:',started)
  }
}
const interactive=store || connections || recovery || process.argv.includes('--private')
let server,peer,browser,probe

// Capture only the disposable children created by this test server.
const workers=[]
function launchRecorder(...args) {
  const child=fork(...args),send=child.send.bind(child)
  child.send=(config,callback)=>{
    const {owner,scratch,token}=config
    workers.push({child,owner,scratch,token})
    return send(config,callback)
  }
  return child
}

async function interruptTakes(phone,home,post,headers,origin) {
  for (const preview of [true,false]) {
    await phone.setChecked('#private-start',preview)
    await phone.click('#record')
    await phone.waitForSelector(preview?'#private-screen:visible':'article:first-child[data-state=recording]')
    const before=(await home()).jobs[0],worker=workers.at(-1)
    assert.equal(before.state,preview?'preparing':'recording')
    const previewTTL=()=>probe.run(client=>client.pTTL(probe.name('preview',before.id)))
    if (preview && probe) assert.ok(await previewTTL()>0)
    const containers=()=>execFileSync('docker',['ps','--all','--quiet','--filter',
      'label=app.itsademo.worker='+worker.owner],{windowsHide:true,encoding:'utf8'}).trim()
    assert.ok(containers())
    assert.ok(worker.child.kill('SIGKILL'))
    await phone.waitForSelector('article:first-child[data-state=interrupted]',{timeout:11000})
    await phone.waitForSelector('#private-panel',{state:'hidden'})
    assert.equal(await phone.evaluate(()=>document.querySelector('#private-screen').width),0)
    await phone.waitForSelector('#record:enabled',{timeout:20000})
    const current=await home()
    assert.equal(current.jobs.length,preview?1:2)
    assert.equal(current.jobs[0].id,before.id)
    assert.equal(current.jobs[0].state,'interrupted')
    assert.ok(!current.jobs[0].checksum)
    assert.ok(workers.at(-1).token!==worker.token)
    assert.equal(containers(),'')
    if (preview && probe) {
      assert.equal(await previewTTL(),-2)
      console.log('Verified removal of the encrypted Redis preview after worker exit.')
    }
    await assert.rejects(access(worker.scratch),{code:'ENOENT'})
    const rejected=await fetch(origin+'/v1/runner/claim',{method:'POST',headers:{
      Authorization:'Bearer '+worker.token,'Content-Type':'application/json'},body:'{}'})
    assert.equal(rejected.status,403)
    for (const file of ['movie','report'])
      assert.equal((await post('/v1/jobs/'+before.id+'/'+file,{},headers)).status(),404)
    if (!preview) {
      assert.ok(Number.isInteger(current.jobs[0].scene))
      await phone.reload()
      await phone.waitForSelector('article:first-child .interruption b')
      const note=phone.locator('article:first-child .interruption')
      assert.match(await note.innerText(),/Check the app for changes/)
      assert.ok(await phone.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
      await note.scrollIntoViewIfNeeded()
      await phone.screenshot({path:folder+'/interrupted.png'})
      await note.locator('a').click()
      await phone.waitForSelector('#record:visible')
      assert.equal(new URL(phone.url()).pathname,'/studio')
      assert.equal((await home()).jobs.length,2)
      await phone.goto(origin)
      await phone.waitForSelector('#record:enabled')
    }
    console.log(preview?'Private preview':'Active take','interrupted, cleaned up and replaced without replay.')
  }
}

async function storeLogin(phone) {
  // Use the public sample values displayed by the demo itself. Never accept
  // a user account or reuse a browser profile for this test.
  const page=await browser.newPage()
  const root='https://www.saucedemo.com/'
  await page.goto(root)
  await page.waitForSelector('#login_credentials')
  assert.equal(page.url(),root)
  const samples=await Promise.all(['#login_credentials','.login_password'].map(async selector=>
    (await page.innerText(selector)).split('\n')[1]?.trim()))
  await page.close()
  assert.ok(samples.every(value=>value?.length>4))
  const screen=phone.locator('#private-screen')
  const tap=async y=>{
    const {width,height}=await screen.boundingBox()
    await screen.tap({position:{x:width/2,y:height*y/810}})
  }
  if (await phone.isVisible('#private-home')) {
    await phone.click('#private-home')
    await phone.waitForSelector('#private-home',{state:'hidden'})
  }
  await phone.waitForSelector('#private-check:enabled')
  // Compare the unfilled training form with every decoded frame. Never
  // save the private preview or sample a screen after entering login data.
  const form=await screen.evaluate(canvas=>{
    const sample=document.createElement('canvas')
    sample.width=64
    sample.height=36
    const ctx=sample.getContext('2d')
    ctx.imageSmoothingQuality='high'
    ctx.drawImage(canvas,0,0,64,36)
    return Array.from(ctx.getImageData(0,0,64,36).data).filter((_,i)=>i%4!==3)
  })
  for (const [index,value] of samples.entries()) {
    if (!index) {
      await tap(174)
      await phone.waitForSelector('#private-text:focus')
      await phone.tap('#private-zoom')
      await phone.tap('[data-key=Tab]')
      await phone.getByText('Password field selected',{exact:true}).waitFor()
      await phone.tap('[data-key="Shift+Tab"]')
      await phone.getByText('Username field selected',{exact:true}).waitFor()
      await phone.tap('#private-zoom')
    } else await phone.tap('[data-key=Tab]')
    await phone.getByText((index?'Password':'Username')+' field selected',{exact:true}).waitFor()
    const ring=await phone.locator('#private-ring').boundingBox(),area=await screen.boundingBox()
    assert.ok(ring && ring.x<area.x+area.width/2 && ring.x+ring.width>area.x+area.width/2)
    const y=area.y+area.height*(index?225:174)/810
    assert.ok(ring.y<=y && ring.y+ring.height>=y)
    assert.equal(await phone.evaluate(()=>document.querySelector('#private-panel').scrollWidth<=document.querySelector('#private-panel').clientWidth),true)
    await phone.fill('#private-text',value)
    await phone.tap('#private-send')
    await phone.waitForSelector('#private-send:enabled')
    assert.equal(await phone.inputValue('#private-text'),'')
  }
  await phone.tap('[data-key=Enter]')
  await phone.waitForSelector('#private-home:visible')
  console.log('Signed in through the touch panel. Checking the protected start.')
  return (movie,metadata)=>{
    for (const sample of samples)
      assert.ok(!movie.includes(sample) && !metadata.includes(sample),'Sample sign-in data found in output.')
    const pixels=execFileSync(process.env.ITSADEMO_FFMPEG || 'ffmpeg',
      ['-v','error','-i',folder+'/movie.mp4','-vf','scale=64:36','-pix_fmt','rgb24','-f','rawvideo','pipe:1'],
      {windowsHide:true,maxBuffer:32*1024*1024})
    assert.ok(pixels.length && pixels.length%form.length===0)
    for (let offset=0;offset<pixels.length;offset+=form.length) {
      let distance=0
      for (let i=0;i<form.length;i++) distance+=Math.abs(form[i]-pixels[offset+i])
      assert.ok(distance/form.length>8,'Possible login screen in frame '+offset/form.length)
    }
    console.log('Compared',pixels.length/form.length,'decoded frames against the public sign-in form.')
  }
}

async function tester(origin,email) {
  const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:store})
  const post=(path,data={},scope={})=>context.request.post(origin+path,{data,headers:{origin,'X-Itsademo':'preview',...scope}})
  const login={email,password:randomUUID()}
  assert.ok((await post('/api/auth/sign-up/email',{...login,name:'Live tester'})).ok())
  assert.ok((await post('/api/auth/verify-email',{token:messages.at(-1).text.match(/#verify=(\S+)/)[1]})).ok())
  assert.ok((await post('/api/auth/sign-in/email',login)).ok())
  const ws=await (await post('/v1/workspace')).json()
  return {context,post,login,headers:{'X-Workspace':ws.active.id,'X-Project':ws.selected.id}}
}

async function checkCapacity(origin,phone,home,post,headers,draft,open) {
  const second=await tester(origin,'second@example.com')
  const create=async(call,scope)=>(await (await call('/v1/projects/create',{draft},scope)).json()).project
  const fresh=await open(await create(post,headers))
  const project=await create(post,headers)
  const queued=await open(project)
  second.headers['X-Project']=await create(second.post,second.headers)
  const parallel=await open(second.headers['X-Project'],second.context)
  const other=async()=> (await second.post('/v1/workspace',{},second.headers)).json()
  const preview=async page=>{
    await page.check('#private-start')
    await page.click('#record')
    await page.waitForSelector('#private-panel[open]')
  }
  const stop=async page=>{
    await page.click('#private-cancel')
    await page.waitForSelector('article:first-child[data-state=cancelled]')
  }
  await preview(phone)
  await phone.waitForSelector('#private-screen:visible')
  await preview(queued)
  await queued.locator('#private-hint').filter({hasText:'Waiting for a cloud browser'}).waitFor()
  assert.equal(await queued.isVisible('#private-screen'),false)
  assert.equal(await queued.textContent('#private-time'),'')
  assert.ok(await queued.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  await queued.screenshot({path:folder+'/waiting.png'})
  await preview(parallel)
  await parallel.waitForSelector('#private-screen:visible')
  const a=await home(),b=await other()
  assert.equal(a.runners.length,1)
  assert.deepEqual(a.recordingQueue,{running:1,waiting:1,limit:5,nextProject:project})
  assert.deepEqual(b.recordingQueue,{running:1,waiting:0,limit:5,nextProject:null})
  const prefix=external?'managed-external-':'managed-docker-'
  assert.deepEqual([a.jobs[0].runner,b.jobs[0].runner].sort(),[prefix+'1',prefix+'2'])
  assert.equal((await second.post('/v1/jobs/'+a.jobs[0].id+'/control',{after:0},second.headers)).status(),404)
  // Fill the remaining places behind the private preview, then check the
  // same account from an empty workspace with a separate queue.
  const submit=()=>post('/v1/jobs',{target:'managed',revision:a.revision,live:a.live.id,request:randomUUID()},headers)
  const extra=[]
  for (let i=0;i<3;i++) {
    const response=await submit()
    assert.equal(response.status(),202)
    extra.push((await response.json()).id)
  }
  assert.equal((await submit()).status(),429)
  await fresh.locator('#cloud-queue').filter({hasText:'queue is full'}).waitFor()
  assert.equal(await fresh.isDisabled('#record'),true)
  assert.equal((await home()).cloudUsage.reserved,4)
  assert.equal((await other()).cloudUsage.available,4)
  assert.match(await fresh.textContent('#starts-left'),/0 of 5 available/)
  assert.ok(await fresh.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  await fresh.screenshot({path:folder+'/full.png',fullPage:true})
  await fresh.click('#new-space')
  await fresh.fill('#title','Other workspace')
  await fresh.click('#save')
  await fresh.waitForFunction(()=>document.querySelector('#spaces').selectedOptions[0]?.textContent==='Other workspace')
  await fresh.waitForSelector('#cloud-queue',{state:'hidden'})
  assert.equal(await fresh.isDisabled('#record'),true)
  assert.match(await fresh.innerText('#starts-help'),/4 starts are reserved/)
  await fresh.screenshot({path:folder+'/usage.png',fullPage:true})
  await fresh.click('#view-queue')
  await fresh.waitForSelector('article[data-state=queued]')
  assert.equal(await fresh.inputValue('#projects'),project)
  assert.equal(await fresh.inputValue('#spaces'),headers['X-Workspace'])
  await fresh.selectOption('#spaces',{label:'Other workspace'})
  for (const id of extra) assert.equal((await (await post('/v1/jobs/'+id+'/cancel',{},headers)).json()).state,'cancelled')
  // The button enables after the first cancellation. Wait for the dashboard
  // poll that includes all three cancellations before checking its total.
  assert.equal((await home()).cloudUsage.available,3)
  await fresh.locator('#starts-left').filter({hasText:'3 of 5 available'}).waitFor()
  if (external) {
    // A new workspace opens on Forma. Only live sites use the external pool.
    assert.equal(await fresh.isDisabled('#record'),true)
    const liveProject=await create(post,{'X-Workspace':await fresh.inputValue('#spaces'),'X-Project':await fresh.inputValue('#projects')})
    await fresh.selectOption('#projects',liveProject)
  }
  await fresh.waitForSelector('#record:enabled')
  assert.equal(await fresh.isHidden('#view-queue'),true)
  assert.equal(await queued.innerText('article[data-state=queued] span'),'Waiting for a cloud browser')
  await fresh.close()
  await stop(phone)
  await queued.waitForSelector('#private-screen:visible')
  assert.equal((await other()).jobs[0].state,'preparing')
  await Promise.all([stop(queued),stop(parallel)])
  assert.equal((await home()).cloudUsage.started,2)
  assert.equal((await home()).cloudUsage.reserved,0)
  assert.deepEqual((await home()).recordingQueue,{waiting:0,running:0,limit:5,nextProject:null})
  assert.deepEqual((await other()).recordingQueue,{waiting:0,running:0,limit:5,nextProject:null})
  assert.deepEqual(errors,[])
  console.log('Two isolated workspaces used distinct cloud browsers. The waiting preview opened after cancellation.')
}

async function run() {
  assert.ok(!(recovery && external),'Recovery tests require the local supervisor.')
  const options={database:isolated.config,port:0,folder,storage,renderWorkers:0,dockerRecord:!external,workers:!external,runnerToken,
    recordWorkers:capacity && !external?2:1,cloudStarts:capacity?5:undefined,
    launchRecorder:recovery?launchRecorder:undefined,
    sessionCache:shared || (recovery && process.argv.includes('--local-cache'))?await cacheConfig({},true):undefined,
    publicSites:true,projectResources:connections || external,liveMicrosoft:interactive,authOptions:{send:async msg=>messages.push(msg)}}
  server=await start(options)
  const {origin}=server
  browser=await chromium.launch({channel:'chrome',headless:true,chromiumSandbox:true})
  const {context,post,headers,login}=await tester(origin,'live@example.com')
  const example=store?'./examples/live-store.json':'./examples/live-uuid.json'
  const draft=readEditable(JSON.parse(await readFile(new URL(example,import.meta.url),'utf8')))
  if (store) assert.equal(draft.url,'https://www.saucedemo.com/inventory.html')
  const created=await (await post('/v1/projects/create',{draft},headers)).json()
  headers['X-Project']=created.project
  const home=async()=> (await post('/v1/workspace',{},headers)).json()
  let {revision,live,siteCopy,microsoft,manageResources}=await home()
  if (external) {
    assert.equal((await home()).runners[0].online,false)
    const attempt=await post('/v1/jobs',{target:'managed',revision,request:randomUUID(),live:live.id},headers)
    assert.equal(attempt.status(),503)
    assert.equal((await home()).jobs.length,0)
    stopScaler=await scale(origin)
    assert.equal((await home()).runners[0].online,true)
  }
  assert.equal(manageResources,connections || external)
  assert.equal(!!microsoft,interactive)
  if (interactive) {
    assert.notEqual(microsoft.id,live.id)
    const signedOut={target:'managed',revision,request:randomUUID(),live:microsoft.id}
    assert.equal((await post('/v1/jobs',signedOut,headers)).status(),400)
  }
  assert.equal(siteCopy,null)
  assert.deepEqual(live.origins,[new URL(draft.url).origin])
  for (const extra of [{live:null},{live:'f'.repeat(64)},{snapshot:live.id},{storage:'local'},{profile:true}]) {
    assert.equal((await post('/v1/jobs',{target:'managed',revision,request:randomUUID(),live:live.id,...extra},headers)).status(),400)
  }
  const open=async(project=created.project,session=context)=>{
    const page=await session.newPage()
    page.on('pageerror',e=>errors.push(e.message))
    await page.goto(origin)
    await page.selectOption('#projects',project)
    return page
  }
  const phone=await open()
  if (external) await phone.locator('#managed').filter({hasText:'On demand'}).waitFor()
  let peerPost,sharedFrames=0
  let clean
  await phone.waitForSelector('#record:enabled')
  assert.match(await phone.textContent('#record'),/Record live site/)
  assert.equal(await phone.isVisible('#storage'),false)
  assert.ok(await phone.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  await phone.screenshot({path:folder+'/phone.png',fullPage:true})
  if (capacity) return checkCapacity(origin,phone,home,post,headers,draft,open)
  if (recovery) {
    if (options.sessionCache) probe=await openCache(options.sessionCache)
    await interruptTakes(phone,home,post,headers,origin)
  }
  if (connections) {
    const guide=await context.newPage()
    await guide.goto(origin+await phone.getAttribute('#connection-links a','href'))
    await guide.check('#price')
    assert.equal(await guide.innerText('#amount'),'$89')
    await guide.uncheck('#photo')
    assert.ok(await guide.isVisible('#missing') && !await guide.isVisible('#headphones'))
    await guide.check('#photo')
    await guide.uncheck('#price')
    for (const width of [390,1280]) {
      await guide.setViewportSize({width,height:844})
      await guide.evaluate(()=>{window.scrollTo(0,0);return document.fonts.ready})
      assert.ok(await guide.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
      await guide.screenshot({path:folder+'/guide-'+width+'.png'})
    }
    await guide.close()
    const site=live.origins[0],address='https://fonts.googleapis.com'
    const update=origins=>post('/v1/projects/resources',{version:1,origins,site},headers)
    assert.equal((await update(['https://localhost'])).status(),400)
    assert.equal((await post('/v1/jobs',{target:'managed',revision,request:randomUUID(),live:live.id,origins:[address]},headers)).status(),400)
    // A signed-out recording runs unattended. Reopen the project and
    // request the blocked origins only from the explicit review action.
    await phone.click('#record')
    await phone.waitForSelector('article[data-state=recording]')
    await phone.reload()
    await phone.waitForSelector('article[data-state=completed],article[data-state=failed]',{timeout:80000})
    const original=(await home()).jobs[0]
    assert.equal(original.state,'completed','First public take '+original.state+' at scene '+original.scene)
    assert.equal(original.blockedSites,1)
    const noBlockedHost=data=>assert.doesNotMatch(JSON.stringify(data),/fonts\.googleapis\.com/i)
    noBlockedHost(await home())
    const originalPath='/v1/jobs/'+original.id+'/'
    if (shared) {
      // Start an independent API after the recording. It cannot have
      // received the original job's diagnostics from its own worker.
      peer=await start(options)
      const second=await browser.newContext()
      peerPost=(path,data={},scope=headers)=>second.request.post(peer.origin+path,{data,
        headers:{origin:peer.origin,'X-Itsademo':'preview',...scope}})
      assert.ok((await peerPost('/api/auth/sign-in/email',login,{})).ok())
      const remote=await (await peerPost('/v1/workspace')).json()
      if (external) assert.equal(remote.runners[0].online,true)
      assert.equal(remote.jobs[0].blockedSites,1)
      assert.deepEqual((await (await peerPost(originalPath+'suggestions')).json()).sites,
        [{origin:address,kinds:['stylesheet']}])
      // Route every other control poll to the second authenticated API.
      let requests=0
      await phone.route('**/v1/jobs/*/control',async route=>{
        if (++requests%2===0) return route.continue()
        const req=route.request()
        const response=await peerPost(new URL(req.url()).pathname,req.postDataJSON())
        if (response.ok() && (await response.json()).screen) sharedFrames++
        await route.fulfill({response})
      })
      console.log('An independent API recovered the completed recording’s blocked sites.')
    }
    const firstReport=await (await post(originalPath+'report',{},headers)).json()
    assert.ok(firstReport.live.blockedResources>0)
    noBlockedHost(firstReport)
    await phone.locator('article .connection-note button').click()
    await phone.waitForSelector('#resource-panel:visible')
    assert.equal(await phone.isVisible('#resource-inspect'),false)
    assert.equal(await phone.getAttribute('#resource-help','href'),'/site-connections#after')
    assert.equal(await phone.locator('#resource-list :checked').count(),0)
    assert.equal(await phone.locator('#resource-list label span').evaluate(node=>node.firstChild.textContent),address)
    await phone.click('#resource-cancel')
    assert.equal((await home()).jobs.length,1)
    assert.deepEqual((await home()).live.origins,[site])
    await phone.locator('article').first().scrollIntoViewIfNeeded()
    await phone.screenshot({path:folder+'/after-take.png'})
    console.log('Reviewed blocked sites after reopening a completed take. No addresses in the report.')
    // Leave the stylesheet blocked and approve just the previewed page.
    // Its initial layout request happened before capture and must not
    // appear in the later diagnostics or the report.
    await phone.check('#private-start')
    await phone.click('#record')
    await phone.waitForSelector('#private-blocked:visible')
    await phone.click('#private-check')
    await phone.click('#private-resume:visible:enabled')
    await phone.waitForSelector('#private-panel',{state:'hidden'})
    await phone.waitForSelector('article:first-child[data-state=recording]')
    await phone.waitForSelector('article:first-child:is([data-state=completed],[data-state=failed])',{timeout:80000})
    const privateTake=(await home()).jobs[0]
    assert.equal(privateTake.state,'completed','Private take '+privateTake.state+' at scene '+privateTake.scene)
    assert.equal(privateTake.blockedSites,undefined)
    const privatePath='/v1/jobs/'+privateTake.id+'/'
    assert.equal((await post(privatePath+'suggestions',{},headers)).status(),404)
    const privateReport=await (await post(privatePath+'report',{},headers)).json()
    assert.ok(privateReport.live.privateStart)
    noBlockedHost(privateReport)
    console.log('Requests blocked only during the private preview stayed private.')
    await phone.click('#connections')
    await phone.click('#resource-inspect')
    await phone.click('#private-blocked')
    await phone.waitForSelector('#resource-panel:visible')
    await phone.screenshot({path:folder+'/connections.png'})
    assert.ok(await phone.evaluate(()=>document.querySelector('#resource-panel').scrollWidth<=document.querySelector('#resource-panel').clientWidth))
    const row=phone.locator('#resource-list label').filter({hasText:address})
    assert.equal(await row.count(),1,'Expected '+address+' in '+await phone.innerText('#resource-list'))
    assert.equal(await phone.locator('#resource-list :checked').count(),0)
    await row.check()
    await phone.click('#resource-save')
    await phone.waitForSelector('#resource-panel',{state:'hidden'})
    const next=await home()
    assert.equal(next.revision,revision)
    assert.deepEqual(next.live.origins,[site,address])
    assert.equal((await post(originalPath+'suggestions',{},headers)).status(),404)
    if (shared) assert.equal((await peerPost(originalPath+'suggestions')).status(),404)
    assert.ok(!next.jobs.some(job=>job.blockedSites))
    assert.equal((await update([])).status(),409)
    assert.equal((await post('/v1/jobs',{target:'managed',revision,request:randomUUID(),live:live.id},headers)).status(),400)
    live=next.live
    console.log('Reviewed and allowed',address)
    await phone.click('#connections')
    await phone.click('#resource-inspect')
  } else {
    if (interactive) await phone.check('#private-start')
    await phone.click('#record')
  }
  if (interactive) {
    await phone.waitForSelector('#private-screen:visible')
    if (connections) {
      assert.equal(await phone.isVisible('#private-blocked'),false)
    }
    // Check the approval flow on the phone layout.
    assert.ok(await phone.evaluate(()=>document.querySelector('#private-panel').scrollWidth<=document.querySelector('#private-panel').clientWidth))
    assert.equal((await home()).jobs[0].state,'preparing')
    if (store) clean=await storeLogin(phone)
    else await phone.screenshot({path:folder+'/private.png'})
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
  await review.waitForSelector('article:first-child:is([data-state=completed],[data-state=failed])',{timeout:80000})
  const job=(await home()).jobs[0]
  if (job.state==='failed') console.log('Stopped at scene',job.scene,'blocked',job.blocked)
  assert.equal(job.state,'completed')
  assert.equal(job.live,live.id)
  assert.equal(job.interactive,interactive)
  assert.equal(job.runner,external?'managed-external-1':'managed-docker-1')
  const report=await (await post('/v1/jobs/'+job.id+'/report',{},headers)).json()
  assert.equal(report.live.policy,live.id)
  assert.equal(!!report.live.privateStart,interactive)
  assert.ok(report.live.documents>=1 && report.live.apiResponses>=(store?0:interactive?1:2))
  assert.equal(report.scenario.sha256,revision)
  assert.ok(report.steps.every(s=>s.status==='done'))
  assert.equal(report.settings.profile,false)
  await review.locator('article').first().getByRole('button',{name:'Review',exact:true}).click()
  await review.waitForFunction(()=>document.querySelector('video').readyState>=2)
  const pending=review.waitForEvent('download')
  await review.click('#download')
  const download=await pending
  await download.saveAs(folder+'/movie.mp4')
  const movie=await readFile(folder+'/movie.mp4')
  assert.equal(sha(movie),report.output.sha256)
  if (store) {
    clean(movie,JSON.stringify({draft,job,report}))
    assert.deepEqual(errors,[])
    assert.deepEqual(report.steps.filter(s=>s.step===1).map(s=>s.scene),draft.scenes.map(s=>s.name))
    console.log('Protected catalog, sorting, details, return and MP4 playback passed.',report.output.seconds,'seconds')
  }
  await writeFile(folder+'/report.json',JSON.stringify(report,null,2))
  await review.click('#review .close')
  if (recovery) {
    assert.deepEqual((await home()).jobs.map(job=>job.state),['completed','interrupted','interrupted'])
    assert.deepEqual(errors,[])
    console.log('A new user-started take completed, played back and matched its MP4 checksum.')
    return
  }
  if (connections) {
    assert.equal(report.live.blockedResources,0)
    await review.click('#connections')
    await review.fill('#resource-origin','https://api.shop.example/private')
    await review.click('#resource-add button')
    assert.equal(await review.isVisible('#resource-error'),true)
    await review.fill('#resource-origin','https://api.shop.example')
    await review.click('#resource-add button')
    await review.click('#resource-save')
    await review.waitForSelector('#resource-panel',{state:'hidden'})
    assert.deepEqual((await home()).live.origins,[new URL(draft.url).origin,'https://api.shop.example','https://fonts.googleapis.com'])
    await review.click('#connections')
    for (const input of await review.locator('#resource-list input').all()) await input.uncheck()
    await review.click('#resource-save')
    await review.waitForSelector('#resource-panel',{state:'hidden'})
    assert.deepEqual((await home()).live.origins,[new URL(draft.url).origin])
    assert.ok(!(await home()).jobs.some(job=>job.blockedSites))
    // Stop on a deliberately missing heading after loading the real site.
    const missing={...draft,scenes:[{name:'Missing item',line:'',steps:[
      {action:'assert',by:'heading',value:'ItsaDemo intentionally missing heading'}]}]}
    const version=(await home()).selected.version
    assert.ok((await post('/v1/projects/update',{version,draft:missing},headers)).ok())
    await review.waitForFunction(version=>document.querySelector('#example').innerText.includes('Version '+version),version+1)
    await review.click('#record')
    await review.waitForSelector('article:first-child[data-state=failed] .connection-note',{timeout:60000})
    const failure=(await home()).jobs[0]
    assert.equal(failure.blockedSites,1)
    assert.ok(!failure.checksum)
    await review.click('article:first-child .connection-note button')
    await review.waitForSelector('#resource-panel:visible')
    const item=review.locator('#resource-list label').filter({hasText:'https://fonts.googleapis.com'})
    await item.check()
    await review.click('#resource-save')
    await review.waitForSelector('#resource-panel',{state:'hidden'})
    const final=await home()
    assert.equal(final.jobs[0].id,failure.id)
    assert.equal(final.jobs[0].state,'failed')
    assert.equal(final.jobs[0].blockedSites,undefined)
    assert.equal(final.live.origins.length,2)
    if (shared) {
      assert.ok(sharedFrames>=2)
      console.log('Second API relayed',sharedFrames,'encrypted preview frames.')
    }
    assert.deepEqual(errors,[])
    console.log('Connections, recording, playback, download and removal passed.',report.live)
    return
  }
  if (store) {
    // A second take must return to sign-in. Abandon the private panel
    // before approval and check that no part of that take can be retrieved.
    await review.check('#private-start')
    await review.click('#record')
    await review.waitForSelector('#private-screen:visible')
    await review.click('#private-check')
    await review.getByText(/site returned an error|still shows a sign-in field/).waitFor()
    assert.equal(await review.isVisible('#private-resume'),false)
    const pendingJob=(await home()).jobs[0]
    assert.notEqual(pendingJob.id,job.id)
    assert.equal(pendingJob.state,'preparing')
    await review.close()
    const path='/v1/jobs/'+pendingJob.id+'/'
    let abandoned
    for (let i=0;i<35;i++) {
      await wait(1000)
      abandoned=await (await post(path+'status',{},headers)).json()
      if (['failed','cancelled'].includes(abandoned.state)) break
      assert.ok(['preparing','cancelling'].includes(abandoned.state))
    }
    assert.ok(['failed','cancelled'].includes(abandoned.state) && !abandoned.checksum)
    for (const file of ['movie','report']) assert.equal((await post(path+file,{},headers)).status(),404)
    assert.deepEqual(errors,[])
    console.log('A fresh take required sign-in. Closing the tab before approval released no MP4 or report.')
    return
  }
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
}
let passed=false
try {
  await run()
  passed=true
} finally {
  try {
    probe?.close()
    await browser?.close()
    await stopScaler?.(passed)
  } finally {
    await peer?.close()
    await server?.close()
    await isolated.close()
    await container?.deleteIfExists()
  }
}
