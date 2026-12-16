import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdir,mkdtemp,readFile,readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { start } from './dev.mjs'
import { fixture } from './fixtures.mjs'
import { sha,blockSize } from './jobs.mjs'
import { blobMedia } from './media.mjs'
import { deviceCommand } from '../src/device.js'

await mkdir('./platform/.local',{recursive:true})
const folder=await mkdtemp('./platform/.local/browser-')
console.log(folder)
// Never use a developer's Azure configuration for automated tests.
const storage=process.argv.includes('--azurite')?
  {ITSADEMO_MEDIA_BACKEND:'azurite',ITSADEMO_MEDIA_CONTAINER:'qa-'+randomUUID()}:{}
let testContainer
if (storage.ITSADEMO_MEDIA_BACKEND==='azurite') {
  const {BlobServiceClient}=await import('@azure/storage-blob')
  testContainer=BlobServiceClient.fromConnectionString('UseDevelopmentStorage=true')
    .getContainerClient(storage.ITSADEMO_MEDIA_CONTAINER)
}
const isolated=await fixture()
const dockerRender=process.argv.includes('--docker-render')
const dockerRecord=process.argv.includes('--docker-record')
const server=await start({database:isolated.config,port:0,folder,storage,dockerRender,dockerRecord,cloudStarts:1})
const {origin}=server
const errors=[]
let browser,runner
const vault=new Map()
const store={get:key=>vault.get(key),set:(key,value)=>vault.set(key,value),delete:key=>vault.delete(key)}
const cli={origin,store,log:()=>{}}
try {
  const email='owner@example.com',password=randomUUID()
  const replacement=randomUUID()
  const containsPassword=text=>text.includes(password) || text.includes(replacement)
  async function checkStorage(page) {
    const state=await page.context().storageState({indexedDB:true})
    const session=await page.evaluate(()=>JSON.stringify(sessionStorage))
    assert.ok(!containsPassword(JSON.stringify(state)) && !containsPassword(session),
      'A test password appeared in browser storage')
    assert.ok(!await page.inputValue('#password'),'Password field was not cleared')
  }
  const post=async(page,path,body={},scope)=>page.request.post(origin+'/v1/'+path,{headers:{
    origin,'X-Itsademo':'preview',...(scope?{'X-Workspace':scope.active.id,'X-Project':scope.selected.id}:{})},data:body})
  browser=await chromium.launch({channel:'chrome',headless:true,chromiumSandbox:true})
  async function mailLink(kind,to) {
    const directory=join(folder,'mail')
    for (const file of await readdir(directory)) {
      if (!file.startsWith(kind+'-')) continue
      const message=await readFile(join(directory,file),'utf8')
      if (!message.startsWith('To: '+to+'\n')) continue
      const link=message.split('\n')[3]
      assert.ok(link.startsWith(origin+'/#'+kind+'='))
      return link
    }
    throw Error('Expected preview mail')
  }
  async function confirm(page,to) {
    await page.goto(await mailLink('verify',to))
    await page.getByRole('button',{name:'Verify email',exact:true}).click()
    await page.waitForSelector('#login-info:visible')
    assert.match(await page.textContent('#login-info'),/Email confirmed/)
    assert.equal(page.url(),origin+'/')
  }
  async function open(width,signup=false) {
    const page=await browser.newPage({viewport:{width,height:width<500?844:940}})
    page.setDefaultTimeout(12000)
    page.on('console',message=>{
      if (containsPassword(message.text())) errors.push('A test password appeared in console output')
    })
    page.on('pageerror',e=>errors.push(containsPassword(e.message)?'Password in page error':e.message))
    await page.goto(origin)
    await page.waitForSelector('#access:visible')
    assert.equal(await page.isVisible('#google'),false)
    await page.screenshot({path:join(folder,'sign-in-'+width+'.png')})
    if (signup) {
      await page.click('#toggle')
      await page.fill('#person','Taylor')
      await page.fill('#email',email)
      await page.fill('#password',password)
      await page.click('#enter')
      await page.waitForSelector('#login-info:visible')
      await checkStorage(page)
      assert.match(await page.textContent('#login-info'),/platform\/.local\/mail/)
      assert.equal((await post(page,'workspace')).status(),401)
      await confirm(page,email)
    }
    await page.fill('#email',email)
    await page.fill('#password',password)
    await page.click('#enter')
    await page.waitForSelector('#dashboard:visible,#login-error:visible')
    assert.equal(await page.textContent('#login-error'),'')
    await page.waitForSelector('#managed.online')
    await checkStorage(page)
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
    return page
  }
  const phone=await open(390,true)
  const ws=await (await post(phone,'workspace')).json()
  assert.equal(ws.cloudUsage.available,1)
  await phone.click('#starts-left')
  assert.ok(await phone.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  await phone.click('#starts-left')
  assert.equal(ws.runners.length,1)
  const ready=Promise.withResolvers()
  const pairing=deviceCommand('pair','Studio laptop',{...cli,
    log:line=>{const code=line.match(/^Enter ([A-Z]{5}-[A-Z]{5}) /);if(code) ready.resolve(code[1])},
    approve:async()=>true})
  pairing.catch(ready.reject)
  await phone.click('#devices')
  await phone.fill('#pair-code',await ready.promise)
  await phone.click('#lookup')
  await phone.waitForSelector('#approve:visible')
  assert.match(await phone.textContent('#device-question'),/Studio laptop/)
  assert.ok(await phone.locator('#device-panel').evaluate(p=>p.scrollWidth<=p.clientWidth))
  await phone.screenshot({path:join(folder,'pairing.png')})
  await phone.click('#approve')
  await pairing
  await phone.waitForSelector('#device-list button')
  await phone.click('#device-panel .close')
  const link=JSON.parse([...vault.values()][0])
  const offline=await (await post(phone,'workspace')).json()
  assert.equal(offline.runners[1].online,false)
  assert.ok(!JSON.stringify(offline).includes(link.token))
  assert.equal((await post(phone,'jobs',{target:'device',device:link.id,revision:ws.revision,request:randomUUID()},ws)).status(),409)
  runner=deviceCommand('run',null,cli).catch(error=>error)
  await phone.waitForSelector('#computers .online')
  assert.equal((await post(phone,'pair/status')).status(),403)
  assert.equal((await post(phone,'runner/claim')).status(),403)
  assert.equal((await post(phone,'jobs',{target:'managed',request:randomUUID(),revision:ws.revision,url:'https://example.invalid'},ws)).status(),400)
  await phone.click('#edit')
  await phone.fill('#title','Welcome to Forma')
  await phone.fill('#value','Winter launch')
  await phone.click('#save')
  await phone.getByText('Welcome to Forma',{exact:true}).filter({visible:true}).first().waitFor()
  const saved=await (await post(phone,'workspace')).json()
  assert.notEqual(saved.revision,ws.revision)
  ws.revision=saved.revision
  await phone.waitForSelector('#record:enabled')
  await phone.screenshot({path:join(folder,'mobile.png'),fullPage:true})
  await phone.click('#record')
  await phone.waitForSelector('[data-state=recording]')
  await phone.screenshot({path:join(folder,'recording.png'),fullPage:true})
  await phone.close()
  const desktop=await open(1310)
  const done=desktop.locator('[data-state=completed]')
  await desktop.waitForSelector('[data-state=completed],[data-state=failed],[data-state=interrupted]',{timeout:60000})
  assert.equal(await done.count(),1,await desktop.textContent('#list'))
  assert.equal(await desktop.locator('article').count(),1)
  await desktop.screenshot({path:join(folder,'desktop.png')})
  async function verify(page) {
    await page.locator('article').first().getByText('Review',{exact:true}).click()
    await page.waitForFunction(()=>document.querySelector('video').readyState>=2)
    const download=async sel=>{
      const event=page.waitForEvent('download')
      await page.click(sel)
      return readFile(await (await event).path())
    }
    const report=JSON.parse(await download('#report'))
    const movie=await download('#download')
    const url=await page.locator('video').evaluate(v=>v.currentSrc)
    assert.ok(url.startsWith(origin+'/v1/media/'))
    const info=await page.request.head(url)
    assert.equal(info.status(),200)
    assert.equal(info.headers()['accept-ranges'],'bytes')
    assert.equal(Number(info.headers()['content-length']),movie.length)
    assert.equal(info.headers().etag,'"'+sha(movie)+'"')
    for (const [range,start,end] of [['2-8',2,8],['-9',movie.length-9,movie.length-1],
      [(movie.length-7)+'-',movie.length-7,movie.length-1]]) {
      const response=await page.request.get(url,{headers:{Range:'bytes='+range}})
      assert.equal(response.status(),206)
      assert.equal(response.headers()['content-range'],'bytes '+start+'-'+end+'/'+movie.length)
      assert.deepEqual(await response.body(),movie.subarray(start,end+1))
    }
    const invalid=await page.request.get(url,{headers:{Range:'bytes='+movie.length+'-'}})
    assert.equal(invalid.status(),416)
    assert.equal(invalid.headers()['content-range'],'bytes */'+movie.length)
    assert.equal((await fetch(url)).status,401)
    assert.equal((await page.request.get(url,{headers:{'Sec-Fetch-Site':'cross-site'}})).status(),403)
    assert.equal(report.output.sha256,sha(movie))
    assert.equal(report.scenario.sha256,ws.revision)
    assert.equal(report.status,'complete')
    assert.ok(report.steps.every(step=>step.status==='done'))
    assert.ok(Math.abs(await page.locator('video').evaluate(v=>v.duration)-report.output.seconds)<0.15)
    await page.click('#review .close')
    return url
  }
  const privateVideo=await verify(desktop)
  const visitor=await browser.newPage()
  const visitorPassword=randomUUID()
  const signup=await visitor.request.post(origin+'/api/auth/sign-up/email',{headers:{origin},
    data:{name:'Second user',email:'second@example.com',password:visitorPassword}})
  assert.equal(signup.status(),200)
  await confirm(visitor,'second@example.com')
  assert.ok((await visitor.request.post(origin+'/api/auth/sign-in/email',{headers:{origin},
    data:{email:'second@example.com',password:visitorPassword}})).ok())
  const other=await (await post(visitor,'workspace')).json()
  assert.equal(other.runners.length,1)
  assert.equal((await post(visitor,'devices/revoke',{id:link.id},other)).status(),404)
  assert.equal((await post(visitor,'jobs',{target:'device',device:link.id,revision:other.revision,request:randomUUID()},other)).status(),404)
  assert.equal((await visitor.request.get(privateVideo)).status(),404)
  assert.equal((await visitor.request.head(privateVideo.replace('/movie','/download'))).status(),404)
  const recorded=await (await post(desktop,'workspace')).json()
  assert.equal(other.cloudUsage.available,1)
  assert.equal(recorded.cloudUsage.available,0)
  assert.ok(recorded.cloudUsage.availableAt>Date.now())
  assert.equal(await desktop.isDisabled('#record'),true)
  assert.match(await desktop.innerText('#starts-help'),/next start is available/)
  for (const scope of [other,recorded]) for (const action of ['movie','report','cancel','status'])
    assert.equal((await post(visitor,'jobs/'+recorded.jobs[0].id+'/'+action,{},scope)).status(),404)
  await visitor.close()
  console.log('Mobile submission, closed tab, fresh desktop session, playback, report and MP4 checks passed')
  await desktop.check('[value=device]')
  assert.ok(await desktop.isHidden('#cloud-usage'))
  await desktop.click('#record')
  await desktop.waitForSelector('[data-state=recording]')
  await desktop.locator('article').getByText('Cancel',{exact:true}).click()
  await desktop.waitForSelector('[data-state=cancelled]')
  await desktop.click('#record')
  const tablet=await open(820)
  await desktop.close()
  await tablet.locator('article[data-state=completed]').nth(1).waitFor({timeout:60000})
  assert.equal(await tablet.locator('article').count(),3)
  await verify(tablet)
  const after=await (await post(tablet,'workspace')).json()
  assert.deepEqual(after.jobs.map(j=>[j.runner,j.state]),[[link.id,'completed'],[link.id,'cancelled'],
    [dockerRecord?'managed-docker-1':'managed-1','completed']])
  await tablet.click('#devices')
  await tablet.click('#device-list button')
  await tablet.click('#approve')
  await tablet.waitForSelector('#computers input',{state:'detached'})
  await tablet.click('#device-panel .close')
  assert.match((await runner).message,/no longer authorized/)
  await assert.rejects(deviceCommand('status',null,cli),/revoked/)
  await deviceCommand('unpair',null,cli)
  assert.equal(vault.size,0)
  console.log('CLI pairing, offline rejection, cross-account isolation, recording and revocation passed')
  assert.equal((await post(tablet,'jobs/'+after.jobs[1].id+'/movie',{},after)).status(),404)
  await tablet.click('#new-space')
  await tablet.fill('#title','Second workspace')
  await tablet.click('#save')
  await tablet.waitForFunction(()=>document.querySelector('#spaces').selectedOptions[0]?.textContent==='Second workspace')
  assert.equal(await tablet.locator('article').count(),0)
  await tablet.click('#new-project')
  await tablet.fill('#title','Separate walkthrough')
  await tablet.click('#save')
  await tablet.waitForFunction(()=>document.querySelector('#project').textContent==='Separate walkthrough')
  await tablet.reload()
  await tablet.waitForSelector('#dashboard:visible')
  assert.equal(await tablet.textContent('#project'),'Separate walkthrough')
  const separate={active:{id:await tablet.inputValue('#spaces')},selected:{id:await tablet.inputValue('#projects')}}
  const separateProject=await (await post(tablet,'workspace',{},separate)).json()
  assert.equal(separateProject.cloudUsage.availableAt,recorded.cloudUsage.availableAt)
  assert.equal(await tablet.isDisabled('#record'),true)
  const denied=await post(tablet,'jobs',{target:'managed',request:randomUUID(),revision:separateProject.revision},separate)
  assert.equal(denied.status(),429)
  assert.match((await denied.json()).error,/across all workspaces/)
  console.log('Account limit persisted across workspaces without blocking device recording')
  await tablet.selectOption('#spaces',ws.active.id)
  await tablet.waitForSelector('article[data-state=completed]')
  await tablet.click('#logout')
  await tablet.waitForSelector('#access:visible')
  assert.equal((await post(tablet,'workspace')).status(),401)
  await tablet.click('#forgot')
  await tablet.fill('#email',email)
  await tablet.click('#enter')
  await tablet.waitForSelector('#login-info:visible')
  const resetURL=await mailLink('reset',email)
  await tablet.goto(resetURL)
  await tablet.getByLabel('New password',{exact:true}).waitFor()
  assert.equal(tablet.url(),origin+'/')
  await tablet.fill('#password',replacement)
  await tablet.click('#enter')
  await tablet.waitForSelector('#login-info:visible')
  assert.match(await tablet.textContent('#login-info'),/Password saved/)
  await checkStorage(tablet)
  await tablet.fill('#email',email)
  await tablet.fill('#password',replacement)
  await tablet.click('#enter')
  await tablet.waitForSelector('#dashboard:visible')
  await checkStorage(tablet)
  assert.equal(await tablet.locator('article').count(),3)
  const scalar=async sql=>(await isolated.db.query(sql)).rows[0].n
  assert.equal(await scalar("SELECT count(*)::int AS n FROM information_schema.columns WHERE table_name='jobs' AND column_name IN ('movie','report')"),0)
  assert.equal(await scalar('SELECT count(*)::int AS n FROM recording_files'),2)
  assert.equal(await scalar("SELECT count(*)::int AS n FROM jobs WHERE state='completed' AND media_id IS NOT NULL"),2)
  if (testContainer) {
    const client=testContainer
    const blobs=await Array.fromAsync(client.listBlobsFlat())
    assert.equal(blobs.length,4)
    for (const blob of blobs) {
      assert.ok(blob.name.startsWith('workspaces/'+ws.active.id+'/recordings/'))
      assert.equal(blob.properties.contentType,blob.name.endsWith('.mp4')?'video/mp4':'application/json')
      const anonymous=await fetch(client.getBlobClient(blob.name).url)
      assert.ok([401,403,404].includes(anonymous.status))
    }
    assert.ok(!JSON.stringify(after).includes('devstoreaccount1'))
    console.log('Azurite stored both private pairs, anonymous reads denied and PostgreSQL contains no media bytes')
    const media=await blobMedia(client)
    const blocks=[Buffer.alloc(blockSize,1),Buffer.alloc(blockSize,2),Buffer.alloc(17,3)]
    const ref={workspace:ws.active.id,job:randomUUID(),id:randomUUID(),movie_bytes:blockSize*2+17,
      block_hashes:blocks.map(sha)}
    for (const i of [0,1,1,2]) await media.stage(ref,i,ref.block_hashes[i],blocks[i])
    await media.commit(ref)
    await media.commit(ref)
    assert.deepEqual(await media.range(ref,blockSize-3,6),Buffer.from([1,1,1,2,2,2]))
    assert.deepEqual(await media.range(ref,2*blockSize,17),blocks[2])
    await media.remove(ref,'movie')
    console.log('Azurite accepted a repeated block and commit, and served the correct boundary and tail bytes')
  }
  console.log('Local mailbox verification and password recovery passed')
  await tablet.locator('article[data-state=completed]').first().getByText('Review',{exact:true}).click()
  await tablet.click('#edit-take')
  await tablet.waitForSelector('#review-video:visible')
  await tablet.waitForFunction(()=>document.querySelector('#review-video').readyState>=2)
  assert.equal(await tablet.locator('#project-review .moments button').count(),3)
  await tablet.locator('#project-review .moments button').nth(1).click()
  await tablet.waitForFunction(()=>document.querySelector('#review-video').currentTime>0)
  await tablet.screenshot({path:join(folder,'workspace-review.png')})
  await tablet.click('#take-add')
  await tablet.waitForSelector('#cut-title:visible')
  await tablet.waitForSelector('#cut-render:enabled')
  assert.equal(await tablet.locator('#cut-source option').count(),2)
  await tablet.fill('#cut-last','45')
  await tablet.fill('#cut-title','Opening shot')
  await tablet.selectOption('#cut-source','1')
  await tablet.click('#cut-add')
  await tablet.waitForFunction(()=>document.querySelectorAll('.cut-row').length===2)
  await tablet.fill('#cut-last','35')
  await tablet.fill('#cut-title','Closing shot')
  await tablet.click('#cut-meta')
  await tablet.waitForFunction(()=>document.querySelector('#cut-save').textContent==='Saved in workspace')
  const savedCut=await (await post(tablet,'assembly/library',{},after)).json()
  assert.deepEqual(savedCut.plan.clips.map(c=>c.last),[45,35])
  assert.equal((await post(tablet,'assembly/save',{plan:savedCut.plan,version:0},after)).status(),409)
  assert.equal((await post(tablet,'assembly/save',{plan:savedCut.plan,version:0},separate)).status(),404)
  assert.equal((await post(tablet,'assembly/create',{request:randomUUID(),version:0},after)).status(),409)
  const changed=structuredClone(savedCut.plan)
  changed.clips[0].sha256='0'.repeat(64)
  assert.equal((await post(tablet,'assembly/preview',changed,after)).status(),404)
  assert.equal((await post(tablet,'assembly/info',{take:savedCut.plan.clips[0].take,checksum:savedCut.plan.clips[0].sha256},other)).status(),404)
  await tablet.reload()
  await tablet.click('#assemble')
  await tablet.waitForSelector('#cut-render:enabled')
  assert.equal(await tablet.inputValue('#cut-title'),'Opening shot')
  await tablet.screenshot({path:join(folder,'workspace-cut.png')})
  await tablet.click('#seq-play')
  await tablet.waitForFunction(()=>document.querySelector('#seq-movie').readyState>=2)
  await tablet.click('#seq-back')
  await tablet.click('#cut-render')
  await tablet.waitForSelector('article:first-child[data-state=completed],article:first-child[data-state=failed]',{timeout:45000})
  const result=(await (await post(tablet,'workspace',{},after)).json()).jobs[0]
  assert.ok(result.assembled)
  if (dockerRender) assert.match(result.runner,/^render-docker-/)
  assert.equal(result.state,'completed')
  const report=await (await post(tablet,'jobs/'+result.id+'/report',{},after)).json()
  assert.equal(report.kind,'assembly')
  assert.equal(report.frames,82)
  assert.deepEqual(report.clips.map(c=>c.title),['Opening shot','Closing shot'])
  const movie=await tablet.request.get(origin+'/v1/media/'+after.active.id+'/'+after.selected.id+'/'+result.id+'/movie')
  assert.equal(report.output.sha256,sha(await movie.body()))
  assert.equal((await (await post(tablet,'assembly/library',{},after)).json()).sources.length,2)
  await tablet.locator('article').first().getByText('Review',{exact:true}).click()
  await tablet.click('#edit-take')
  await tablet.waitForSelector('#review-video:visible')
  assert.equal(await tablet.locator('#project-review .moments button').count(),2)
  assert.ok(await tablet.isHidden('#take-add'))
  const retry={request:randomUUID(),version:savedCut.version}
  const exportJob=await (await post(tablet,'assembly/create',retry,after)).json()
  assert.ok(exportJob.id)
  assert.deepEqual(await (await post(tablet,'assembly/create',retry,after)).json(),exportJob)
  const path='jobs/'+exportJob.id+'/'
  for (let i=0;i<100;i++) {
    const job=await (await post(tablet,path+'status',{},after)).json()
    if (job.state==='rendering') break
    assert.equal(job.state,'queued')
    await new Promise(resolve=>setTimeout(resolve,50))
  }
  assert.equal((await (await post(tablet,path+'status',{},after)).json()).state,'rendering')
  await post(tablet,path+'cancel',{},after)
  await assert.doesNotReject(async()=>{
    for (let i=0;i<50;i++) {
      const job=await (await post(tablet,path+'status',{},after)).json()
      if (job.state==='cancelled') return
      assert.equal(job.state,'cancelling')
      await new Promise(resolve=>setTimeout(resolve,200))
    }
    throw Error('Export cancellation timed out')
  })
  assert.equal((await post(tablet,path+'report',{},after)).status(),404)
  console.log('Reviewed, trimmed, restored, previewed and exported two verified recordings. Export replay and cancellation passed.')
  assert.ok(!JSON.stringify(after).includes('lease'))
  assert.deepEqual(errors,[])
  console.log('Active cancellation, explicit new take, device targeting, tablet recovery and matching script hashes passed')
} finally {
  if (vault.size) await deviceCommand('unpair',null,cli).catch(()=>{})
  await browser?.close()
  await server.close()
  await isolated.close()
  await testContainer?.deleteIfExists()
}
