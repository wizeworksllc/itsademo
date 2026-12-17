import {chromium} from 'playwright'
import {randomUUID} from 'node:crypto'
import {mkdtemp,mkdir} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {start} from './dev.mjs'
import {fixture} from './fixtures.mjs'

const db=await fixture()
let browser,server
try{
 await mkdir('platform/.local',{recursive:true})
 const folder=await mkdtemp('platform/.local/desk-')
 server=await start({database:db.config,port:0,folder})
 const {origin}=server
 browser=await chromium.launch({channel:'chrome',headless:true,chromiumSandbox:true})
 const page=await browser.newPage({viewport:{width:1440,height:900}})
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
 await page.fill('[name=name]','Store')
 await page.fill('[name=url]','https://shop.example')
 await submit()
 await page.waitForSelector('#detail:has-text("Store")')
 await act('create')
 await page.fill('[name=title]','Check store')
 await submit()
 await page.waitForSelector('.step')
 await page.fill('[data-field=duration]','500')
 await edit('mode:Script')
 assert.equal(JSON.parse(await page.inputValue('#json')).scenes[0].steps[0].duration,500)
 await edit('save')
 await page.waitForSelector('#saved:has-text("v2")')
 await edit('versions')
 await page.waitForSelector('[data-act="restore:1"]')
 await act('restore:1')
 assert.equal(await page.inputValue('[data-field=duration]'),'1400')
 await edit('save')
 await page.waitForSelector('#saved:has-text("v3")')
 await act('nav:Scenarios')
 await page.fill('#query','Create a project')
 await page.click('#detail button:has-text("Edit scenario")')
 await edit('all')
 await page.waitForFunction(()=>document.querySelectorAll('#logArea>div').length===11,undefined,{timeout:16000})
 await page.waitForSelector('main:not([inert])')
 assert.equal(await page.locator('#logArea .icon').count(),11)
 assert.equal(await page.locator('#logArea').getByText(/unavailable/).count(),0)
 await edit('run')
 await submit()
 await page.waitForSelector('#bar:has-text("Production queue")')
 await page.waitForFunction(()=>document.querySelector('#queue .empty'),undefined,{timeout:90000})
 await act('nav:Recordings')
 const href=await page.getAttribute('a[download]','href')
 assert.equal((await page.request.get(origin+href)).status(),200)
 const anon=await browser.newPage()
 assert.equal((await anon.request.get(origin+href)).status(),401)
 // Make the test store look live without contacting it or submitting a job.
 let submitted=0
 await page.route('**/v1/jobs',r=>{submitted++;return r.abort()})
 await page.route('**/v1/workspace',async r=>{
  const response=await r.fetch(),json=await response.json()
  json.live={id:'test',origins:['https://shop.example']}
  json.plan={inputs:2,steps:3,site:json.live.origins[0]}
  json.runners[0].online=true
  return r.fulfill({response,json})
 })
 await page.goto(origin)
 await page.waitForSelector('#record:enabled')
 let asked=false
 page.once('dialog',dialog=>{
  asked=dialog.message().startsWith('Run live actions on https://shop.example?')
  return dialog.dismiss()
 })
 await page.click('#record')
 assert.ok(asked)
 assert.equal(submitted,0)
 assert.deepEqual(errors,[])
 console.log('Sign-in, applications, draft persistence, restore, sample rehearsal, queue, MP4 download and access checks passed.')
}finally{
 await browser?.close()
 await server?.close()
 await db.close()
}
