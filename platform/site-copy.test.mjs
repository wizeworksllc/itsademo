import test from 'node:test'
import assert from 'node:assert/strict'
import { Readable } from 'node:stream'
import { randomUUID } from 'node:crypto'
import { capture } from './snapshot.mjs'
import { publicPages,verifyCopy,eligible,maxSiteBytes } from './site-copy.mjs'
import { customRevision } from './custom.mjs'
import { siteFiles } from './record.mjs'
import { accept } from './runner.mjs'
import { blank,step } from '../web/public/model.mjs'

const page='https://demo.example/'
const draft=blank()
draft.url=page
draft.scenes[0].steps=[step('assert','Hello','heading')]
const revision=customRevision(draft)
const good=async()=>['93.184.216.34']
function resource(text,type='text/html',statusCode=200,headers={}) {
  return Object.assign(Readable.from([Buffer.from(text)]),{statusCode,headers:{'content-type':type,...headers}})
}

test('only exact canonical same-origin HTTPS pages and listed resources are accepted',()=>{
  for (const url of ['http://demo.example/','https://u@demo.example/',page+'?code=x',page+'#s',
    'https://localhost/','https://169.254.169.254/','https://[::1]/','https://0x7f000001/',
    'https://demo.example:444/','https://demo.local/','https://demo.internal/'])
    assert.throws(()=>publicPages([url]))
  for (const urls of [[],[page,page],[page,'https://static.example/app.js'],[page,page+'../b']])
    assert.throws(()=>publicPages(urls))
})

test('refuse mixed public and private DNS answers before making a request',async()=>{
  let calls=0
  for (const ip of ['::1','::ffff:127.0.0.1','0.0.0.0','10.1.1.1','127.0.0.1','169.254.169.254',
    '168.63.129.16','100.100.100.200','172.20.0.1','192.168.0.1','198.18.0.1','224.0.0.1'])
    await assert.rejects(capture(revision.id,[page],async()=>[...await good(),ip],async()=>{calls++}))
  assert.equal(calls,0)
})

test('one DNS result pins the HTTPS destination, with no redirects, cookies or oversized downloads',async()=>{
  let resolutions=0
  const calls=[]
  const copy=await capture(revision.id,[page,page+'style.css'],async host=>{
    assert.equal(host,'demo.example.')
    resolutions++
    return good()
  },async options=>{
    calls.push(options.path)
    assert.equal(options.hostname,'93.184.216.34')
    assert.equal(options.servername,'demo.example')
    assert.equal(options.agent,false)
    assert.equal(options.rejectUnauthorized,true)
    assert.deepEqual(options.headers,{Host:'demo.example','Accept-Encoding':'identity'})
    return options.path==='/'?resource('<h1>Hello</h1>'):resource('body{}','text/css')
  })
  assert.equal(resolutions,1)
  assert.deepEqual(calls,['/','/style.css'])
  assert.ok(eligible(copy,revision))
  for (const response of [resource('X','text/html',302,{location:page}),resource('X','text/html',200,{'set-cookie':['x']}),
    resource('X','application/octet-stream'),resource(Buffer.alloc(maxSiteBytes+1))])
    await assert.rejects(capture(revision.id,[page],good,async()=>response))
})

test('the supervisor and offline browser independently reject altered or ineligible copies',async()=>{
  const copy=await capture(revision.id,[page],good,async()=>resource('<h1>Hello</h1>'))
  const snapshot=verifyCopy(copy),workspace=randomUUID()
  const agent={previewPool:true,target:'managed'}
  const job={protocol:2,kind:'record',project:'studio',workspace,id:randomUUID(),target:'managed',profile:false,
    device:null,storage:null,revision:revision.id,snapshot,draft:revision.draft}
  const site={workspace,copy}
  const approve=(job,site)=>accept(job,'http://127.0.0.1:4175',agent,site)
  assert.deepEqual(approve(job,site),revision.draft)
  assert.throws(()=>approve(job))
  assert.throws(()=>approve(job,{...site,workspace:randomUUID()}))
  for (const change of [{snapshot:null},{profile:true},{storage:'local'},{revision:'0'.repeat(64)}])
    assert.throws(()=>approve({...job,...change},site))
  assert.deepEqual(siteFiles({...job,copy}).at(-1),['demo.json',revision.script])
  const changed={...copy,files:[{...copy.files[0],data:Buffer.from('changed').toString('base64')}]}
  assert.throws(()=>siteFiles({...job,copy:changed}))
  assert.throws(()=>approve(job,{workspace,copy:changed}))
  const form=structuredClone(draft)
  form.scenes[0].steps=[step('type','Name','label','input')]
  for (const modified of [form,{...draft,voice:true},{...draft,url:'https://other.example/'}]) {
    const plan=customRevision(modified)
    assert.ok(!eligible({...copy,revision:plan.id},plan))
  }
})
