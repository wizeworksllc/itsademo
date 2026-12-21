// Exercise real extension contexts in disposable profiles. No production
// accounts, browser data, pairings, or live websites are used.
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {cp,mkdir,mkdtemp,readFile,writeFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import {chromium} from 'playwright'
import {fixture} from './fixtures.mjs'
import {start} from './dev.mjs'
import {recorderState} from './recorder-status.mjs'

const manifest=JSON.parse(await readFile('extension/manifest.json','utf8'))
const version=manifest.version
const current={bridge:version,worker:version,installed:version,runtime:version,files:version}
assert.equal(recorderState('0.10.0',{bridge:'0.9.0',worker:'0.9.0',runtime:'0.9.0',installed:'0.9.0'}).kind,'update')
assert.equal(recorderState('0.1.0',current).kind,'ready')
assert.equal(recorderState(version,{...current,worker:undefined}).kind,'reload')
assert.equal(recorderState(null,current).kind,'unknown')
assert.equal(recorderState(version,{...current,files:'1.0.0'}).kind,'reload')
assert.equal(recorderState(version,{...current,disconnected:true}).kind,'refresh')
assert.equal(recorderState('9.0.0',{...current,maintenance:'store'},version).kind,'ready')
assert.equal(recorderState('9.0.0',{...current,maintenance:'folder'},version).kind,'update')
await mkdir('platform/.local',{recursive:true})
const folder=await mkdtemp('platform/.local/recorder-')
const db=await fixture()
let server,auth
try{
 server=await start({database:db.config,port:0,folder,workers:false,renderWorkers:0,authOptions:{send:async()=>{}}})
 const {origin}=server
 const email='recorder@example.com',password=randomUUID()
 async function check(kind){
  const extension=resolve(folder,kind)
  const args=[]
  if(kind!=='absent'){
   await cp('extension',extension,{recursive:true})
   // Hold a real extension review document open without needing a movie port.
   await writeFile(resolve(extension,'review.html'),'<title>Reviewing a recording</title>')
   for(const name of ['worker.js','studio.js']){
    const file=resolve(extension,name)
    let code=(await readFile(file,'utf8')).replaceAll('http://127.0.0.1:4175',origin)
    const marker="const recorderBuild='"+version+"'"
    assert.ok(code.includes(marker))
    if(kind==='reload'&&name==='worker.js'||kind==='refresh'&&name==='studio.js')
     code=code.replace(marker,"const recorderBuild='0.5.3'")
    if(kind==='legacy'&&name==='studio.js')code=code.replace(',build:recorderBuild','').replace("if(typeof m.probe===","if(false&&typeof m.probe===")
    if(kind==='previous'&&name==='studio.js')code=code.replace(',maintenance:active?.maintenance','')
    if(kind==='store'&&name==='worker.js')code=code
     .replace('await chrome.management.getSelf()', "({installType:'normal'})")
     .replace('await chrome.runtime.requestUpdateCheck()', "({status:globalThis.storeResult||'throttled'})")
    await writeFile(file,code)
   }
   args.push('--enable-unsafe-extension-debugging')
  }
  const browser=await chromium.launchPersistentContext('',{headless:kind!=='upgrade',channel:kind==='upgrade'?'chrome':'chromium',chromiumSandbox:true,args,ignoreDefaultArgs:['--disable-extensions'],viewport:{width:1420,height:900}})
  try{
   if(kind!=='absent'){
    // Install into the disposable profile so a real Reload can restart the
    // extension. Command-line-only extensions disappear on reload.
    const root=await browser.browser().newBrowserCDPSession()
    await root.send('Extensions.loadUnpacked',{path:extension})
   }
   const p=await browser.newPage()
   p.setDefaultTimeout(9000)
   const errors=[]
   p.on('pageerror',e=>errors.push(e.message))
   const account=(action,data)=>p.request.post(origin+'/api/auth/'+action,{headers:{origin},data})
   if(!auth){
    assert.ok((await account('sign-up/email',{name:'Recorder test',email,password})).ok())
    await db.db.query('UPDATE "user" SET "emailVerified"=true WHERE email=$1',[email])
    assert.ok((await account('sign-in/email',{email,password})).ok())
    auth=await browser.cookies(origin)
   }else await browser.addCookies(auth)
   await p.goto(origin+'/workspace')
   await p.waitForSelector('.resume')
   const state=k=>p.waitForSelector('#recorder-notice[data-state="'+k+'"]').catch(async e=>{
    console.log('Expected',k,'saw',await notice.textContent(),'workers',browser.serviceWorkers().length,errors)
    throw e
   })
   const devices=()=>p.click('nav [data-act="nav:Devices"]')
   const notice=p.locator('#recorder-notice')
   if(kind==='upgrade'){
    await devices()
    await state('ready')
    const next='8.10.0'
    await p.route(origin+'/recorder-version.json',r=>r.fulfill({json:{version:next}}))
    await p.click('[data-check]')
    await state('update')
    // Stand in for the user extracting the next ZIP into the same folder.
    for(const file of ['studio.js','worker.js','manifest.json']){
     const path=resolve(extension,file)
     await writeFile(path,(await readFile(path,'utf8')).replaceAll(version,next))
    }
    await p.click('[data-check]')
    await notice.locator('[data-recorder-action=reload]').click()
    await state('refresh')
    const root=await browser.browser().newBrowserCDPSession()
    const recorder=(await root.send('Extensions.getExtensions')).extensions.find(e=>e.name===manifest.name)
    await Promise.all([p.waitForEvent('load'),notice.locator('[data-refresh-workspace]').click()])
    if(!recorder?.enabled){
     // Chrome can disable debug-loaded extensions on restart in a fresh
     // profile. Verify recovery guidance and test the new build separately.
     await state('missing')
     assert.match(await notice.innerText(),/Developer mode/)
     console.log('Chrome disabled the test install. Recovery guidance verified.')
     const copy=extension+'-updated'
     await cp(extension,copy,{recursive:true})
     await root.send('Extensions.loadUnpacked',{path:copy})
     await Promise.all([p.waitForEvent('load'),notice.locator('[data-refresh-workspace]').click()])
    }
    await state('ready')
    assert.ok((await notice.innerText()).includes(next))
    assert.equal(await browser.serviceWorkers()[0].evaluate(()=>chrome.runtime.getManifest().version),next)
   }else if(kind==='store'){
    await devices()
    await state('ready')
    await p.route(origin+'/recorder-version.json',r=>r.fulfill({json:{version:'8.10.0'}}))
    await p.click('[data-check]')
    await state('update')
    const update=notice.locator('[data-recorder-action=update]')
    await update.click()
    await notice.locator('output:has-text("limiting")').waitFor()
    const worker=browser.serviceWorkers()[0]
    await worker.evaluate(()=>globalThis.storeResult='no_update')
    await update.click()
    await notice.locator('output:has-text("offered")').waitFor()
    await worker.evaluate(()=>globalThis.storeResult='update_available')
    await update.click()
    await state('refresh')
   }else if(kind==='previous'){
    await devices()
    await state('ready')
    await p.route(origin+'/recorder-version.json',r=>r.fulfill({json:{version:'8.10.0'}}))
    await p.click('[data-check]')
    await state('update')
    assert.equal(await notice.locator('[data-recorder-action]').count(),0)
    await notice.locator('summary').click()
    assert.match(await notice.innerText(),/Manage extensions/)
   }else if(['ready','absent'].includes(kind)){
    await devices()
    await state(kind)
    if(kind==='absent'){
     const setup=p.locator('.deviceInstall')
     await setup.locator(':scope > summary').press('Enter')
     const store=setup.getByRole('link',{name:'Chrome Web Store'})
     await store.waitFor()
     assert.equal(await store.getAttribute('href'),'https://chromewebstore.google.com/detail/itsademo-scenario-recorde/adecapgjeajpakfdlnjbjdplccabehbl')
     assert.doesNotMatch(await setup.innerText(),/Load unpacked/)
     await setup.locator('details summary').press('Enter')
     assert.match(await setup.innerText(),/Load unpacked/)
    }
    await p.click('nav [data-act="nav:Home"]')
    await p.waitForSelector('.resume')
    assert.ok(await notice.isHidden())
   }else{
    await state(kind)
    await p.click('[data-dismiss]')
    assert.ok(await notice.isHidden())
    await devices()
    await state(kind)
   }
   if(kind==='ready'){
    const url=origin+'/recorder-version.json'
    const info=await p.request.get(url)
    const release=await info.json()
    assert.equal(release.version,version)
    const storeState=v=>recorderState(release.version,{bridge:v,worker:v,runtime:v,installed:v,files:v,maintenance:'store'},release.storeVersion)
    assert.equal(storeState('0.5.6').kind,'update')
    assert.equal(storeState('0.5.6').release,'0.7.1')
    assert.equal(storeState('0.6.0').kind,'update')
    assert.equal(storeState('0.6.1').kind,'update')
    assert.equal(storeState('0.6.2').kind,'update')
    assert.equal(storeState('0.7.0').kind,'update')
    assert.equal(storeState('0.7.1').kind,'ready')
    assert.equal(info.headers()['cache-control'],'no-store')
    await devices()
    await state('ready')
    const worker=browser.serviceWorkers()[0]
    const reload=notice.locator('[data-recorder-action=reload]')
    await reload.waitFor()
    // A page script can't trigger a restart by clicking on the user's behalf.
    await reload.evaluate(button=>button.click())
    await p.waitForTimeout(450)
    assert.equal(await worker.evaluate(()=>chrome.runtime.getManifest().version),version)
    await worker.evaluate(()=>chrome.storage.session.set({link:{state:'paused',id:'test'}}))
    await reload.click()
    await notice.locator('output:has-text("disconnect")').waitFor()
    assert.equal(await worker.evaluate(async()=>(await chrome.storage.session.get('link')).link.state),'paused')
    await worker.evaluate(()=>chrome.storage.session.remove('link'))
    const review=await browser.newPage()
    await review.goto(new URL('review.html#'+randomUUID(),worker.url()).href)
    await p.bringToFront()
    await reload.click()
    await notice.locator('output:has-text("review tab")').waitFor()
    await review.close()
    await p.route(url,r=>r.fulfill({json:{version:'8.10.0'}}))
    await p.click('[data-check]')
    await state('update')
    await reload.waitFor()
    await p.click('nav [data-act="nav:Home"]')
    await p.click('.resume [data-act^="edit:"]')
    await p.waitForSelector('.editTop')
    assert.ok((await notice.innerText()).includes(version))
    await notice.locator('summary').click()
    await p.screenshot({path:folder+'/update.png'})
    await p.setViewportSize({width:390,height:844})
    assert.ok(await notice.evaluate(el=>el.scrollWidth<=el.clientWidth+1))
    await p.screenshot({path:folder+'/phone.png'})
    await p.unroute(url)
    await p.click('[data-check]')
    await notice.waitFor({state:'hidden'})
    assert.ok(await p.isVisible('.editTop'))
    await devicesViaMenu()
    await state('ready')
    await reload.click()
    await state('refresh')
    const root=await browser.browser().newBrowserCDPSession()
    const recorder=(await root.send('Extensions.getExtensions')).extensions.find(e=>e.name===manifest.name)
    await Promise.all([p.waitForEvent('load'),notice.locator('[data-refresh-workspace]').click()])
    await p.waitForSelector('.deviceNote')
    // Some headless builds leave a reloaded unpacked extension disabled.
    // Check that state too, then install a fresh copy in this test profile.
    if(!recorder?.enabled){
     await state('missing')
     const copy=extension+'-restored'
     await cp(extension,copy,{recursive:true})
     await root.send('Extensions.loadUnpacked',{path:copy})
     await p.reload()
     await p.waitForSelector('.deviceNote')
    }
    await state('ready')
   }
   async function devicesViaMenu(){
    await p.click('#bar .mobile')
    await devices()
    await p.waitForSelector('.deviceNote')
   }
   assert.deepEqual(errors,[])
   console.log(kind,'passed')
  }finally{await browser.close()}
 }
 if(process.argv.includes('--chrome-upgrade'))await check('upgrade')
 else for(const kind of ['ready','store','reload','refresh','previous','legacy','absent'])await check(kind)
 console.log('Recorder status checks passed',folder)
}finally{
 await server?.close()
 await db.close()
}
