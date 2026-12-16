import test from 'node:test'
import assert from 'node:assert/strict'
import { request } from 'node:http'
import { createServer } from 'node:net'
import { once } from 'node:events'
import { mkdtemp,rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { start } from './dev.mjs'
import { fixture } from './fixtures.mjs'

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
