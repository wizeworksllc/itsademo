// Production extension bytes and URLs, with the server and sample website
// routed to a disposable local workspace. No personal accounts or uploads.
import {chromium,request} from 'playwright'
import {randomUUID} from 'node:crypto'
import {mkdtemp,readFile,writeFile,mkdir,rm} from 'node:fs/promises'
import {resolve} from 'node:path'
import {setTimeout as wait} from 'node:timers/promises'
import assert from 'node:assert/strict'
import {fixture} from '../platform/fixtures.mjs'
import {start} from '../platform/dev.mjs'
import {out,entries,manifest,filename,hash} from './build.mjs'

const app='https://studio.itsademo.app',home='https://itsademo.app'
const db=await fixture()
await mkdir('platform/.local',{recursive:true})
const folder=await mkdtemp('platform/.local/store-')
const extension=resolve(folder,'recorder')
await mkdir(extension)
for(const [name,data] of entries)await writeFile(resolve(extension,name),data)
let server
try{
 server=await start({database:db.config,port:0,folder,workers:false,renderWorkers:0,authOptions:{send:async()=>{}}})
 for(const channel of ['chrome','msedge']){
  if(process.argv[2]&&process.argv[2]!==channel)continue
  await rm(out+'/'+channel+'.json',{force:true})
  const browser=await chromium.launchPersistentContext('',{channel,headless:true,chromiumSandbox:true,
   viewport:{width:1280,height:800},args:['--enable-unsafe-extension-debugging'],ignoreDefaultArgs:['--disable-extensions']})
  const client=await request.newContext()
  try{await test(browser,client,channel)}
  finally{await client.dispose();await browser.close()}
 }
}finally{
 await server?.close()
 await db.close()
}
async function test(browser,client,channel){
 const {origin}=server
 const root=await browser.browser().newBrowserCDPSession()
 const {id}=await root.send('Extensions.loadUnpacked',{path:extension})
 console.log(channel,browser.browser().version(),'loaded store build',manifest.version)
 const email=channel==='chrome'?'demo@example.com':'team@example.com',password=randomUUID()
 const auth=(action,data)=>client.post(origin+'/api/auth/'+action,{headers:{origin},data})
 assert.ok((await auth('sign-up/email',{name:'Demo Team',email,password})).ok())
 await db.db.query('UPDATE "user" SET "emailVerified"=true WHERE email=$1',[email])
 assert.ok((await auth('sign-in/email',{email,password})).ok())
 const errors=[]
 browser.on('page',tab=>tab.on('pageerror',e=>errors.push(e.message)))
 await browser.route('https://**/*',async r=>{
  const req=r.request(),u=new URL(req.url())
  if(u.origin===home&&u.pathname==='/forma.html')return r.fulfill({path:'web/public/forma.html',contentType:'text/html'})
  if(u.origin===home&&/^\/inter-(500|700)\.woff2$/.test(u.pathname))return r.fulfill({path:'node_modules/@fontsource/inter/files/inter-latin-'+u.pathname.slice(7,10)+'-normal.woff2',contentType:'font/woff2'})
  if(u.origin!==app)return r.abort()
  const headers={origin}
  for(const [k,v] of Object.entries(req.headers()))if(k.startsWith('x-')||k==='content-type'||k==='range')headers[k]=v
  const response=await client.fetch(origin+u.pathname+u.search,{method:req.method(),headers,data:req.postDataBuffer()??undefined,maxRedirects:0})
  if(response.status()>=400)console.log(u.pathname,response.status())
  await r.fulfill({response})
 })
 const page=await browser.newPage()
 page.setDefaultTimeout(10000)
 const act=k=>page.locator('[data-act="'+k+'"]').first().click()
 const edit=k=>page.locator('[data-ed="'+k+'"]').first().click()
 const submit=()=>page.click('#prompt button.primary')
 const shot=async(tab,name)=>{
  await tab.evaluate(()=>document.fonts.ready)
  await tab.screenshot({path:out+'/'+channel+'-'+name+'.png',animations:'disabled'})
 }
 await page.goto(app+'/workspace')
 await page.waitForSelector('.resume')
 await act('nav:Devices')
 await page.waitForSelector('#recorder-notice[data-state=ready]')
 assert.match(await page.innerText('#recorder-notice'),new RegExp(manifest.version))
 await act('nav:Applications')
 await act('add')
 await page.fill('[name=name]','Forma Projects')
 await page.fill('[name=url]',home)
 await submit()
 await page.waitForSelector('#detail:has-text("Forma Projects")')
 await act('create')
 await page.fill('[name=title]','Create a project in Forma')
 await submit()
 await page.waitForSelector('.step')
 await act('collapse')
 await edit('capture')
 await page.waitForSelector('.tabAuthor:has-text("Choose Capture actions")')
 await edit('log')
 const site=await browser.newPage()
 await site.goto(home+'/forma.html')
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
  await evaluate('setTimeout(()=>Array.from(document.querySelectorAll("button")).find(el=>el.textContent==='+JSON.stringify(label)+').click(),10)')
  for(let n=0;n<40;n++){
   await wait(65)
   if(!(await targets('page')).some(t=>t.targetId===popup.targetId))return
  }
  throw Error('Popup remained open. '+await evaluate('document.body.innerText'))
 }

 await press('Capture actions')
 await page.waitForSelector('.tabAuthor:has-text("Capturing actions")')
 await site.click('.title button')
 await site.fill('input[name=project]','Sample draft')
 await site.press('input[name=project]','Tab')
 await site.click('dialog button')
 await site.waitForSelector('article:has-text("Sample draft")')
 await press('Finish in Workspace')
 await page.waitForSelector('[data-ed="ext:insert"]')
 assert.ok(!(await page.content()).includes('Sample draft'))
 await page.fill('[data-test-text]','Spring collection')
 await page.locator('[data-test-text]').blur()
 await shot(page,'02-review-steps')
 await edit('ext:insert')
 await page.waitForSelector('.step:nth-child(4)')
 await edit('mode:Script')
 const draft=JSON.parse(await page.inputValue('#json'))
 const steps=draft.scenes[0].steps
 assert.deepEqual(steps.map(s=>s.action),['pause','click','type','click'])
 await edit('save')
 await page.waitForSelector('#saved:has-text("Saved")')
 await edit('mode:Editor')
 await page.waitForSelector('#notice:empty',{state:'attached'})
 await shot(page,'01-linked-tab')
 await edit('ext:disconnect')
 await act('nav:Scenarios')
 await act('import')
 await page.setInputFiles('#prompt input[type=file]','web/public/forma.itsademo.json')
 await submit()
 await page.waitForSelector('.step:nth-child(6)')
 await site.reload()
 await edit('video')
 await page.waitForSelector('#prompt [name=destination]')
 assert.equal(await page.inputValue('#prompt [name=destination]:checked'),'local')
 await submit()
 await page.waitForSelector('.tabAuthor:has-text("approve the recording")')
 await press('Link for playback or video')
 await page.waitForSelector('#playbackApproval[open]')
 assert.equal(await page.locator('#playbackApproval li').count(),6)
 assert.equal(await page.isChecked('#automaticUpload'),false)
 await shot(page,'03-approve')
 await page.click('#playbackApproval button.primary')
 await page.waitForSelector('.tabAuthor [role=status]:has-text("Video ready")',{timeout:30000}).catch(async err=>{
  console.log(await page.locator('.tabAuthor').innerText(),errors);throw err
 })
 assert.ok(await site.isVisible('article:has-text("Spring collection")'))
 const review=browser.pages().find(t=>t.url().startsWith('chrome-extension://'+id+'/review.html'))
 await review.waitForFunction(()=>document.querySelector('video')?.readyState>=2)
 await review.bringToFront()
 await review.evaluate(()=>document.querySelector('video').play())
 await review.waitForFunction(()=>{const v=document.querySelector('video');return v.currentTime>0.65&&v.readyState>=2})
 await review.evaluate(()=>document.querySelector('video').pause())
 await wait(250)
 await shot(review,'04-video')
 await review.evaluate(()=>document.querySelector('video').play())
 await review.waitForFunction(()=>document.querySelector('video').ended)
 await shot(review,'05-finished')
 const [download]=await Promise.all([review.waitForEvent('download'),review.click('#download')])
 assert.equal(await download.failure(),null)
 assert.ok((await readFile(await download.path())).length>1000)
 assert.deepEqual(errors,[])
 const sha256=hash(await readFile(out+'/'+filename(channel==='chrome'?'chrome':'edge')))
 await writeFile(out+'/'+channel+'.json',JSON.stringify({browser:browser.browser().version(),sha256,version:manifest.version}))
 console.log(channel,'capture, text omission, approval, playback, review and download passed')
}
