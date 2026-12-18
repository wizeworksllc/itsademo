// Disposable end-to-end handoff. No production login or target app is used.
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {randomUUID} from 'node:crypto'
import {mkdir,mkdtemp} from 'node:fs/promises'
import {chromium} from 'playwright'
import {endpoint} from '../mcp/server.mjs'
import {deviceCommand} from '../src/device.js'
import {browserDevices,browserPulse} from './browser-devices.mjs'
import {sha} from './jobs.mjs'
import {fixture} from './fixtures.mjs'
import {start} from './dev.mjs'

const fixtureDb=await fixture()
const {db}=fixtureDb
const mcp=endpoint('http://127.0.0.1:0')
let server,browser
try{
 await mkdir('platform/.local',{recursive:true})
 const folder=await mkdtemp('platform/.local/dispatch-')
 server=await start({database:fixtureDb.config,folder,port:0,workers:false})
 const {origin}=server
 mcp.listen(0,'127.0.0.1')
 await once(mcp,'listening')
 const project={name:'Check the gallery · 春',url:'https://gallery.example/',scenes:[
   {name:'Open',steps:[{action:'signIn'},{action:'assert',by:'heading',value:'Gallery'},
     {action:'type',by:'label',value:'Search',input:'<img src=x> café'}]}
 ]}
 const response=await fetch('http://127.0.0.1:'+mcp.address().port+'/mcp',{
   method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json, text/event-stream'},
   body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'prepare_browser_recording',arguments:{project}}})
 })
 const {reviewUrl}=(await response.json()).result.structuredContent
 const review=origin+'/workspace'+new URL(reviewUrl).hash
 browser=await chromium.launch({channel:'chromium',headless:true,chromiumSandbox:true})
 const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true})
 page.setDefaultTimeout(8000)
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 page.on('request',r=>{if(r.url().startsWith(project.url))errors.push('Target website opened')})
 const email='demo@example.com',password=randomUUID()
 const created=await page.request.post(origin+'/api/auth/sign-up/email',{headers:{origin},data:{name:'Sam',email,password}})
 assert.ok(created.ok())
 const user=(await db.query('UPDATE "user" SET "emailVerified"=true WHERE email=$1 RETURNING id',[email])).rows[0]
 await page.context().clearCookies()
 await page.goto(review)
 await page.fill('#email',email)
 await page.fill('#password',password)
 await page.click('#enter')
 const prompt=page.locator('#prompt')
 const submit=()=>prompt.locator('button.primary').click()
 await prompt.locator('.reviewSteps').waitFor()
 assert.equal(page.url(),origin+'/workspace')
 assert.equal(await prompt.locator('li').count(),3)
 assert.equal(await prompt.locator('img').count(),0)
 assert.match(await prompt.innerText(),/café/)
 assert.ok(await prompt.evaluate(el=>el.scrollWidth<=el.clientWidth+1))
 await prompt.locator('[data-act=dismiss]').click()
 await page.waitForSelector('.resume')
 assert.equal((await db.query('SELECT id FROM projects WHERE draft IS NOT NULL')).rowCount,0)
 const workspace=await page.inputValue('#space')
 const key=sha(randomUUID())
 const owner={...user,workspace}
 const {id}=await browserDevices(db,owner,'pair',{name:'Demo laptop',hash:sha(key)})
 await page.goto(origin)
 await page.goto(review)
 await prompt.locator('.reviewSteps').waitFor()
 await page.screenshot({path:folder+'/phone.png'})
 await submit()
 await prompt.locator('[name=destination]:checked').waitFor()
 assert.equal(await prompt.locator('[name=destination]:checked').inputValue(),id)
 await page.screenshot({path:folder+'/choose-browser.png'})
 assert.equal((await browserPulse(db,key)).pending,false)
 await submit()
 await page.waitForSelector('.deviceRow:has-text("Cancel request")')
 const [device]=await browserDevices(db,owner,'list',{})
 const {project:scenario,version}=device.request
 assert.equal(version,1)
 assert.equal((await db.query('SELECT name FROM projects WHERE id=$1',[scenario])).rows[0].name,project.name)
 await page.locator('[data-act^="device:cancel:"]').click()
 await page.waitForSelector('[data-act^="device:cancel:"]',{state:'detached'})
 assert.equal((await browserPulse(db,key)).pending,false)
 console.log('MCP review after sign-in, cancellation, mobile device selection and private checkpoint passed.',folder)
 // Exercise the CLI against real endpoints without writing to a developer's credential store.
 const store=new Map(),lines=[]
 const cli=(action,body)=>deviceCommand(action,body,{origin,store,approve:async()=>true,log:s=>lines.push(s)})
 const pairing=cli('pair','Demo CLI')
 const code=await (async()=>{
   for(let i=0;i<80;i++){
     const found=lines.join('\n').match(/Enter ([A-Z]{5}-[A-Z]{5}) /)
     if(found)return found[1]
     await page.waitForTimeout(50)
   }
   throw Error('Pairing code unavailable.')
 })()
 await page.locator('[data-act=pair]').click()
 await prompt.locator('[name=code]').fill(code)
 await submit()
 await prompt.locator('[name=dispatch]').check()
 await submit()
 await prompt.locator('h2:has-text("Finish in the terminal")').waitFor()
 await pairing
 await submit()
 await cli('browsers')
 assert.ok(lines.some(s=>s.includes(id)&&s.includes('available')))
 assert.ok(lines.some(s=>s.includes(scenario+'@1')&&s.includes(project.name)))
 await cli('request',{project:scenario,id,version})
 assert.equal((await browserPulse(db,key)).pending,true)
 await assert.rejects(cli('request',{project:scenario,id,version}),/busy/)
 await page.waitForSelector('[data-act^="device:cancel:"]',{timeout:12000})
 await cli('unpair')
 assert.equal(store.size,0)
 assert.equal((await db.query('SELECT id FROM jobs')).rowCount,0)
 assert.deepEqual(errors,[])
 console.log('CLI grant, browser list, request, duplicate prevention and unpair passed. No target navigation or jobs.')
}finally{
 await browser?.close()
 mcp.close()
 await server?.close()
 await fixtureDb.close()
}
