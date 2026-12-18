import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {mkdir,mkdtemp} from 'node:fs/promises'
import {chromium} from 'playwright'
import {fixture} from './fixtures.mjs'
import {start} from './dev.mjs'

const db=await fixture()
let server,browser
try{
 await mkdir('platform/.local',{recursive:true})
 const folder=await mkdtemp('platform/.local/onboarding-')
 console.log('Local screenshots',folder)
 const messages=[]
 server=await start({database:db.config,folder,port:0,authOptions:{send:async m=>messages.push(m)}})
 const {origin}=server
 const tabTitle='ItsaDemo test '+randomUUID()
 browser=await chromium.launch({channel:'chrome',headless:true,chromiumSandbox:true,
  args:['--auto-select-tab-capture-source-by-title='+tabTitle]})
 const page=await browser.newPage({viewport:{width:1440,height:900}})
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 page.setDefaultTimeout(9000)
 const email='test@example.com',password=randomUUID()
 await page.goto(origin)
 await page.click('#toggle')
 await page.fill('#person','Sam')
 await page.fill('#email',email)
 await page.fill('#password',password)
 await page.click('#enter')
 await page.waitForSelector('#resend:visible')
 const link=messages.at(-1).text.match(/#verify=\S+/)[0]
 await page.goto('about:blank')
 await page.goto(origin+'/'+link)
 await page.click('#enter:has-text("Verify email")')
 await page.waitForSelector('#login-info:has-text("Email confirmed")')
 await page.fill('#email',email)
 await page.fill('#password',password)
 await page.click('#enter')
 await page.waitForURL(origin+'/workspace')
 const act=k=>page.locator('[data-act="'+k+'"]').first().click()
 const submit=()=>page.click('#prompt button.primary')
 const cancel=()=>page.press('#prompt','Escape')
 const wait=s=>page.waitForSelector(s)
 const count=async()=>Number((await db.db.query('SELECT count(*) FROM projects')).rows[0].count)
 const latest=async()=>(await db.db.query('SELECT name,draft FROM projects ORDER BY ordinal DESC LIMIT 1')).rows[0]
 const home=async()=>{
  await act('nav:Home')
  await wait('#bar [data-act=new]')
 }
 await wait('.startPanel')
 assert.doesNotMatch(await page.innerText('#main'),/Continue where you left off/)
 const initial=await page.inputValue('#space')
 for(const width of [1440,1024,390,320]){
  await page.setViewportSize({width,height:width>900?900:844})
  await page.evaluate(()=>document.fonts.ready)
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Overflow at '+width)
  await page.screenshot({path:folder+'/home-'+width+'.png',fullPage:true})
 }
 for(const button of ['startUpload','capture','website','import','blank']){
  await act(button)
  await wait('#prompt[open]')
  assert.ok(await page.locator('#prompt').evaluate(el=>el.scrollWidth<=el.clientWidth+1),'Narrow phone dialog overflow for '+button)
  await cancel()
 }
 await page.setViewportSize({width:1440,height:900})
 await act('startUpload')
 await wait('#prompt [name=title]')
 await cancel()
 await act('import')
 await cancel()
 await act('website')
 await page.fill('#prompt [name=url]','https://name:secret@example.com/')
 await submit()
 await wait('#prompt .error:has-text("credentials")')
 await cancel()
 assert.equal(await count(),1)
 await act('skip')
 await wait('.homeGrid')
 await page.reload()
 await wait('.homeGrid')
 await act('nav:Settings')
 await act('newSpace')
 await page.fill('#prompt [name=name]','Second workspace')
 await Promise.all([page.waitForEvent('load'),submit()])
 await wait('.startPanel')
 await page.click('.example [data-act^="edit:"]')
 await wait('[data-ed=practice]')
 await page.reload()
 await wait('[data-ed=practice]')
 await act('nav:Home')
 await wait('.startPanel')
 await Promise.all([page.waitForEvent('load'),page.selectOption('#space',initial)])
 await wait('.homeGrid')
 await act('new')
 await act('website')
 await page.fill('#prompt [name=url]','example.com/products')
 await submit()
 await wait('.websiteTake')
 assert.equal(await page.locator('#prompt [name=destination]').count(),0)
 await page.screenshot({path:folder+'/manual.png'})
 const {draft}=await latest()
 assert.equal(draft.url,'https://example.com/products')
 assert.equal(draft.scenes[0].steps[0].duration,10000)
 // Simulate a cloud browser becoming available. Do not send a real job.
 let capacity='full'
 const capabilities=async route=>{
  const response=await route.fetch(),json=await response.json()
  json.live={id:'test',origins:['https://example.com']}
  json.runners[0].online=true
  json.recordingQueue={running:1,waiting:0,limit:capacity==='full'?1:5}
  json.cloudUsage={available:capacity==='quota'?0:3,limit:3}
  json.storageFull=capacity==='storage'
  await route.fulfill({response,json})
 }
 await page.route('**/v1/workspace',capabilities)
 await page.click('[data-retry]')
 await wait('.websiteTake:has-text("queue is full")')
 capacity='quota'
 await page.click('[data-retry]')
 await wait('.websiteTake:has-text("used the available cloud starts")')
 capacity='ready'
 await page.click('[data-retry]')
 await wait('#prompt [name=start]')
 assert.equal(await page.inputValue('#prompt [name=visibility]'),'private')
 await page.selectOption('#prompt [name=start]','private')
 await wait('#prompt button.primary:has-text("Open private browser")')
 await page.screenshot({path:folder+'/cloud.png'})
 await page.click('#use-device')
 await wait('.websiteTake')
 await page.click('[data-retry]')
 await wait('#prompt button.primary:has-text("Start recording")')
 assert.equal(await count(),3)
 await page.setViewportSize({width:360,height:750})
 await page.evaluate(()=>{navigator.mediaDevices.getDisplayMedia=undefined})
 await page.click('#use-device')
 await wait('.websiteTake:has-text("device’s screen recorder")')
 assert.equal(await page.locator('[data-share]').count(),0)
 assert.ok(await page.locator('#prompt').evaluate(el=>el.scrollWidth<=el.clientWidth+1))
 await page.screenshot({path:folder+'/phone.png'})
 await page.click('[data-file]')
 await wait('#prompt [name=movie]')
 assert.equal(await page.inputValue('#prompt [name=scenario]'),page.url().split('/').at(-2))
 await cancel()
 capacity='storage'
 await page.click('[data-ed=video]')
 await wait('#question:has-text("Workspace storage is full")')
 await cancel()
 await page.unroute('**/v1/workspace',capabilities)
 await page.evaluate(()=>{delete navigator.mediaDevices.getDisplayMedia})
 await page.setViewportSize({width:1440,height:900})
 await home()
 await act('new')
 await act('capture')
 await page.fill('#prompt [name=url]','https://example.com/start')
 await page.fill('#prompt [name=title]','Tour')
 await submit()
 await wait('.methodList [data-ed=capture]')
 assert.equal((await latest()).name,'Tour')
 await home()
 await act('new')
 await act('import')
 await page.setInputFiles('#prompt input[type=file]','web/public/forma.itsademo.json')
 await submit()
 await wait('.step:nth-child(6)')
 assert.equal((await db.db.query('SELECT * FROM jobs')).rowCount,0)
 await home()
 await page.reload()
 await wait('.homeGrid:has-text("Continue where you left off")')
 console.log('Welcome, dismissal, workspace isolation, example, direct link, website, capture and import passed')
 await act('new')
 await act('startUpload')
 const clip=folder+'/test.mp4'
 execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','color=c=blue:s=640x360:r=30:d=1','-c:v','libx264',clip])
 await page.fill('#prompt [name=title]','My recording')
 await page.setInputFiles('#prompt [name=movie]',clip)
 assert.equal(await count(),5)
 assert.equal(await page.isChecked('#prompt [name=approve]'),false)
 await page.check('#prompt [name=approve]')
 await submit()
 await wait('#bar:has-text("Production queue")')
 await page.waitForSelector('#take-status [data-act=takeEdit]',{timeout:60000})
 const [job]=(await db.db.query('SELECT j.state,j.share_id,p.name FROM jobs j JOIN projects p ON p.id=j.project_id')).rows
 assert.deepEqual(job,{state:'completed',share_id:null,name:'My recording'})
 const [download]=await Promise.all([page.waitForEvent('download'),page.click('#take-status a[href$="/download"]')])
 await download.saveAs(folder+'/result.mp4')
 execFileSync('ffmpeg',['-v','error','-xerror','-i',folder+'/result.mp4','-f','null','-'])
 assert.deepEqual(errors,[])
 console.log('Approved private upload, render and playable MP4 download passed')
 await home()
 await act('new')
 await act('website')
 await page.fill('#prompt [name=url]','https://example.com/record')
 await page.fill('#prompt [name=title]','Browser take')
 await page.fill('#prompt [name=duration]','3')
 await submit()
 await wait('[data-share]')
 // Never share the host screen. Use a local fixture with a unique title
 // in this isolated browser and a synthetic stream for refusal checks.
 await page.context().route('https://example.com/record',r=>r.fulfill({contentType:'text/html',
  body:`<title>${tabTitle}</title><style>body{background:#0b486b;color:white;font:36px sans-serif;padding:60px}b{display:block;background:#fa3;width:40px;height:40px;animation:move 1s infinite alternate}@keyframes move{to{transform:translateX(300px)}}</style><p>Local recording example</p><b></b>`}))
 const [site]=await Promise.all([page.waitForEvent('popup'),page.click('.websiteTake a')])
 await site.waitForSelector('b')
 await page.bringToFront()
 await page.evaluate(()=>{
  const api=navigator.mediaDevices
  window.originalShare=api.getDisplayMedia.bind(api)
  api.getDisplayMedia=async()=>{throw new DOMException('Cancelled','NotAllowedError')}
 })
 await page.click('[data-share]')
 await wait('[role=status]:has-text("No tab was shared")')
 for(const surface of ['monitor','window','browser']){
  await page.evaluate(surface=>{
   navigator.mediaDevices.getDisplayMedia=async()=>{
    const canvas=document.createElement('canvas')
    canvas.width=640;canvas.height=360
    const stream=canvas.captureStream(30)
    window.track=stream.getVideoTracks()[0]
    track.getSettings=()=>({displaySurface:surface})
    canvas.getContext('2d').fillRect(0,0,640,360)
    return stream
   }
  },surface)
  await page.click('[data-share]')
  if(surface==='browser'){
   await wait('[data-record]:enabled')
   await page.click('[data-record]')
   await page.click('[data-cancel]')
  }else await wait('[role=status]:has-text("Only a browser tab")')
  assert.equal(await page.evaluate(()=>track.readyState),'ended')
 }
 await page.evaluate(()=>{navigator.mediaDevices.getDisplayMedia=window.originalShare})
 await page.reload()
 await page.click('[data-ed=video]')
 await page.click('[data-share]')
 await wait('[data-record]:enabled')
 await page.locator('#prompt').screenshot({path:folder+'/preview.png'})
 await page.click('[data-record]')
 await wait('#question:has-text("Review your recording")')
 await page.waitForFunction(()=>document.querySelector('#prompt video')?.readyState>=2)
 await page.locator('#prompt').screenshot({path:folder+'/review.png'})
 assert.equal((await db.db.query('SELECT id FROM jobs')).rowCount,1)
 assert.equal(await page.isChecked('#prompt [name=approve]'),false)
 await page.check('#prompt [name=approve]')
 await submit()
 await page.waitForSelector('#prompt[open]',{state:'detached'})
 await wait('#bar:has-text("Scenarios")')
 await page.waitForSelector('#take-status [data-act=takeEdit]',{timeout:60000})
 const [take]=(await db.db.query("SELECT j.id,j.state,j.share_id FROM jobs j JOIN projects p ON p.id=j.project_id WHERE p.name='Browser take'")).rows
 assert.equal(take.state,'completed')
 assert.equal(take.share_id,null)
 assert.equal(await page.getAttribute('#take-status','data-job'),take.id)
 const [tabVideo]=await Promise.all([page.waitForEvent('download'),page.click('#take-status a[href$="/download"]')])
 await tabVideo.saveAs(folder+'/tab.mp4')
 const info=JSON.parse(execFileSync('ffprobe',['-v','error','-show_entries','stream=codec_type:format=duration','-of','json',folder+'/tab.mp4']))
 assert.deepEqual(info.streams.map(s=>s.codec_type),['video'])
 assert.ok(Number(info.format.duration)>2&&Number(info.format.duration)<5)
 assert.deepEqual(errors,[])
 console.log('Tab-only sharing, cancellation, local preview, timed tab recording and private MP4 download passed')
}finally{
 await browser?.close()
 await server?.close()
 await db.close()
}
