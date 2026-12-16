import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { mkdtempSync,rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { queue,leaseMs,fixtureRevision,sha } from './jobs.mjs'
import { accept } from './runner.mjs'

const origin='http://127.0.0.1:4175'
const revision=fixtureRevision(origin)
const user={id:'author',workspace:'a',devices:['my-machine']}
const agent={id:'pool-1',workspace:'a',target:'managed'}
const machine={id:'my-machine',workspace:'a',target:'device'}
const request=()=>({revision:revision.id,target:'managed',request:randomUUID()})
function setup(t) {
  const jobs=queue(':memory:')
  t.after(()=>jobs.close())
  jobs.publish('a',revision)
  return jobs
}

test('one request, immutable revision, atomic claim and strict workspace boundaries',t=>{
  const jobs=setup(t)
  const body=request(),job=jobs.submit(user,body)
  assert.equal(jobs.submit(user,body).id,job.id)
  assert.throws(()=>jobs.submit(user,{...body,revision:'missing'}),{status:404})
  assert.throws(()=>jobs.submit(user,{...body,target:'device',device:machine.id}),{status:409})
  assert.throws(()=>jobs.submit(user,{...request(),target:'device',device:'other'}),{status:400})
  assert.deepEqual(jobs.list('b'),[])
  assert.throws(()=>jobs.get('b',job.id),{status:404})
  assert.throws(()=>jobs.cancel({...user,workspace:'b'},job.id),{status:404})
  assert.equal(jobs.claim({...agent,workspace:'b'}),null)
  assert.equal(jobs.claim(machine),null)
  const claim=jobs.claim(agent)
  assert.equal(claim.id,job.id)
  assert.equal(jobs.claim({...agent,id:'another'}),null)
  assert.throws(()=>jobs.progress(machine,claim.id,claim.lease,{state:'recording'}),{status:409})
  assert.throws(()=>jobs.progress(agent,claim.id,'other',{state:'recording'}),{status:409})
  assert.deepEqual(accept(claim,origin,agent),revision.draft)
  assert.throws(()=>accept({...claim,draft:{...claim.draft,url:'https://example.invalid'}},origin,agent))
  assert.throws(()=>accept(claim,origin,machine))
  const next=jobs.submit(user,request())
  assert.equal(jobs.claim(agent),null)
  assert.equal(jobs.cancel(user,next.id).state,'cancelled')
  assert.equal(jobs.claim({...agent,id:'another'}),null)
})

test('queued jobs survive restart, abandoned work is interrupted once and never replayed',t=>{
  const folder=mkdtempSync(join(tmpdir(),'itsademo-jobs-'))
  const path=join(folder,'queue.sqlite')
  let now=1000
  let jobs=queue(path,()=>now)
  t.after(()=>{jobs.close();rmSync(folder,{recursive:true,force:true})})
  jobs.publish('a',revision)
  const body={...request(),target:'device',device:machine.id}
  const job=jobs.submit(user,body)
  jobs.close()
  jobs=queue(path,()=>now)
  assert.equal(jobs.claim(agent),null)
  assert.equal(jobs.claim({...machine,id:'other'}),null)
  const {lease}=jobs.claim(machine)
  now+=leaseMs-500
  jobs.progress(machine,job.id,lease,{state:'recording',scene:0})
  assert.throws(()=>jobs.progress(machine,job.id,lease,{state:'recording',scene:3}),{status:400})
  assert.throws(()=>jobs.progress(machine,job.id,lease,{state:'preparing'}),{status:409})
  now+=600
  assert.equal(jobs.get('a',job.id).state,'recording')
  jobs.close()
  jobs=queue(path,()=>now)
  now+=leaseMs
  assert.equal(jobs.claim(machine),null)
  assert.equal(jobs.submit(user,body).state,'interrupted')
  assert.throws(()=>jobs.progress(machine,job.id,lease,{state:'uploading'}),{status:409})
})

test('a bad checksum or cancellation prevents release of both files',async t=>{
  const jobs=setup(t)
  const job=jobs.submit(user,request())
  const {lease}=jobs.claim(agent)
  const movie=Buffer.from('0000ftyp-video')
  const steps=JSON.parse(revision.script).scenes.flatMap(scene=>scene.steps.map(({action},i)=>
    ({action,status:'done',step:i+1,scene:scene.name})))
  const report={kind:'run',scenario:{sha256:revision.id},status:'complete',finishedAt:new Date().toISOString(),steps,
    output:{bytes:movie.length,seconds:1,sha256:sha(movie)}}
  jobs.progress(agent,job.id,lease,{state:'uploading'})
  await assert.rejects(jobs.finish(agent,job.id,lease,report,Buffer.from('0000ftyp-wrong')),{status:422})
  const incomplete=structuredClone(report)
  incomplete.steps.at(-1).status='failed'
  await assert.rejects(jobs.finish(agent,job.id,lease,incomplete,movie),{status:422})
  assert.throws(()=>jobs.artifact('a',job.id,'movie'),{status:404})
  const pending=jobs.finish(agent,job.id,lease,report,movie)
  assert.equal(jobs.cancel(user,job.id).state,'cancelling')
  await assert.rejects(pending,{status:409})
  assert.equal(jobs.progress(agent,job.id,lease,{state:'cancelled'}).state,'cancelled')
  assert.throws(()=>jobs.artifact('a',job.id,'report'),{status:404})
  assert.throws(()=>jobs.artifact('b',job.id,'movie'),{status:404})
  const next=jobs.submit(user,request())
  const claim=jobs.claim(agent)
  jobs.progress(agent,next.id,claim.lease,{state:'uploading'})
  await jobs.finish(agent,next.id,claim.lease,report,movie)
  assert.deepEqual(jobs.artifact('a',next.id,'movie'),movie)
  assert.throws(()=>jobs.artifact('b',next.id,'movie'),{status:404})
  assert.equal(jobs.cancel(user,next.id).state,'completed')
})
