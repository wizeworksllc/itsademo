import test from 'node:test'
import assert from 'node:assert/strict'
import { request } from 'node:http'
import { createServer } from 'node:net'
import { once } from 'node:events'
import { mkdtemp,rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { start,recordingTrial } from './dev.mjs'
import { sha } from './jobs.mjs'
import { fixture } from './fixtures.mjs'
import { workerSettings } from './record-worker.mjs'

test('external recording requires a separate credential and a trusted API origin',async()=>{
  const token=randomBytes(32).toString('hex')
  const config=origin=>workerSettings({ITSADEMO_API_ORIGIN:origin,ITSADEMO_RUNNER_TOKEN:token})
  for (const origin of ['http://studio.example','https://studio.example/path','https://name@studio.example','file:///tmp',''])
    assert.throws(()=>config(origin))
  assert.equal(config('https://studio.example').origin,'https://studio.example')
  assert.throws(()=>workerSettings({ITSADEMO_API_ORIGIN:'https://studio.example',ITSADEMO_RUNNER_TOKEN:'short'}))
  const options={runnerToken:token,workers:false,publicSites:true,projectResources:true}
  await assert.rejects(start({...options,renderToken:token}),/separate/)
  await assert.rejects(start({...options,runnerToken:''}),/credential/)
  await assert.rejects(start({...options,workers:true}),/without local workers/)
})

async function freePort() {
  const server=createServer().listen(0,'127.0.0.1')
  await once(server,'listening')
  const {port}=server.address()
  await new Promise(resolve=>server.close(resolve))
  return port
}

// Raw requests, because fetch cannot set the Host header.
function call(port,{method='GET',path='/',host,headers={},body}={}) {
  return new Promise((resolve,reject)=>{
    const req=request({host:'127.0.0.1',port,method,path,headers:{Host:host,...headers}},res=>{
      res.resume()
      res.on('end',()=>resolve(res.statusCode))
    })
    req.on('error',reject)
    req.end(body)
  })
}

test('hosted mode serves the public host and limits the internal host to workers',async t=>{
  // Close the API before the fixture drops its database.
  const {config,close}=await fixture()
  const folder=await mkdtemp(join(tmpdir(),'itsademo-hosted-'))
  t.after(async()=>{
    await app?.close()
    await close()
    await rm(folder,{recursive:true,force:true})
  })
  let app
  const renderToken=randomBytes(32).toString('hex'),port=await freePort()
  const publicOrigin='https://app.itsademo.test',internalHost='app.itsademo.svc.cluster.local'
  app=await start({port,publicOrigin,internalHost,clientIpHeader:'x-client-ip',folder,
    workers:false,renderToken,database:config})
  assert.equal(app.origin,publicOrigin)

  // Probes arrive with the pod IP as host.
  assert.equal(await call(port,{path:'/healthz',host:'10.244.0.9:4175'}),204)
  assert.equal(await call(port,{path:'/',host:'app.itsademo.test'}),200)
  assert.equal(await call(port,{path:'/',host:'127.0.0.1:'+port}),403)
  assert.equal(await call(port,{path:'/',host:internalHost}),403)
  assert.equal(await call(port,{path:'/v1/runner/backlog',host:internalHost}),403)

  const claim={method:'POST',path:'/v1/render/claim',body:'{}',
    headers:{Authorization:'Bearer '+renderToken,'Content-Type':'application/json','Content-Length':'2'}}
  assert.equal(await call(port,{...claim,host:internalHost}),200)
  assert.equal(await call(port,{...claim,host:'app.itsademo.test'}),200)
  assert.equal(await call(port,{...claim,host:'evil.example'}),403)
  assert.equal(await call(port,{...claim,host:internalHost,
    headers:{...claim.headers,Authorization:'Bearer '+'0'.repeat(64)}}),403)

  // Sign-in stays on the public origin even when a worker host is used.
  const signIn={method:'POST',path:'/api/auth/sign-in/email',body:'{}',
    headers:{Origin:publicOrigin,'Content-Type':'application/json','Content-Length':'2'}}
  assert.equal(await call(port,{...signIn,host:internalHost}),403)
  assert.notEqual(await call(port,{...signIn,host:'app.itsademo.test'}),403)
})

test('recording trials require a workspace, short expiry and exclusive credential',async()=>{
  const key=randomBytes(32).toString('hex'),workspace='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
  const expires=Date.now()+60000,runnerTrial=[workspace,expires,sha(key)].join(':')
  assert.deepEqual(recordingTrial(runnerTrial),{workspace,expires,fingerprint:sha(key)})
  for (const bad of ['',key,'*:'+expires+':'+sha(key),workspace+':'+(expires+3600000)+':'+sha(key)])
    assert.throws(()=>recordingTrial(bad),/Invalid recording trial/)
  await assert.rejects(start({runnerTrial,runnerToken:key}),/trial or a full pool/)
  await assert.rejects(start({runnerTrial,renderToken:key}),/separate/)
})

test('scaler and recorder reject render credentials, cookies and browser origins',async t=>{
  const {config,close}=await fixture()
  const folder=await mkdtemp(join(tmpdir(),'itsademo-external-'))
  let app
  t.after(async()=>{
    await app?.close()
    await close()
    await rm(folder,{recursive:true,force:true})
  })
  const renderToken=randomBytes(32).toString('hex'),runnerToken=randomBytes(32).toString('hex')
  const port=await freePort(),host='studio.example'
  app=await start({port,publicOrigin:'https://'+host,folder,workers:false,renderToken,runnerToken,
    publicSites:true,projectResources:true,database:config})
  const valid={Authorization:'Bearer '+runnerToken}
  const backlog={host,path:'/v1/runner/backlog'}
  const claim={host,path:'/v1/runner/claim',method:'POST',body:'{}'}
  const send=(headers,path=claim.path)=>call(port,{...claim,path,headers:{...headers,'Content-Type':'application/json'}})
  const scoped={...valid,'X-Recording-Workspace':'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'}
  async function trialRoutes(headers,status) {
    assert.equal(await call(port,{host,path:'/v1/runner/trial/backlog',headers}),status)
    assert.equal(await send(headers,'/v1/runner/trial/claim'),status)
  }
  await trialRoutes(scoped,403)
  for (const headers of [{},{Authorization:'Bearer '+renderToken},{...valid,Cookie:'a=b'},{...valid,Origin:app.origin}]) {
    assert.equal(await call(port,{...backlog,headers}),403)
    assert.equal(await send(headers),403)
  }
  assert.equal(await call(port,{...backlog,headers:valid}),200)
  assert.equal(await send(valid),200)
  assert.equal(await send(valid,'/v1/render/claim'),403)
  assert.equal(await send(valid,'/v1/runner/'+'a'.repeat(36)+'/control'),409)
  const trial=async expires=>{
    await app.close()
    const runnerTrial=['aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',expires,sha(runnerToken)].join(':')
    app=await start({port,publicOrigin:'https://'+host,folder,workers:false,renderToken,runnerTrial,
      publicSites:true,projectResources:true,database:config})
  }
  await trial(Date.now()+60000)
  await trialRoutes(scoped,200)
  await trialRoutes(valid,403)
  await trialRoutes({...scoped,'X-Recording-Workspace':'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'},403)
  assert.equal(await call(port,{...backlog,headers:valid}),200)
  assert.equal(await send(valid),200)
  await trial(Date.now()-1000)
  await trialRoutes(scoped,403)
  assert.equal(await call(port,{...backlog,headers:valid}),403)
  assert.equal(await send(valid),403)
})
