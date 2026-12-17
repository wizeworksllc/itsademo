import {chromium} from 'playwright'
import {randomUUID} from 'node:crypto'
import {mkdtemp,mkdir} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {start} from './dev.mjs'
import {fixture} from './fixtures.mjs'
import {cacheConfig} from './session-cache.mjs'

const db=await fixture()
let browser,server,page
try{
 await mkdir('platform/.local',{recursive:true})
 const folder=await mkdtemp('platform/.local/desk-')
 const sessionCache=process.argv.includes('--local-cache')?await cacheConfig({},true):undefined
 server=await start({database:db.config,port:0,folder,dockerRecord:true,publicSites:true,projectResources:true,sessionCache})
 const {origin}=server
 browser=await chromium.launch({channel:'chrome',headless:true,chromiumSandbox:true})
 page=await browser.newPage({viewport:{width:1440,height:900}})
 const errors=[]
 page.setDefaultTimeout(5000)
 page.on('pageerror',e=>errors.push(e.message))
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
 await page.click('a[href="/workspace"]')
 await page.waitForSelector('.resume')
 await act('nav:Applications')
 await act('add')
 await page.fill('[name=name]','HTTPBin')
 await page.fill('[name=url]','https://httpbin.org')
 await submit()
 await page.waitForSelector('#detail:has-text("HTTPBin")')
 await act('create')
 await page.fill('[name=title]','Choose a pizza size')
 await submit()

 await page.waitForSelector('.step')
 await page.click('.config summary')
 await page.fill('[data-field=url]','https://httpbin.org/forms/post')
 await edit('mode:Record')
 // Running a step from a closed browser should require just one request.
 await edit('one')
 await submit()
 page.setDefaultTimeout(30000)
 await page.waitForSelector('#web canvas:visible')
 const canvas=page.locator('#web canvas')
 await page.waitForSelector('#logArea:has-text("Step 1 · Wait · Passed")')
 await edit('clear')
 await edit('zoom')
 assert.equal((await canvas.boundingBox()).width,1440)
 await edit('zoom')
 const hit=async(x,y)=>{
  const box=await canvas.boundingBox()
  await canvas.click({position:{x:box.width*x/1440,y:box.height*y/810}})
 }
 async function measure(){
  // Timestamp in the tab, excluding automation and selector polling delays.
  await page.evaluate(()=>{
   window.timings={pick:[],verify:[]}
   let pending
   const start=kind=>{pending={kind,time:performance.now()}}
   document.addEventListener('click',e=>{if(e.target.matches('#web canvas'))start('pick')},true)
   document.addEventListener('submit',e=>{if(e.target.id==='liveAction')start('verify')},true)
   new MutationObserver(records=>{
    if(!pending)return
    const done=pending.kind==='pick'?!document.querySelector('#liveAction').hidden:
     records.some(r=>r.target.id==='logArea')
    if(done){
     window.timings[pending.kind].push(Math.round(performance.now()-pending.time))
     pending=null
    }
   }).observe(document.querySelector('#main'),{subtree:true,attributes:true,childList:true})
  })
  await page.click('.liveTools [data-ed="mode:Visual"]')
  for(let i=0;i<8;i++){
   await page.waitForTimeout((i*137)%400)
   await hit(180,27)
   await page.selectOption('#liveAction [name=method]','assert')
   await page.click('#liveAction button.primary')
   await page.waitForFunction(n=>window.timings.verify.length===n,i+1)
  }
  const timings=await page.evaluate(()=>window.timings)
  for(const [key,values] of Object.entries(timings)){
   assert.equal(values.length,8)
   values.sort((a,b)=>a-b)
   console.log(key,'ms',values.join(', '),'median',(values[3]+values[4])/2)
  }
  assert.equal(await page.locator('#logArea div:has-text("Tried once")').count(),8)
  assert.deepEqual(errors,[])
  await edit('close')
 }
 if(process.argv.includes('--latency'))await measure()
 else await walkthrough()
 async function walkthrough(){
 await page.setViewportSize({width:390,height:844})
 await edit('private')
 await hit(180,27)
 await page.waitForSelector('#liveAction input[type=password]:focus')
 await page.keyboard.type('Private test')
 await page.keyboard.press('Enter')
 await page.waitForSelector('#liveHint:has-text("Text sent")')
 await edit('key:Tab')
 await page.waitForSelector('#liveAction input[type=password]:focus')
 await page.keyboard.press('Escape')
 await edit('private')
 await hit(180,27)
 await page.waitForSelector('#liveAction input[type=text]:focus')
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
 await page.locator('.view').screenshot({path:'platform/.local/live-phone.png'})
 await page.keyboard.press('Escape')
 assert.equal(await page.locator('.step').count(),1)
 await page.setViewportSize({width:1440,height:900})
 await edit('mode:Script')
 assert.ok(!(await page.inputValue('#json')).includes('Private test'))
 await edit('mode:Record')
 await canvas.scrollIntoViewIfNeeded()
 const box=await canvas.boundingBox()
 await page.mouse.move(box.x+box.width*180/1440,box.y+box.height*27/810)
 await page.waitForSelector('#pointerBox:visible')
 await page.evaluate(()=>document.querySelector('#web canvas').addEventListener('wheel',()=>{window.scrolled=true},{once:true}))
 await page.mouse.wheel(0,120)
 await page.waitForFunction(()=>window.scrolled&&document.querySelector('#web canvas').getAttribute('aria-busy')==='false')
 await hit(180,27)
 await page.waitForSelector('#liveAction input:focus')
 assert.equal(await page.locator('#prompt').isVisible(),false)
 await page.keyboard.type('Studio example')
 await page.screenshot({path:'platform/.local/live-entry.png'})
 await page.keyboard.press('Enter')
 await page.waitForSelector('#logArea:has-text("Added step 2")')
 assert.equal(await page.inputValue('[data-field=action]'),'type')
 assert.equal(await page.inputValue('[data-field=input]'),'Studio example')
 await hit(34,177)
 await page.waitForSelector('#liveAction:has-text("Run & add")')
 await page.keyboard.press('Escape')
 await page.waitForSelector('#liveAction',{state:'hidden'})
 assert.equal(await page.locator('.step').count(),2)
 await page.click('.liveTools [data-ed="mode:Visual"]')
 await hit(34,177)
 await page.selectOption('#liveAction [name=method]','assert')
 await page.click('#liveAction button.primary')
 await page.waitForSelector('#logArea:has-text("Tried once")')
 assert.equal(await page.locator('.step').count(),2)
 await page.click('.liveTools [data-ed="mode:Record"]')
 await hit(34,177)
 await page.click('#liveAction button.primary')
 await page.waitForSelector('#logArea:has-text("Added step 3")')
 await edit('mode:Visual')
 const small=await page.inputValue('[data-field=value]')
 await edit('pick')
 await hit(34,215)
 await page.waitForSelector('#logArea:has-text("Updated target")')
 assert.notEqual(await page.inputValue('[data-field=value]'),small)
 assert.match(await page.inputValue('[data-field=value]'),/fieldset:nth-of-type\(1\).*input$/)
 await edit('one')
 await submit()
 await page.waitForSelector('#logArea:has-text("Step 3 · Click · Passed")')
 await edit('choose:1')
 await edit('from')
 await submit()
 await page.waitForFunction(()=>document.querySelector('#logArea').innerText.split('Passed').length===4 && !document.querySelector('#main').inert)
 await edit('all')
 await submit()
 await page.waitForFunction(()=>document.querySelector('#logArea').innerText.split('Passed').length===7)
 await edit('mode:Script')
 const steps=JSON.parse(await page.inputValue('#json')).scenes[0].steps
 assert.equal(steps[1].input,'Studio example')
 assert.equal(steps[2].action,'click')
 await edit('mode:Visual')
 await edit('save')
 await page.waitForSelector('#saved:has-text("v3")')
 await page.screenshot({path:'platform/.local/live-editor.png'})
 await page.fill('[data-field=value]','#nonexistent-test-element')
 await edit('one')
 await submit()
 await page.waitForSelector('#logArea:has-text("Could not run")')
 await edit('close')
 await page.waitForSelector('[data-ed=open]')
 await page.fill('[data-field=value]',steps[2].value)
 await edit('run')
 await page.check('#prompt input[type=checkbox]')
 await submit()
 await page.waitForSelector('#bar:has-text("Production queue")')
 await page.waitForFunction(()=>document.querySelector('#queue .empty'),undefined,{timeout:90000})
 await act('nav:Recordings')
 const link=await page.getAttribute('a[download]','href')
 const response=await page.request.get(origin+link)
 assert.equal(response.status(),200)
 assert.equal((await response.body()).toString('ascii',4,8),'ftyp')
 assert.deepEqual(errors,[])
 console.log('Live HTTPBin capture, cancel, pick, step, range, full preview, save, target failure and MP4 passed.')
 }
} catch(e){
 if(page)console.log(await page.locator('#notice,#logArea,#liveHint,#prompt .error').allTextContents().catch(()=>[]))
 throw e
} finally{
 await browser?.close()
 await server?.close()
 await db.close()
}
