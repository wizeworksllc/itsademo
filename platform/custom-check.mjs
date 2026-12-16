import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { mkdir,mkdtemp,readFile,readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { start } from './dev.mjs'
import { fixture } from './fixtures.mjs'
import { devices } from './devices.mjs'
import { listen } from './runner.mjs'
import { sha } from './jobs.mjs'
import { blank,step } from '../web/public/model.mjs'
import { starter } from '../web/public/brand-kit.mjs'

await mkdir('./platform/.local',{recursive:true})
const folder=await mkdtemp('./platform/.local/custom-')
console.log(folder)
const messages=[],errors=[],events=[]
const isolated=await fixture()
const server=await start({database:isolated.config,folder,port:0,workers:false,renderWorkers:1,authOptions:{send:async m=>messages.push(m)}})
const {origin}=server
let hits=0,escaped=0
const other=createServer((req,res)=>{escaped++;res.end('other')})
const site=createServer((req,res)=>{
  if (req.url==='/redirect') {
    res.writeHead(302,{Location:'http://127.0.0.1:'+other.address().port+'/other'})
    return res.end()
  }
  if (req.url==='/') hits++
  res.writeHead(200,{'Content-Type':'text/html'})
  res.end('<h1>Gallery</h1><button onclick="document.querySelector(\'h1\').textContent=\'Welcome\'">Open</button>')
})
const stop=new AbortController()
let browser,runner
try {
  for (const host of [other,site]) {
    host.listen(0,'127.0.0.1')
    await once(host,'listening')
  }
  browser=await chromium.launch({channel:'chrome',headless:true,chromiumSandbox:true})
  const page=await browser.newPage({viewport:{width:390,height:844}})
  page.setDefaultTimeout(16000)
  page.on('pageerror',e=>errors.push(e.message))
  const post=(path,data={},scope={})=>page.request.post(origin+path,{data,headers:{origin,
    'X-Itsademo':'preview',...scope}})
  const login={email:'custom@example.com',password:randomUUID()}
  assert.ok((await post('/api/auth/sign-up/email',{...login,name:'Device tester'})).ok())
  assert.ok((await post('/api/auth/verify-email',{token:messages.at(-1).text.match(/#verify=(\S+)/)[1]})).ok())
  assert.ok((await post('/api/auth/sign-in/email',login)).ok())
  const ws=await (await post('/v1/workspace')).json()
  const links=devices(isolated.db)
  const token=sha(randomUUID()),user={workspace:ws.active.id,id:ws.account.id}
  const {code,poll}=await links.start('Test computer')
  const {id}=await links.review(user,code)
  await links.decide(user,id,true)
  await links.activate(poll,user.workspace,sha(token))
  const agent=await links.authenticate(token,true)
  const draft=blank()
  draft.name='Custom gallery'
  draft.url='http://127.0.0.1:'+site.address().port+'/'
  draft.highlights=false
  draft.scenes[0].steps=[step('click','Open'),step('assert','Welcome','heading'),step('highlight','Welcome','heading')]
  const headers={'X-Workspace':user.workspace,'X-Project':ws.selected.id}
  if (process.argv.includes('--brand')) {
    const logo='data:image/png;base64,'+(await readFile('images/logo-mark.png')).toString('base64')
    const kit={...starter,name:'Custom demo',logo,intro:false,ending:false}
    const response=await post('/v1/brands/save',{version:0,kit},headers)
    assert.equal(response.status(),200)
    const [{id,name}]=(await response.json()).brands
    draft.brand={name,id}
  }
  const created=await (await post('/v1/projects/create',{draft},headers)).json()
  headers['X-Project']=created.project
  const home=async()=> (await post('/v1/workspace',{},headers)).json()
  const {revision}=await home()
  const submit=data=>post('/v1/jobs',{revision,request:randomUUID(),...data},headers)
  assert.equal((await submit({target:'managed'})).status(),400)
  assert.equal((await submit({target:'device',device:id,profile:true,storage:'local'})).status(),400)
  assert.equal((await submit({target:'device',device:id})).status(),400)
  const pending=Promise.withResolvers()
  let decision='wait'
  runner=listen({origin,agent,token,folder:join(folder,'only-here'),log:message=>events.push(message),
    approveTake:async(job,signal)=>{
      if (decision==='wait') {
        pending.resolve()
        await once(signal,'abort')
        return false
      }
      return decision==='accept'
    }},stop.signal)
  await page.goto(origin)
  await page.selectOption('#projects',created.project)
  await page.waitForSelector('#permissions:visible')
  assert.ok(!await page.isVisible('#cloud'))
  assert.equal(await page.inputValue('#storage'),'local')
  assert.equal(await page.inputValue('#session-mode'),'fresh')
  await page.check('[value=device]')
  await page.screenshot({path:join(folder,'permissions.png'),fullPage:true})
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  async function request(state) {
    await page.click('#record')
    await page.waitForSelector('article:first-child[data-state='+state+'], article:first-child[data-state=failed]',{timeout:50000})
    assert.equal(await page.locator('article').first().getAttribute('data-state'),state,events.join('\n'))
  }
  await request('awaiting')
  await pending.promise
  assert.equal(hits,0)
  await page.locator('article').first().getByText('Cancel').click()
  await page.waitForSelector('[data-state=cancelled]')
  decision='decline'
  await request('declined')
  assert.equal(hits,0)
  decision='accept'
  await request('saved')
  const local=(await home()).jobs[0]
  const [take]=await readdir(join(folder,'only-here'))
  const dir=join(folder,'only-here',take)
  const evidence=JSON.parse(await readFile(join(dir,'movie.run.json'),'utf8'))
  assert.equal(evidence.output.sha256,sha(await readFile(join(dir,'movie.mp4'))))
  assert.equal(evidence.scenario.sha256,revision)
  if (draft.brand) assert.equal(evidence.settings.brand,draft.brand.name)
  assert.equal((await isolated.db.query('SELECT * FROM recording_files')).rowCount,0)
  assert.equal((await post('/v1/jobs/'+local.id+'/report',{},headers)).status(),404)
  const library=async()=> (await post('/v1/assembly/library',{},headers)).json()
  assert.deepEqual((await library()).sources,[])
  assert.ok(await page.isVisible('#assemble'))
  await page.selectOption('#storage','workspace')
  await request('completed')
  const shared=(await home()).jobs[0]
  assert.equal(shared.storage,'workspace')
  assert.equal((await (await post('/v1/jobs/'+shared.id+'/report',{},headers)).json()).scenario.sha256,revision)
  await page.locator('article').first().getByText('Review').click()
  await page.waitForFunction(()=>document.querySelector('video').readyState>=2)
  await page.click('#review .close')
  assert.equal(hits,2)
  draft.url+='redirect'
  assert.ok((await post('/v1/projects/update',{draft,version:1},headers)).ok())
  await page.waitForFunction(()=>!document.querySelector('[value=device]').checked)
  await page.check('[value=device]')
  await request('failed')
  assert.equal(escaped,0)
  assert.deepEqual((await library()).sources.map(source=>source.id),[shared.id])
  await page.click('#assemble')
  await page.click('#cut-add')
  await page.waitForSelector('#cut-render:enabled')
  await page.click('[data-card=opening]')
  assert.equal(await page.inputValue('#cut-headline'),draft.name)
  await page.waitForFunction(()=>document.querySelector('#cut-save').textContent==='Saved in workspace')
  assert.equal((await library()).plan.clips[0].card,'opening')
  if (draft.brand) assert.equal((await library()).plan.clips[0].brand,draft.brand.id)
  await page.click('#seq-play')
  await page.waitForFunction(()=>document.querySelector('#seq-movie').readyState>=2)
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  await page.screenshot({path:join(folder,'phone-assembly.png')})
  console.log('Only the uploaded take was available for the mobile assembly and opening card preview.')
  assert.deepEqual(errors,[])
  console.log('Custom recording approval, cancellation, local-only files, uploaded playback and redirect blocking passed.')
} finally {
  stop.abort()
  await runner
  await browser?.close()
  site.close()
  other.close()
  await server.close()
  await isolated.close()
}
