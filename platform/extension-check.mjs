import {chromium} from 'playwright'
import {randomUUID} from 'node:crypto'
import {mkdtemp,mkdir,cp,readFile,writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {start} from './dev.mjs'
import {fixture} from './fixtures.mjs'

import {resolve} from 'node:path'
import {setTimeout as wait} from 'node:timers/promises'
import {execFileSync} from 'node:child_process'

const db=await fixture()
const pairing=process.argv.includes('--devices')
let browser,server,container,phone
try{
 await mkdir('platform/.local',{recursive:true})
 const folder=await mkdtemp('platform/.local/desk-')
 const storage={}
 if(process.argv.includes('--azurite')){
  storage.ITSADEMO_MEDIA_BACKEND='azurite'
  storage.ITSADEMO_MEDIA_CONTAINER='qa-'+randomUUID()
  const {BlobServiceClient}=await import('@azure/storage-blob')
  container=BlobServiceClient.fromConnectionString('UseDevelopmentStorage=true').getContainerClient(storage.ITSADEMO_MEDIA_CONTAINER)
 }
 server=await start({database:db.config,port:0,folder,storage,dockerRender:process.argv.includes('--docker-render')})
 const {origin}=server
 // Pin Studio to this test server only. No extra site permissions.
 const extension=resolve(folder,'extension')
 await cp('extension',extension,{recursive:true})
 for(const name of ['worker.js','studio.js']){
  const file=resolve(extension,name)
  await writeFile(file,(await readFile(file,'utf8')).replaceAll('http://127.0.0.1:4175',origin))
 }
 const native=process.argv.includes('--native-window')
 browser=await chromium.launchPersistentContext('',{channel:'chromium',headless:!native,chromiumSandbox:true,
  viewport:native?null:{width:1440,height:900},args:['--enable-unsafe-extension-debugging','--disable-extensions-except='+extension,'--load-extension='+extension]})
 const worker=browser.serviceWorkers()[0]||await browser.waitForEvent('serviceworker')
 const errors=[]
 browser.on('page',tab=>tab.on('pageerror',e=>errors.push(e.message)))
 const id=new URL(worker.url()).hostname
 const root=await browser.browser().newBrowserCDPSession()
 const page=await browser.newPage()
 page.setDefaultTimeout(5000)
 page.on('console',m=>{if(m.text().includes('Content Security Policy'))errors.push(m.text())})
 const email='studio@example.com',password=randomUUID()
 const auth=(action,data)=>page.request.post(origin+'/api/auth/'+action,{headers:{origin},data})
 await page.goto(origin+'/workspace')
 assert.equal(page.url(),origin+'/')
 assert.ok((await auth('sign-up/email',{name:'Sam',email,password})).ok())
 await db.db.query('UPDATE "user" SET "emailVerified"=true WHERE email=$1',[email])
 assert.ok((await auth('sign-in/email',{email,password})).ok())
 const act=k=>page.locator('[data-act="'+k+'"]').first().click()
 const edit=k=>page.locator('[data-ed="'+k+'"]').first().click()
 const submit=()=>page.click('#prompt button.primary')
 await page.goto(origin)
 await page.waitForURL(origin+'/workspace')
 await page.waitForSelector('.resume')
 if(pairing){
  await act('nav:Devices')
  await act('device:pair')
  assert.match(await page.innerText('#device-name-hint'),/Start with a letter/)
  if(!native){
   for(const width of [360,1440]){
    await page.setViewportSize({width,height:width===360?780:900})
    for(const colorScheme of ['light','dark']){
     await page.emulateMedia({colorScheme})
     assert.ok(await page.locator('#prompt').evaluate(el=>el.scrollWidth<=el.clientWidth&&el.scrollHeight<=el.clientHeight))
     await page.locator('#prompt').screenshot({path:folder+'/pair-'+width+'-'+colorScheme+'.png'})
    }
   }
   await page.emulateMedia({colorScheme:null})
  }
  await page.fill('#prompt [name=name]','!Oak')
  await page.click('#prompt .primary')
  assert.match(await page.innerText('#prompt .error'),/Start with a letter/)
  assert.equal(await page.inputValue('#prompt [name=name]'),'!Oak')
  await page.fill('#prompt [name=name]','Cedar · Oak desk')
  await submit()
  await page.waitForSelector('.deviceRow:has-text("This browser")')
  await page.reload()
  await page.waitForSelector('.deviceRow:has-text("Cedar · Oak desk")')
  await db.db.query('UPDATE browser_devices SET last_seen=0')
  const presence=page.waitForResponse(r=>r.url()===origin+'/v1/browsers/presence'&&r.status()===200,{timeout:10000})
  await page.reload()
  await presence
  assert.ok((await db.db.query('SELECT last_seen FROM browser_devices')).rows[0]?.last_seen>0,'Open Workspace did not refresh browser presence')
  await db.db.query('UPDATE browser_devices SET last_seen=0')
  await worker.evaluate(()=>chrome.alarms.create('browser-presence',{when:Date.now()+1000,periodInMinutes:.5}))
  for(let n=0;n<25;n++){
   if((await db.db.query('SELECT last_seen FROM browser_devices')).rows[0]?.last_seen>0)break
   await wait(200)
  }
  assert.ok((await db.db.query('SELECT last_seen FROM browser_devices')).rows[0]?.last_seen>0,'Heartbeat did not reach Studio')
 }
 await act('nav:Applications')
 await act('add')
 await page.fill('[name=name]','Store')
 await page.fill('[name=url]','https://shop.example')
 await submit()
 await page.waitForSelector('#detail:has-text("Store")')
 await act('create')
 await page.fill('[name=title]','Check store')
 await submit()
 await page.waitForSelector('.step')

 let requests=0
 page.on('request',r=>{if(r.url().endsWith('/v1/jobs'))requests++})
 await page.waitForSelector('[data-ed="ext:start"]')
 await page.waitForSelector('.stepDetail [data-field=action]')
 await page.waitForSelector('[data-ed=cli]')
 assert.equal(await page.locator('#web,.address,[data-ed=refresh],[data-ed=expand]').count(),0)
 await page.screenshot({path:'platform/.local/extension-start.png'})
 await page.selectOption('[data-field=browser]','cloud')
 await page.waitForSelector('[data-ed=open]')
 await page.selectOption('[data-field=browser]','tab')
 await edit('capture')
 await page.waitForSelector('.tabAuthor:has-text("Choose Capture actions")')
 assert.equal(await page.locator('.tabGuide li').count(),3)
 assert.ok(await page.isDisabled('[data-ed=video]'))
 await edit('ext:stop')
 assert.equal(requests,0)
 if(pairing){
  await act('nav:Devices')
  phone=await chromium.launch({channel:'chromium',headless:true,chromiumSandbox:true})
  const mobile=await phone.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true})
  mobile.setDefaultTimeout(8000)
  assert.ok((await mobile.request.post(origin+'/api/auth/sign-in/email',{headers:{origin},data:{email,password}})).ok())
  await mobile.goto(origin+'/workspace')
  await mobile.waitForSelector('.deviceStrip:has-text("Cedar · Oak desk")')
  await mobile.locator('.resume [data-act^="run:"]').click()
  await mobile.waitForSelector('#prompt [name=destination]')
  assert.match(await mobile.innerText('#prompt label:has([name=destination]:checked)'),/Cedar · Oak desk/)
  await mobile.click('#prompt .primary')
  await mobile.waitForSelector('.deviceRow:has-text("Cancel request")')
  assert.match(new URL(mobile.url()).hash,/^#devices\//)
  await mobile.reload()
  await mobile.waitForSelector('.deviceRow:has-text("Cancel request")')
  await mobile.screenshot({path:'platform/.local/device-phone.png'})
  await page.bringToFront()
  await page.waitForSelector('[data-act="device:open"]',{timeout:12000})
  await page.screenshot({path:'platform/.local/device-desktop.png'})
  await act('device:open')
  console.log('Paired, reloaded, checked background presence and received a phone request.')
 }else await edit('capture')
 await page.waitForSelector('.tabAuthor:has-text("Choose a tab")')
 await page.waitForSelector('[data-surface=extension] .view h3:has-text("Browser extension")')
 assert.equal(await page.locator('.address,#main canvas,[data-ed=refresh],[data-ed=expand],[data-ed=pick]').count(),0)
 const site=await browser.newPage()
 site.setDefaultTimeout(5000)
 const example=`<body style="background:lime"><h1>Store</h1><label for="name">Name</label><input id="name"><input type="password" id="password" hidden>
   <select data-testid="color"><option>Red</option><option>Blue</option></select>
   <button id="favorite" onclick="this.textContent='Clicked'">Favorite</button>
   <a id="next" href="/next">Next page</a><a href="https://other.example/">Leave site</a>`
 await site.route('https://shop.example/**',r=>r.fulfill({contentType:'text/html',body:example}))
 await site.goto('https://shop.example/')
 const targets=async type=>(await root.send('Target.getTargets',{filter:[{type}]})).targetInfos
 async function press(label){
  await site.bringToFront()
  const tab=(await targets('tab')).find(t=>t.url===site.url())
  await root.send('Extensions.triggerAction',{id,targetId:tab.targetId})
  for(let n=0;n<30;n++){
   await wait(60)
   if(!(await targets('page')).some(t=>t.url.endsWith('/popup.html')))continue
   break
  }
  const popup=(await targets('page')).find(t=>t.url.endsWith('/popup.html'))
  assert.ok(popup,'No toolbar popup')
  const {sessionId}=await root.send('Target.attachToTarget',{targetId:popup.targetId,flatten:false})
  let seq=0
  async function evaluate(expression){
   const command={id:++seq,method:'Runtime.evaluate',params:{expression,returnByValue:true}}
   const response=new Promise(resolve=>{
    const receive=e=>{
     const message=JSON.parse(e.message)
     if(e.sessionId===sessionId&&message.id===command.id){
      root.off('Target.receivedMessageFromTarget',receive)
      resolve(message.result?.result?.value)
     }
    }
    root.on('Target.receivedMessageFromTarget',receive)
   })
   await root.send('Target.sendMessageToTarget',{sessionId,message:JSON.stringify(command)})
   return response
  }
  let text
  for(let i=0;i<30;i++){
   text=await evaluate('document.body?.innerText')
   if(text&&!text.includes('Connecting'))break
   await wait(80)
  }
  if(!text?.includes(label))throw Error('Expected '+label+' in '+text)
  if(label==='Capture actions')assert.match(text,/This tab matches\. Link to run saved steps, or capture actions/)
  await evaluate('setTimeout(()=>Array.from(document.querySelectorAll("button")).find(el=>el.textContent==='+JSON.stringify(label)+').click(),10)')
  for(let n=0;n<40;n++){
   await wait(65)
   if(!(await targets('page')).some(t=>t.targetId===popup.targetId))return
  }
  throw Error('Popup remained open. '+await evaluate('document.body.innerText'))
 }
 await press('Capture actions')
 await page.waitForSelector('.tabAuthor:has-text("Capturing actions in your tab")')
 const secret=randomUUID()
 await site.click('#name')
 await site.keyboard.type(secret)
 await site.locator('#name').press('Tab')
 await site.locator('select').press('ArrowDown')
 await site.locator('select').press('Tab')
 await site.click('#favorite')
 const captured=async n=>page.waitForFunction(n=>document.querySelectorAll('.tabAuthor li').length===n,n,{polling:100}).catch(async e=>{
  console.log('Expected',n,await page.locator('.tabAuthor').innerText(),errors)
  throw e
 })
 await captured(3)
 assert.ok(!(await page.content()).includes(secret))
 await press('Pause recording')
 await site.click('#favorite')
 await press('Resume recording')
 await site.locator('#password').evaluate(el=>el.hidden=false)
 await site.click('#favorite')
 await site.locator('#password').evaluate(el=>el.hidden=true)
 await site.click('#next')
 await site.waitForURL('https://shop.example/next')
 await captured(4)
 await wait(300)
 await site.click('#favorite')
 await captured(5)
 await press('Pick an element to verify')
 await site.click('#next')
 await captured(6)
 assert.equal(site.url(),'https://shop.example/next')
 await press('Finish in Workspace')
 await page.waitForSelector('[data-ed="ext:insert"]')
 assert.match(await page.locator('.tabAuthor ol strong').first().innerText(),/name/)
 assert.ok(!(await page.locator('.tabAuthor').innerText()).includes(secret))
 await page.screenshot({path:'platform/.local/extension-review.png'})
 await edit('ext:missing')
 assert.equal(await page.locator('[data-test-text]:focus').count(),1)
 await edit('ext:insert')
 await page.waitForSelector('[data-test-text][aria-invalid=true]')
 await page.fill('[data-test-text]','Demo text')
 await edit('ext:remove:4')
 await edit('ext:insert')
 await page.waitForSelector('.step:nth-child(6)')
 await edit('undo')
 assert.equal(await page.locator('.step').count(),1)
 await edit('redo')
 await edit('mode:Script')
 const json=await page.inputValue('#json')
 assert.ok(!json.includes(secret))
 const steps=JSON.parse(json).scenes[0].steps
 assert.deepEqual(steps.map(s=>s.action),['pause','type','select','click','click','assert'])
 assert.equal(steps[1].input,'Demo text')
 assert.equal(steps[2].input,'Blue')
 assert.equal(steps[2].by,'testId')
 await edit('save')
 await page.waitForSelector('#saved:has-text("v2")')
 await edit('mode:Editor')
 const ready=()=>page.waitForSelector('[data-ed="ext:disconnect"]').catch(async e=>{
  console.log('After capture',await page.locator('.tabAuthor, #notice, .tabs, #saved').allInnerTexts(),errors)
  await page.screenshot({path:folder+'/after-capture.png'})
  throw e
 })
 const play=async (key,n,accept=true,automatic=false)=>{
  await page.bringToFront()
  await page.waitForSelector('[data-ed=run]:enabled:has-text("Run scenario")')
  await edit(key)
  await reviewPlan(key,n,accept,automatic)
 }
 async function reviewPlan(key,n,accept,automatic=false){
  await page.waitForSelector('#playbackApproval[open]')
  assert.equal(await page.locator('#playbackApproval li').count(),n)
  if(key==='run')await page.screenshot({path:'platform/.local/extension-approval.png'})
  const previous=await page.locator('.tabAuthor [role=status]').textContent()
  if(automatic)await page.check('#automaticUpload')
  else if(pairing&&key==='video'&&await page.locator('#automaticUpload').count()&&await page.isChecked('#automaticUpload')){
   console.log('Private upload preference persisted on this paired browser.')
   await page.uncheck('#automaticUpload')
  }
  await page.click('#playbackApproval button'+(accept?'.primary':':first-child'))
  await page.waitForFunction(previous=>document.querySelector('.tabAuthor [role=status]')?.textContent!==previous,previous,{polling:35})
 }
 const result=async text=>{
  await page.waitForSelector('.tabAuthor:has([data-ed="ext:disconnect"]) [role=status]:has-text("'+text+'")',{timeout:12000})
   .catch(async e=>{console.log(await page.locator('.tabAuthor').innerText(),errors);throw e})
 }
 await ready()
 await edit('choose:1')
 await play('one',1,false)
 await result('cancelled')
 assert.equal(await site.inputValue('#name'),'')
 await play('one',1)
 await result('complete through step 2')
 assert.equal((await page.locator('.tabProgress').innerText()).trim(),'1 of 1 step completed')
 await page.waitForSelector('#logArea:has-text("Step 2 · Enter text · Passed")')
 assert.equal(await site.inputValue('#name'),'Demo text')
 assert.equal(site.url(),'https://shop.example/next')
 await site.locator('#password').evaluate(el=>el.hidden=false)
 await play('one',1)
 await result('Sign-in')
 await site.locator('#password').evaluate(el=>el.hidden=true)
 await site.evaluate(()=>document.body.append(document.querySelector('#name').cloneNode()))
 await play('one',1)
 await result('More than one')
 await site.locator('#name').last().evaluate(el=>el.remove())
 const visited=[]
 site.on('framenavigated',f=>visited.push(f.url()))
 await page.bringToFront()
 await edit('choose:2')
 // Never commit a pending dropdown if the run stops or the page changes.
 const menu=site.locator('html > [popover]:popover-open')
 await site.selectOption('select','Red')
 await site.evaluate(()=>{
  window.changes=[]
  for(const type of ['input','change'])document.querySelector('select').addEventListener(type,e=>changes.push(e.type))
 })
 await play('one',1)
 await menu.waitFor()
 assert.equal(await site.inputValue('select'),'Red')
 await edit('ext:cancel')
 await result('Playback stopped')
 assert.equal(await menu.count(),0)
 assert.equal(await site.inputValue('select'),'Red')
 await play('one',1)
 await menu.waitFor()
 await site.evaluate(()=>document.querySelector('select').options[1].disabled=true)
 await result('dropdown changed')
 assert.equal(await menu.count(),0)
 assert.deepEqual(await site.evaluate(()=>changes),[])
 await site.evaluate(()=>document.querySelector('select').options[1].disabled=false)
 await play('one',1)
 await result('complete through step 3')
 assert.deepEqual(await site.evaluate(()=>changes),['input','change'])
 assert.equal(await site.inputValue('select'),'Blue')
 assert.equal(await menu.count(),0)
 await play('from',4)
 await result('complete through step 6')
 assert.equal(await page.locator('.tabProgress progress').evaluate(p=>p.value===4&&p.max===4),true)
 assert.deepEqual(visited,['https://shop.example/next'])
 await play('run',6)
 await result('complete through step 6')
 assert.equal(await page.locator('.tabProgress progress').evaluate(p=>p.value===6&&p.max===6),true)
 assert.deepEqual(visited.slice(1),['https://shop.example/','https://shop.example/next'])
 assert.equal(await page.locator('.step').count(),6)
 await page.bringToFront()
 await page.screenshot({path:'platform/.local/extension-replay.png'})
 const reviewTab=()=>browser.pages().find(p=>p.url().startsWith('chrome-extension://'+id+'/review.html'))
 const videoDraft=JSON.parse(json)
 videoDraft.scenes[0].line='A walkthrough from this browser.'
 videoDraft.scenes[0].steps=[{action:'pause',duration:500},{action:'signIn'},steps[1],steps[2],steps[3]]
 await edit('mode:Script')
 await page.fill('#json',JSON.stringify(videoDraft))
 await edit('mode:Editor')
 await edit('save')
 await page.waitForSelector('#saved:has-text("v3")')
 let checkMcp,expectPhase,checkPreapproval
 if(pairing){
  await edit('ext:disconnect')
  await act('nav:Devices')
  const {rows:[{workspace,id:scenarioId}]}=await db.db.query('SELECT workspace,id FROM projects WHERE version=3')
  const created=await page.request.post(origin+'/v1/mcp/create',{headers:{origin,'X-Itsademo':'preview','X-Workspace':workspace,'X-Project':scenarioId},
    data:{name:'Test assistant',permissions:['record','videos'],days:7}})
  const {key}=await created.json()
  const headers={Authorization:'Bearer '+key,'Content-Type':'application/json',Accept:'application/json, text/event-stream'}
  const call=async(name,args={})=>{
   const response=await fetch(origin+'/mcp',{method:'POST',headers,body:JSON.stringify({
    jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}})})
   const {result}=await response.json()
   assert.ok(result&&!result.isError,name+' '+(result?.isError?result.content[0].text:''))
   return result.structuredContent
  }
  const {devices:[device]}=await call('list_devices')
  checkPreapproval=async()=>{
   await edit('mode:Script')
   const clean=JSON.parse(await page.inputValue('#json'))
   clean.scenes[0].steps=[{action:'assert',by:'heading',value:'Store'},{action:'pause',duration:1700}]
   await page.fill('#json',JSON.stringify(clean))
   await edit('mode:Editor')
   await edit('save')
   await page.waitForSelector('#saved:has-text("v2")')
   const dispatch=async()=>{
    await page.bringToFront()
    await edit('video')
    await page.click('#playbackApproval summary')
    await page.locator('#preapproveTake').evaluate(el=>el.click())
    assert.equal((await call('list_devices')).devices[0].preapproved,undefined)
    await page.click('#preapproveTake')
    await page.waitForSelector('#playbackApproval:has-text("Waiting for one private take")')
     .catch(async error=>{console.log(await page.locator('.tabAuthor').innerText());throw error})
    assert.ok(!reviewTab())
    const {preapproved}=(await call('list_devices')).devices[0]
    assert.equal(preapproved.version,2)
    const requestId=randomUUID()
    const request=await call('request_recording',{requestId,scenarioId:preapproved.scenarioId,version:2,
     deviceId:device.deviceId,deviceType:'browser',unattended:true})
    assert.ok(['dispatched','starting'].includes(request.state))
    let take
    for(let n=0;n<120;n++){
     take=await call('get_recording_status',{requestId})
     if(['failed','completed','declined','expired'].includes(take.state))break
     await wait(500)
    }
    return take
   }
   // Simulate a rejected stream ID only in this disposable extension worker.
   await worker.evaluate(()=>{
    const capture=chrome.tabCapture.getMediaStreamId
    chrome.tabCapture.getMediaStreamId=async()=>{
     chrome.tabCapture.getMediaStreamId=capture
     throw Error('Private browser error')
    }
   })
   const failed=await dispatch()
   assert.equal(failed.state,'failed')
   assert.equal(failed.startupStage,'access')
   assert.equal(failed.startupFailure,'failed')
   assert.equal(failed.step,1)
   await result('Requesting tab capture access')
   assert.ok(!(await page.locator('.tabAuthor').innerText()).includes('Private browser error'))
   assert.equal((await call('list_devices')).devices[0].preapproved,undefined)
   console.log('Rejected capture access reported in Workspace and MCP. Fresh approval required.')
   if(process.argv.includes('--startup-timeout')){
    // Keep the real tab stream open but withhold its first frame.
    const stall=await browser.addInitScript(()=>{
     if(location.protocol==='chrome-extension:'&&location.pathname==='/review.html'){
      globalThis.MediaStreamTrackProcessor=class{
       readable=new ReadableStream()
      }
     }
    })
    try{
     const timedOut=await dispatch()
     assert.equal(timedOut.state,'failed')
     assert.equal(timedOut.startupStage,'frame')
     assert.equal(timedOut.startupFailure,'timeout')
     assert.equal(timedOut.step,1)
     await result('Waiting for the first video frame')
     assert.equal(await capturing(),false)
     console.log('First frame timeout identified and capture released.')
    }finally{await stall.dispose()}
   }
   // Reproduce a hidden review tab where the old watermark decode never settles.
   const blocked=await browser.addInitScript(()=>{
    if(location.protocol!=='chrome-extension:'||location.pathname!=='/review.html')return
    const decode=HTMLImageElement.prototype.decode
    HTMLImageElement.prototype.decode=function(){
     if(this.src.endsWith('/watermark.png'))return new Promise(()=>{})
     return decode.call(this)
    }
   })
   const take=await dispatch().finally(()=>blocked.dispose())
   assert.equal(take.state,'completed',JSON.stringify(take))
   assert.equal(take.step,2)
   assert.equal((await call('list_devices')).devices[0].preapproved,undefined)
   assert.equal((await db.db.query('SELECT share_id FROM jobs WHERE id=$1',[take.recordingId])).rows[0].share_id,null)
   await reviewTab().close()
   await page.bringToFront()
   console.log('Preapproved tab completed one private MCP take without a second click.')
   const trustMode=async mode=>{
    await edit('video')
    await page.click('#playbackApproval summary')
    await page.locator('#trustScope').press('Home')
    await page.locator('#trustScope').press('ArrowDown')
    if(mode==='device')await page.locator('#trustScope').press('ArrowDown')
    await page.locator('#trustScope').press('Enter')
    assert.equal(await page.inputValue('#trustScope'),mode)
    await page.locator('#trustScope').blur()
    assert.ok(await page.locator('#playbackApproval button.primary').isHidden())
    await page.screenshot({path:folder+'/trust-'+mode+'.png'})
    await page.click('#preapproveTake')
    assert.equal((await call('list_devices')).devices[0].preapproved,undefined)
    await page.check('#trustAcknowledgment')
    await page.click('#preapproveTake')
    await page.waitForSelector('#playbackApproval:has-text("Ready for private MCP recordings")')
   }
   const repeatTake=async(mode,project,version,leaveOpen=false)=>{
    const {preapproved}= (await call('list_devices')).devices[0]
    assert.equal(preapproved.scope,mode)
    const requestId=randomUUID()
    await call('request_recording',{requestId,scenarioId:project,version,deviceId:device.deviceId,deviceType:'browser',unattended:true})
    let status
    for(let n=0;n<120;n++){
     status=await call('get_recording_status',{requestId})
     if(['failed','completed','declined','expired'].includes(status.state))break
     await wait(500)
    }
    assert.equal(status.state,'completed',JSON.stringify(status))
    assert.equal(status.scenarioId,project)
    assert.equal(status.step,status.totalSteps)
    assert.ok(status.step>0)
    if(mode==='device'){
      const report=await page.request.post(origin+'/v1/jobs/'+status.recordingId+'/report',
        {headers:{origin,'X-Itsademo':'preview','X-Workspace':workspace,'X-Project':project},data:{}})
      assert.ok(report.ok(),'Reading the timing report returned '+report.status())
      const last=(await report.json()).tabTiming.at(-1).steps.at(-1)
      assert.equal(last.action,'pause')
      assert.ok(status.seconds*1000>=last.at+1350+850-1,'The final wait must fit in the MP4')
    }
    await page.waitForSelector('#playbackApproval:has-text("Ready for private MCP recordings")')
    if(!leaveOpen){
     await reviewTab().close()
     await page.bringToFront()
    }
    return status.recordingId
   }
   const removeTrust=async()=>{
    const control=await browser.newPage()
    try{
     await control.goto(origin+'/workspace#devices/'+workspace)
     await control.locator('[data-act="device:untrust:'+device.deviceId+'"]').click({timeout:10000})
     await control.waitForSelector('[data-act^="device:untrust:"]',{state:'detached'})
     assert.ok(await control.locator('[data-act="device:revoke:'+device.deviceId+'"]').isVisible())
    }finally{await control.close()}
    await page.bringToFront()
    await page.waitForSelector('#playbackApproval',{state:'detached',timeout:10000})
    assert.equal((await call('list_devices')).devices[0].preapproved,undefined)
   }
   await trustMode('scenario')
   const savedId=(await call('list_devices')).devices[0].preapproved.scenarioId
   const a=await repeatTake('scenario',savedId,2)
   const b=await repeatTake('scenario',savedId,2)
   assert.notEqual(a,b)
   await page.getByRole('button',{name:'Pause requests'}).click()
   await page.waitForSelector('#playbackApproval',{state:'detached'})
   await edit('ext:disconnect')
   await edit('video')
   await page.locator('#prompt [name="destination"][value="local"]').check()
   await submit()
   await page.waitForSelector('.tabAuthor:has-text("Choose a tab")')
   await press('Link for playback or video')
   await page.waitForSelector('#playbackApproval:has-text("Ready for private MCP recordings")')
   assert.equal((await call('list_devices')).devices[0].preapproved.scenarioId,savedId)
   console.log('Saved permission restored after linking a new tab session.')
   await removeTrust()
   await trustMode('device')
   const create=await page.request.post(origin+'/v1/projects/create',{headers:{origin,'X-Itsademo':'preview','X-Workspace':workspace,'X-Project':scenarioId},
     data:{draft:{...clean,name:'Second trusted scenario',scenes:[{name:'Other',steps:[
       {action:'focus',by:'heading',value:'Store'},{action:'pause',duration:1600},
       {action:'wide'},{action:'pause',duration:1350}]}]}}})
   assert.ok(create.ok())
   const other=await create.json()
   const firstDeviceTake=await repeatTake('device',other.project,1,true)
   const previousReview=reviewTab()
   assert.ok(previousReview)
   // Playwright emulates focus even for background tabs. Reproduce the
   // deferred close event on just the rearmed dialog, with review still open.
   await page.locator('#playbackApproval').evaluate(box=>{
    box.addEventListener('close',event=>event.stopImmediatePropagation(),{capture:true,once:true})
   })
   const secondDeviceTake=await repeatTake('device',other.project,1,true)
   assert.notEqual(firstDeviceTake,secondDeviceTake)
   await previousReview.close()
   await reviewTab().close()
   await page.bringToFront()
   await removeTrust()
   console.log('Repeat recordings and another saved scenario on the same linked browser passed.')
  }
  const requestId=randomUUID()
  const request=await call('request_recording',{requestId,scenarioId,version:3,deviceId:device.deviceId,deviceType:'browser'})
  assert.equal(request.state,'awaiting_approval')
  await page.waitForSelector('[data-act="device:open"]',{timeout:12000})
  expectPhase=async state=>{
   let detail
   for(let i=0;i<40;i++){
    detail=await call('get_recording_status',{requestId})
    if(detail.state===state)return detail
    await wait(75)
   }
   assert.fail('Expected '+state+', got '+detail?.state)
  }
  await act('device:open')
  await page.waitForSelector('.tabAuthor:has-text("Choose a tab")')
  await expectPhase('linking')
  await press('Link for playback or video')
  await ready()
  await expectPhase('confirming')
  // Hold the first chunk until MCP can see the precise upload. This
  // cannot pass if the job is associated only when submission finishes.
  let earlyUpload
  await page.route('**/v1/tab-video/part',async route=>{
   try{earlyUpload=await expectPhase('uploading')}
   finally{await route.continue()}
  },{times:1})
  checkMcp=async job=>{
   assert.equal(earlyUpload?.recordingId,job.id)
   const take=await call('get_recording_status',{requestId})
   assert.equal(take.recordingId,job.id)
   assert.equal(take.state,'completed')
   const download=await fetch(take.downloadUrl,{headers:{Authorization:headers.Authorization,Range:'bytes=0-31'}})
   assert.equal(download.status,206)
   assert.equal(Buffer.from(await download.arrayBuffer()).subarray(4,8).toString(),'ftyp')
   console.log('MCP browser approval, exact take tracking and private MP4 retrieval passed.')
  }
 }
 if(pairing)await reviewPlan('video',5,false)
 else await play('video',5,false)
 await result('cancelled')
 if(pairing)await expectPhase('declined')
 assert.ok(!reviewTab())
 await play('video',5,true,pairing)
 const checkPrivate=()=>page.waitForSelector('.tabAuthor:has-text("Capture off")',{timeout:18000})
   .catch(async e=>{console.log(await page.locator('.tabAuthor').innerText(),errors);throw e})
 await checkPrivate()
 if(pairing)assert.equal((await expectPhase('private_sign_in')).step,2)
 assert.ok(reviewTab())
 await reviewTab().waitForSelector('#elapsed[hidden]',{state:'attached',timeout:4000})
 await reviewTab().bringToFront()
 await reviewTab().locator('#sign-in-tab').click()
 await site.waitForFunction(()=>document.visibilityState==='visible')
 await checkPrivate()
 const capturing=()=>worker.evaluate(async()=> (await chrome.tabCapture.getCapturedTabs()).some(t=>t.status==='active'))
 assert.equal(await capturing(),false)
 await site.route('https://auth.example/**',r=>r.fulfill({contentType:'text/html',body:'<body style="background:red"><input type="password">'}))
 await site.goto('https://auth.example/')
 await wait(1800)
 await site.goto('https://shop.example/next')
 await site.evaluate(()=>document.body.style.background='blue')
 await press('Continue after sign-in')
 if(pairing)assert.equal((await expectPhase('recording')).totalSteps,5)
 await result('video ready')
 assert.equal(await site.inputValue('#name'),'Demo text')
 assert.equal(await site.innerText('#favorite'),'Clicked')
 const review=reviewTab()
 await review.waitForSelector('video:visible')
 assert.ok(await review.isHidden('#elapsed'))
 await review.waitForFunction(()=>document.querySelector('video').readyState>=2,null,{timeout:8000})
 await review.screenshot({path:'platform/.local/extension-video.png'})
 const download=review.waitForEvent('download',{timeout:5000})
 await review.click('#download')
 const film=await download
 assert.match(film.suggestedFilename(),/\.mp4$/)
 const moviePath=resolve(folder,'walkthrough.mp4')
 await film.saveAs(moviePath)
 const probe=JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-show_format','-of','json',moviePath]))
 assert.deepEqual(probe.streams.map(s=>s.codec_name),['h264'])
 const {width,height}=probe.streams[0]
 const ratio=await site.evaluate(()=>innerWidth/innerHeight)
 assert.ok(Math.abs(width/height/ratio-1)<0.005,'Video and target positions must use the same proportions')
 assert.ok(width<=1920&&height<=1080&&width%2===0&&height%2===0)
 const colors=execFileSync('ffmpeg',['-v','error','-i',moviePath,'-vf','scale=1:1','-fps_mode','passthrough','-enc_time_base','1:10000','-f','rawvideo','-pix_fmt','rgb24','-'])
 const channels=[0,0,0]
 for(let i=0;i<colors.length;i+=3){
  const rgb=[...colors.subarray(i,i+3)]
  if(Math.max(...rgb)>125)channels[rgb.indexOf(Math.max(...rgb))]++
 }
 console.log('Local MP4 duration',probe.format.duration,'frames by color',channels)
 assert.ok(channels[1]>0&&channels[2]>0&&channels[0]===0)
 assert.equal(await capturing(),false)
 // A saved scenario must keep a clean source for composition. Let authors
 // inspect the covered corner before opting into an upload.
 await review.click('#corner summary')
 await review.waitForFunction(()=>{
  const c=document.querySelector('#corner canvas')
  const pixels=c.getContext('2d').getImageData(0,0,c.width,c.height).data
  return pixels[3]===255&&!pixels.some((value,i)=>i%4===0&&value>150)
 },null,{timeout:5000})
 await review.click('#corner summary')
 if(!pairing){
  assert.equal((await db.db.query('select count(*)::int as n from jobs')).rows[0].n,0)
  await review.check('#consent')
  for(const name of ['embedded','zoom','highlights','captions'])await review.check('[name='+name+']')
  await review.screenshot({path:'platform/.local/extension-cloud.png'})
  await review.click('#send')
 }
 await review.waitForSelector('#progress:has-text("Submitted")',{timeout:12000}).catch(async e=>{
  console.log(await review.innerText('#progress'),errors);throw e
 })
 await review.click('#return')
 await page.waitForSelector('#take-status[data-job]')
 await page.waitForFunction(()=>document.visibilityState==='visible')
 let render
 for(let i=0;i<180;i++){
  render=(await db.db.query('SELECT id,workspace,project_id,state,share_id,cloud_started,assembly FROM jobs')).rows[0]
  if(['completed','interrupted','failed'].includes(render.state))break
  await wait(500)
 }
 console.log('Browser render',render.state)
 assert.equal(render.state,'completed')
 assert.equal(render.share_id,null)
 assert.equal(render.assembly,null)
 assert.equal(render.cloud_started,null)
 await checkMcp?.(render)
 await page.waitForSelector('#take-status [data-act=takeEdit]',{timeout:16000}).catch(async error=>{
  console.log('Handoff',await page.locator('#take-status').innerHTML(),errors,folder)
  await page.screenshot({path:folder+'/handoff-error.png'})
  throw error
 })
 assert.equal(await page.getAttribute('#take-status','data-job'),render.id)
 await page.waitForSelector('[data-ed="mode:Videos"] em:has-text("1")',{timeout:3000})
 await page.waitForSelector('[data-scene-video] svg.play')
 assert.equal(await page.locator('#logArea div:has-text("Uploaded privately")').count(),1)
 assert.equal(await page.getAttribute('#take-status a','href'),'/v1/media/'+render.workspace+'/'+render.project_id+'/'+render.id+'/download')
 await page.screenshot({path:folder+'/extension-ready.png'})
 await page.click('#take-status [data-act=takePlay]')
 await page.waitForSelector('#review-video[src]')
 assert.equal(await page.getAttribute('#review-video','src'),'/v1/media/'+render.workspace+'/'+render.project_id+'/'+render.id+'/movie')
 await page.click('#project-review [aria-label="Close review"]')
 await page.waitForURL(/\/edit$/)
 await ready()
 await page.click('#take-status [data-act=takeEdit]')
 await page.waitForSelector('#cut-render:enabled',{timeout:30000})
 await page.waitForSelector('#cut-save:has-text("Saved in workspace")')
 await page.click('#assembly .close')
 await page.waitForSelector('#take-status [data-act=takePlay]')
 assert.ok(await page.isVisible('[data-ed="ext:disconnect"]'),await page.innerText('.tabAuthor'))
 await page.click('#take-status [data-act=takeDismiss]')
 await page.waitForSelector('#take-status',{state:'hidden'})
 console.log('Return to original scenario and edit this take',folder)
 const link=origin+'/v1/media/'+render.workspace+'/'+render.project_id+'/'+render.id+'/download'
 const finished=await page.request.get(link)
 assert.equal(finished.status(),200)
 const renderedPath=resolve(folder,'rendered.mp4')
 await writeFile(renderedPath,await finished.body())
 const details=JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-show_format','-of','json',renderedPath]))
 assert.equal(details.streams[0].r_frame_rate,'30/1')
 assert.ok(Math.abs(Number(details.format.duration)-Number(probe.format.duration))<0.1)
 // The green/blue test page has no red artwork. Check both downloadable copies.
 function checkLogo(path){
  const size=288*108*3
  const pixels=execFileSync('ffmpeg',['-v','error','-i',path,'-vf','crop=288:108:iw-ow:ih-oh','-fps_mode','passthrough','-enc_time_base','1:1000000','-f','rawvideo','-pix_fmt','rgb24','-'],{maxBuffer:64*1024*1024})
  assert.ok(pixels.length>=size)
  for(let n=0;n<pixels.length;n+=size){
   const corner=pixels.subarray(n,n+size)
   assert.ok(corner.some((r,i)=>i%3===0&&r>150&&r-corner[i+1]>70&&r-corner[i+2]>70),'Logo missing at frame '+n/size)
  }
 }
 // The highlight must survive both tab capture and the hosted composition.
 function checkDropdown(file){
  const rgb=execFileSync('ffmpeg',['-v','error','-i',file,'-vf','fps=10,scale=480:270','-f','rawvideo','-pix_fmt','rgb24','-'],{maxBuffer:64*1024*1024})
  let visible=0
  const size=480*270*3
  for(let f=0;f<rgb.length;f+=size){
   let blue=0
   for(let i=f;i<f+size;i+=3){
    if(Math.abs(rgb[i]-34)<22&&Math.abs(rgb[i+1]-95)<22&&Math.abs(rgb[i+2]-201)<22)blue++
   }
   if(blue>=120)visible++
  }
  assert.ok(visible>=3,'Expected the dropdown highlight in the downloaded video, got '+visible+' samples.')
 }
 checkDropdown(moviePath)
 checkDropdown(renderedPath)
 checkLogo(moviePath)
 checkLogo(renderedPath)
 console.log('Rendered private MP4',renderedPath)
 // A successful download alone doesn't exercise the review player.
 const player=await browser.newPage()
 const reviewUrl=origin+'/studio#'+render.workspace+'/'+render.project_id+'/review/'+render.id
 async function verifyPlayer(legacy=false){
  const video=player.locator('#review-video')
  await video.waitFor({state:'visible',timeout:10000})
  assert.equal(player.url(),reviewUrl.replace('/studio#','/workspace#'))
  const moments=player.locator('#project-review .moments')
  if(legacy)assert.ok(await moments.isHidden())
  else{
   assert.equal(await moments.locator('button.scene-jump').count(),1)
   assert.equal(await moments.locator('button.step-jump').count(),4)
   const reportFile=player.waitForEvent('download')
   await player.click('#take-report')
   const {tabTiming}=JSON.parse(await readFile(await (await reportFile).path(),'utf8'))
   const times=tabTiming[0].steps
   assert.deepEqual(times.map(s=>s.action),['pause',steps[1].action,'select',steps[3].action])
   assert.ok(times.every((s,i)=>Object.keys(s).length===2&&(!i||s.at>=times[i-1].at)))
   await moments.locator('button.step-jump').last().click()
   await player.waitForFunction(ms=>{
    const v=document.querySelector('#review-video')
    return !v.seeking&&Math.abs(v.currentTime-ms/1000)<0.04
   },times.at(-1).at,{timeout:5000})
   await video.evaluate(v=>{v.currentTime=0})
  }
  await video.evaluate(async v=>{v.muted=true;await v.play()})
  await player.waitForFunction(()=>document.querySelector('#review-video').currentTime>0.1)
  await video.evaluate(v=>{v.currentTime=v.duration/2})
  await player.waitForFunction(()=>{
   const v=document.querySelector('#review-video')
   return !v.seeking&&v.currentTime>=v.duration/2&&v.readyState>=2
  })
 }
 await player.goto(reviewUrl)
 await verifyPlayer()
 await player.click('#take-edit')
 await player.waitForSelector('#cut-render:enabled',{timeout:30000})
 await player.waitForSelector('#cut-save:has-text("Saved in workspace")')
 await player.click('#assembly .close')
 console.log('Extension recording opens as a verified editable source in Workspace.')
 await player.goto(origin+'/workspace')
 await player.click('nav [data-act="nav:Recordings"]')
 await player.waitForSelector('#bar:has-text("Recordings")')
 await player.locator('button[data-act="play:'+render.id+'"]:has-text("Play")').click()
 await verifyPlayer()
 await player.waitForSelector('#audience-label:has-text("Private")')
 await player.goBack()
 await player.waitForSelector('#project-review',{state:'detached'})
 await player.fill('#query','No such video')
 await player.waitForSelector('.films .empty')
 await player.fill('#query','')
 await player.selectOption('[data-filter=status]','Public')
 await player.waitForSelector('.films .empty')
 await player.selectOption('[data-filter=status]','Private')
 await player.waitForSelector('.films article')
 await player.setViewportSize({width:390,height:844})
 await player.goto(reviewUrl.replace('/studio#','/workspace#'))
 await verifyPlayer()
 assert.ok(await player.locator('#project-review').evaluate(p=>p.scrollWidth<=p.clientWidth+1))
 await player.keyboard.press('Escape')
 await player.waitForSelector('#project-review',{state:'detached'})
 await player.waitForURL(origin+'/workspace')
 await player.route('**/jobs/'+render.id+'/report',async route=>{
  const response=await route.fetch(),report=await response.json()
  delete report.tabTiming
  await route.fulfill({response,json:report})
 })
 await player.goto(reviewUrl)
 await verifyPlayer(true)
 await player.close()
 console.log('Extension render plays and seeks from its review link and the Recordings list.')
 await review.close()
 await page.bringToFront()
 await play('video',5)
 await checkPrivate()
 await press('Stop and discard video')
 await result('Video discarded')
 assert.equal(await capturing(),false)
 assert.ok(!reviewTab())
 await page.bringToFront()
 await edit('mode:Script')
 // Exercise the local-only fallback on browsers without H.264 recording.
 const webmOnly=await browser.addInitScript(()=>{
  if(location.protocol==='chrome-extension:'){
   const test=MediaRecorder.isTypeSupported.bind(MediaRecorder)
   MediaRecorder.isTypeSupported=mime=>mime.startsWith('video/webm')&&test(mime)
  }
 })
 const offline=JSON.parse(json)
 offline.scenes[0].steps=[{action:'pause',duration:2800}]
 await page.fill('#json',JSON.stringify(offline))
 await edit('mode:Editor')
 await play('video',1)
 await result('Video ready')
 const only=reviewTab()
 await only.waitForSelector('video:visible')
 assert.ok(await only.locator('#cloud').isHidden())
 const localFile=only.waitForEvent('download')
 await only.click('#download')
 const saved=await localFile
 assert.match(saved.suggestedFilename(),/\.webm$/)
 const savedPath=await saved.path()
 checkLogo(savedPath)
 const vp=JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-of','json',savedPath]))
 assert.equal(vp.streams[0].codec_name,'vp9')
 // Static tab, 2.8 s scripted hold plus the player's 850 ms closing beat.
 const stamps=execFileSync('ffprobe',['-v','error','-select_streams','v:0','-show_entries','packet=pts_time',
  '-of','csv=p=0',savedPath],{encoding:'utf8'}).trim().split(/\r?\n/).map(Number)
 assert.ok(stamps.at(-1)-stamps[0]>=3.35,'The last static hold was cut short')
 console.log('Verified VP9 WebM watermark across all frames.')
 await only.close()
 await webmOnly.dispose()
 await page.bringToFront()
 await edit('mode:Script')
 await page.fill('#json',json)
 await edit('mode:Editor')
 await edit('ext:disconnect')
 await edit('run')
 await page.waitForSelector('.tabAuthor:has-text("approve the test")')
 await press('Link for playback or video')
 await play('run',6)
 await page.waitForSelector('.tabAuthor [role=status]:has-text("Step 1 · Wait · Running")')
 assert.equal(await page.locator('.tabProgress progress').evaluate(p=>p.value===0&&p.max===6),true)
 await press('Stop playback')
 await result('Playback stopped')
 assert.equal(await site.inputValue('#name'),'')
 await page.bringToFront()
 await edit('mode:Script')
 const draft=JSON.parse(json)
 draft.scenes=[{name:'Start',steps:[
  {action:'assert',by:'heading',value:'Store'},
  {action:'type',by:'label',value:'Name',input:'Second take'},
  {action:'select',by:'testId',value:'color',input:'Blue'}
 ]},{name:'End',steps:[
  {action:'hover',by:'link',value:'Next page'},
  {action:'click',by:'button',value:'Favorite'},
  {action:'assert',by:'text',value:'Clicked'},
  {action:'click',by:'link',value:'Leave site'}
 ]}]
 await page.fill('#json',JSON.stringify(draft))
 await play('run',7)
 await result('Step 7 · Links and forms')
 assert.equal(site.url(),'https://shop.example/')
 assert.equal(await site.inputValue('#name'),'Second take')
 assert.equal(await site.inputValue('select'),'Blue')
 assert.equal(await site.innerText('#favorite'),'Clicked')
 await press('Record more actions')
 await page.waitForSelector('.tabAuthor:has-text("Capturing actions in your tab")')
 await site.route('https://other.example/**',r=>r.fulfill({contentType:'text/html',body:example}))
 await site.goto('https://other.example/')
 await page.waitForSelector('.tabAuthor:has-text("Review captured steps")')
 await site.click('#favorite')
 await edit('ext:discard')
 await page.waitForSelector('[data-ed=capture]')
 await page.bringToFront()
 page.once('dialog',dialog=>dialog.accept())
 await act('nav:Scenarios')
 await act('import')
 videoDraft.name='Imported walkthrough'
 videoDraft.scenes[0].steps.shift()
 await page.setInputFiles('#prompt input[type=file]',{name:'demo.itsademo.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(videoDraft))})
 await submit()
 await page.waitForSelector('.editTop:has-text("Imported walkthrough")')
 await page.waitForSelector('[data-ed=video]:has-text("Record video")')
 await site.goto('https://shop.example/')
 await edit('video')
 await page.waitForSelector('#prompt [name=destination]')
 assert.equal(await page.inputValue('#prompt [name=destination]:checked'),'local')
 await submit()
 await page.waitForSelector('.tabAuthor:has-text("approve the recording")')
 await press('Link for playback or video')
 await reviewPlan('video',4,false)
 await result('cancelled')
 assert.ok(!reviewTab())
 await play('video',4)
 await checkPrivate()
 assert.equal(await capturing(),false)
 assert.ok(!reviewTab())
 await press('Continue after sign-in')
 await result('Video ready')
 await reviewTab().close()
 await page.bringToFront()
 if(pairing){
  await checkPreapproval()
  await edit('ext:disconnect')
 }
 else{
  assert.ok(await worker.evaluate(async()=>!!(await chrome.storage.session.get('link')).link))
  await page.reload()
  await page.waitForSelector('.editTop')
  assert.equal(await worker.evaluate(async()=>!!(await chrome.storage.session.get('link')).link),false)
  console.log('Reloading the Workspace document ended the browser link.')
 }
 if(pairing){
  const mobile=phone.contexts()[0].pages()[0]
  await mobile.bringToFront()
  await mobile.waitForSelector('.deviceRow:has-text("Cancel request")',{state:'detached',timeout:12000})
  await mobile.click('[data-act="screen"]')
  const portrait=resolve(folder,'screen.mov')
  execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','color=c=blue:s=1080x2340:r=30:d=1',
   '-f','lavfi','-i','sine=duration=1','-c:v','libx264','-preset','ultrafast','-c:a','aac',portrait])
  await mobile.selectOption('#prompt [name=scenario]',{label:'Check store'})
  await mobile.setInputFiles('#prompt [name=movie]',portrait)
  await mobile.check('#prompt [name=approve]')
  await mobile.screenshot({path:'platform/.local/screen-phone.png'})
  await mobile.click('#prompt button.primary')
  await mobile.waitForSelector('#bar:has-text("Production queue")')
  let job
  for(let i=0;i<120;i++){
   job=(await db.db.query('SELECT id,state,share_id,workspace,project_id FROM jobs WHERE id<>$1 AND project_id=$2 ORDER BY ordinal DESC LIMIT 1',[render.id,render.project_id])).rows[0]
   if(['completed','interrupted','failed'].includes(job?.state))break
   await wait(500)
  }
  assert.equal(job?.state,'completed')
  await mobile.waitForSelector('#take-status [data-act=takeEdit]')
  assert.equal(await mobile.getAttribute('#take-status','data-job'),job.id)
  assert.equal(await mobile.locator('.activityRow [data-act="cut:'+job.id+'"]').count(),0)
  await mobile.screenshot({path:folder+'/portrait-ready.png'})
  assert.equal(job.share_id,null)
  const video=await mobile.request.get(origin+'/v1/media/'+job.workspace+'/'+job.project_id+'/'+job.id+'/download')
  assert.equal(video.status(),200)
  const mp4=resolve(folder,'phone.mp4')
  await writeFile(mp4,await video.body())
  const {streams}=JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-of','json',mp4]))
  assert.equal(streams.length,1)
  assert.equal(streams[0].height,1920)
  assert.ok(Math.abs(streams[0].width/1920-1080/2340)<.001)
  checkLogo(mp4)
  console.log('Private portrait screen upload, orientation, watermark and audio removal passed.')
  await act('nav:Devices')
  await page.click('button[data-act^="device:revoke:"]')
  await submit()
  await page.waitForSelector('[data-act="device:pair"]')
  assert.equal((await db.db.query('SELECT count(*)::int n FROM browser_devices')).rows[0].n,0)
 }
 if(process.argv.includes('--live')){
  // A public sample form, with only GETs allowed. Never press Submit.
  await site.route('https://httpbin.org/**',r=>r.request().method()==='GET'?r.continue():r.abort())
  draft.url='https://httpbin.org/forms/post'
  draft.scenes=[{name:'Try the form',line:'Start with the customer name.',steps:[
   {action:'type',by:'css',value:'input[name=custname]',input:'Studio example'},
   {action:'focus',by:'css',value:'input[name=custname]'},
   {action:'pause',duration:900}
  ]},{name:'Choose a size',line:'Select a small pizza and verify the choice.',steps:[
   {action:'click',by:'css',value:'input[type=radio][value=small]'},
   {action:'assert',by:'css',value:'input[type=radio]:checked'},
   {action:'highlight',by:'css',value:'input[type=radio]:checked'},
   {action:'wide'},
   {action:'pause',duration:800}
  ]}]
  await page.bringToFront()
  await edit('mode:Script')
  await page.fill('#json',JSON.stringify(draft))
  await edit('mode:Editor')
  await edit('save')
  await page.waitForSelector('#saved:has-text("v2")')
  await edit('ext:start')
  await page.waitForSelector('.tabAuthor:has-text("Choose a tab")')
  const response=await site.goto(draft.url,{timeout:25000})
  assert.ok(response.ok())
  await press('Link for playback or video')
  await play('one',1)
  await result('complete through step 1')
  assert.equal(await site.inputValue('input[name=custname]'),'Studio example')
  await play('video',8)
  await result('Video ready')
  const live=reviewTab()
  await live.waitForFunction(()=>document.querySelector('video').readyState>=2,null,{timeout:8000})
  const downloaded=live.waitForEvent('download',{timeout:5000})
  await live.click('#download')
  const video=await downloaded
  assert.match(video.suggestedFilename(),/\.mp4$/)
  await video.saveAs(resolve(folder,'HTTPBin.mp4'))
  console.log('Public form MP4',resolve(folder,'HTTPBin.mp4'))
  await live.check('#consent')
  for(const name of ['embedded','zoom','highlights','captions'])await live.check('[name='+name+']')
  await live.click('#send')
  await live.waitForSelector('#progress:has-text("Submitted")',{timeout:12000})
  for(let i=0;i<180;i++){
   render=(await db.db.query('SELECT id,workspace,project_id,state FROM jobs ORDER BY ordinal DESC LIMIT 1')).rows[0]
   if(['completed','interrupted','failed'].includes(render.state))break
   await wait(500)
  }
  assert.equal(render.state,'completed')
  const output=await page.request.get(origin+'/v1/media/'+render.workspace+'/'+render.project_id+'/'+render.id+'/download')
  assert.equal(output.status(),200)
  await writeFile(resolve(folder,'HTTPBin-Studio.mp4'),await output.body())
  await live.close()
  assert.ok(await site.isChecked('input[value=small]'))
  assert.equal(site.url(),draft.url)
  await edit('ext:disconnect')
  console.log('Live extension single step and full video passed on the unsubmitted HTTPBin sample form.')
 }
 assert.deepEqual(errors,[])
 assert.equal(requests,0)
 console.log('Capture, review, save, single, range and full tab playback, approval, cancellation, private fields and origin isolation passed. No cloud starts.')
}finally{
 await phone?.close()
 await browser?.close()
 await server?.close()
 await db.close()
 await container?.deleteIfExists()
}
