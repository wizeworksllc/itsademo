import test from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { copyFile,mkdtemp,rm,writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { hashFile } from '../src/evidence.js'
import { forma } from './forma.mjs'
import { createContainer,renderImage,createRecorder,recordImage } from './docker-render.mjs'

const exec=promisify(execFile)
const docker=async(...args)=>(await exec('docker',args,{windowsHide:true,timeout:15000})).stdout.trim()
const inspect=async id=>JSON.parse(await docker('container','inspect',id))[0]
async function removed(id) {
  for (let i=0;i<20;i++) {
    if (!await docker('ps','-aq','--filter','id='+id)) return
    await sleep(200)
  }
  assert.fail('Disposable container was left behind.')
}

async function limits(container,role) {
  const {Config,Mounts,HostConfig:h}=await inspect(container.id)
  assert.equal(Config.User,'1000:1000')
  assert.deepEqual(Mounts,[])
  assert.equal(h.NetworkMode,'none')
  assert.equal(h.ReadonlyRootfs,true)
  assert.equal(h.Privileged,false)
  assert.ok(h.AutoRemove && h.Init)
  assert.deepEqual(h.CapDrop,['ALL'])
  assert.ok(h.SecurityOpt.includes('no-new-privileges'))
  assert.equal(h.LogConfig.Type,'none')
  assert.equal(h.NanoCpus,2_000_000_000)
  assert.equal(h.Memory,3*1024**3)
  assert.equal(h.MemorySwap,h.Memory)
  assert.equal(h.PidsLimit,256)
  assert.match(h.Tmpfs['/tmp'],/noexec,nosuid,nodev,size=2g/)
  assert.ok(Config.Env.every(v=>/^(PATH|HOME|NODE_VERSION|YARN_VERSION|NODE_ENV)=/.test(v) ||
    (role==='record' && v==='PLAYWRIGHT_BROWSERS_PATH=/opt/browsers')))
  assert.equal(Config.Labels['app.itsademo.role'],role)
}

test('cancelling an offline Forma recording after browser launch removes the container',async()=>{
  const folder=await mkdtemp(join(tmpdir(),'itsademo-browser-'))
  const container=await createRecorder(await recordImage())
  try {
    await limits(container,'record')
    const controller=new AbortController()
    const request={port:4175,revision:forma('http://127.0.0.1:4175').id}
    const scenes=[]
    let renderer
    const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(30000)])
    await assert.rejects(container.run(folder,request,signal,scene=>{
      scenes.push(scene)
      if (scene===1) renderer=docker('exec',container.id,'node','-e',`
        const fs=require('node:fs')
        for(const pid of fs.readdirSync('/proc').filter(name=>/^\\d+$/.test(name))) {
          try {
            const args=fs.readFileSync('/proc/'+pid+'/cmdline','utf8').split('\\0')
            if (args.join(' ').includes('--type=renderer') && !args.join(' ').includes('--no-sandbox')) {
              const status=fs.readFileSync('/proc/'+pid+'/status','utf8')
              console.log(status.split('\\n').filter(line=>/^(NSpid|Seccomp_filters):/.test(line)).join('\\n'))
            }
          } catch {}
        }
      `).finally(()=>controller.abort())
    }),{name:'AbortError'})
    assert.deepEqual(scenes,[0,1])
    const status=await renderer
    assert.match(status,/NSpid:\s+\d+\s+\d+/)
    assert.match(status,/Seccomp_filters:\s+[2-9]/)
    await removed(container.id)
  } finally {
    await container.remove()
    await rm(folder,{recursive:true,force:true})
  }
})

test('isolated video inspection runs with enforced Docker limits and no mounts',async()=>{
  const container=await createContainer(await renderImage())
  const folder=await mkdtemp(join(tmpdir(),'itsademo-check-'))
  try {
    await limits(container,'render')
    await copyFile('web/public/showcase.mp4',join(folder,'source.mp4'))
    const details=await container.run(folder,'probe',AbortSignal.timeout(30000))
    assert.equal(details.width,1440)
    assert.equal(details.height,810)
    assert.ok(details.frames>0)
    await removed(container.id)
  } finally {
    await container.remove()
    await rm(folder,{recursive:true,force:true})
  }
})

test('cancelling a running export removes that container and its scratch space',async()=>{
  const container=await createContainer(await renderImage())
  const folder=await mkdtemp(join(tmpdir(),'itsademo-stop-'))
  const controller=new AbortController()
  let finished
  try {
    const source='web/public/showcase.mp4',sha256=await hashFile(source)
    const clip={take:sha256,sha256,finishedAt:new Date().toISOString(),title:'Demo',first:0,last:89,mute:true}
    await copyFile(source,join(folder,sha256+'.mp4'))
    await writeFile(join(folder,'assembly.json'),JSON.stringify(Array(8).fill(clip)))
    finished=assert.rejects(container.run(folder,'export',controller.signal),{name:'AbortError'})
    finished.catch(()=>{})
    for (let i=0;i<40;i++) {
      if ((await inspect(container.id)).State.Running) break
      await sleep(100)
    }
    assert.ok((await inspect(container.id)).State.Running)
    await sleep(500)
    controller.abort()
    await finished
    await removed(container.id)
  } finally {
    controller.abort()
    await container.remove()
    await finished?.catch(()=>{})
    await rm(folder,{recursive:true,force:true})
  }
})
