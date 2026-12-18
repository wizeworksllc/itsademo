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
   for(const name of ['worker.js','studio.js']){
    const file=resolve(extension,name)
    let code=(await readFile(file,'utf8')).replaceAll('http://127.0.0.1:4175',origin)
    const marker="const recorderBuild='"+version+"'"
    assert.ok(code.includes(marker))
    if(kind==='reload'&&name==='worker.js'||kind==='refresh'&&name==='studio.js')
     code=code.replace(marker,"const recorderBuild='0.5.3'")
    if(kind==='legacy'&&name==='studio.js')code=code.replace(',build:recorderBuild','').replace("if(typeof m.probe===","if(false&&typeof m.probe===")
    await writeFile(file,code)
   }
   args.push('--enable-unsafe-extension-debugging')
  }
  const browser=await chromium.launchPersistentContext('',{headless:true,channel:'chromium',chromiumSandbox:true,args,ignoreDefaultArgs:['--disable-extensions'],viewport:{width:1420,height:900}})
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
   if(['ready','absent'].includes(kind)){
    await devices()
    await state(kind)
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
    assert.equal((await info.json()).version,version)
    assert.equal(info.headers()['cache-control'],'no-store')
    await devices()
    await state('ready')
    await p.route(url,r=>r.fulfill({json:{version:'8.10.0'}}))
    await p.click('[data-check]')
    await state('update')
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
    const worker=browser.serviceWorkers()[0]
    await worker.evaluate(()=>setTimeout(()=>chrome.runtime.reload(),50))
    await p.waitForTimeout(1400)
    const root=await browser.browser().newBrowserCDPSession()
    const recorder=(await root.send('Extensions.getExtensions')).extensions.find(e=>e.name===manifest.name)
    await devicesViaMenu()
    await p.click('[data-check]')
    await state('refresh')
    // Some headless builds leave a reloaded unpacked extension disabled.
    // Check that state too, then install a fresh copy in this test profile.
    if(!recorder?.enabled){
     await p.reload()
     await p.waitForSelector('.resume')
     await devicesViaMenu()
     await state('absent')
     const copy=extension+'-restored'
     await cp(extension,copy,{recursive:true})
     await root.send('Extensions.loadUnpacked',{path:copy})
    }
    await p.reload()
    await p.waitForSelector('.resume')
    await devicesViaMenu()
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
 for(const kind of ['ready','reload','refresh','legacy','absent'])await check(kind)
 console.log('Recorder status checks passed',folder)
}finally{
 await server?.close()
 await db.close()
}
