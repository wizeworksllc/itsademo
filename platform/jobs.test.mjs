import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { mkdtempSync,rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { queue,leaseMs,fixtureRevision,sha } from './jobs.mjs'
import { accept } from './runner.mjs'
import { localMedia,mediaStore,blobMedia,objectKey } from './media.mjs'
import { DatabaseSync } from 'node:sqlite'

const origin='http://127.0.0.1:4175'
const revision=fixtureRevision(origin)
const user={id:'author',workspace:'a',devices:['my-machine']}
const agent={id:'pool-1',workspace:'a',target:'managed'}
const machine={id:'my-machine',workspace:'a',target:'device'}
const request=()=>({revision:revision.id,target:'managed',request:randomUUID()})
function setup(t,media) {
  const jobs=queue(':memory:',Date.now,media)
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

function files() {
  const movie=Buffer.from('0000ftyp-video')
  const steps=JSON.parse(revision.script).scenes.flatMap(scene=>scene.steps.map(({action},i)=>
    ({action,status:'done',step:i+1,scene:scene.name})))
  const report={kind:'run',scenario:{sha256:revision.id},status:'complete',finishedAt:new Date().toISOString(),steps,
    output:{bytes:movie.length,seconds:1,sha256:sha(movie)}}
  return {report,movie}
}
test('a bad checksum or cancellation prevents release of both files',async t=>{
  const folder=mkdtempSync(join(tmpdir(),'itsademo-media-'))
  t.after(()=>rmSync(folder,{recursive:true,force:true}))
  const jobs=setup(t,localMedia(folder))
  const job=jobs.submit(user,request())
  const {lease}=jobs.claim(agent)
  const {movie,report}=files()
  jobs.progress(agent,job.id,lease,{state:'uploading'})
  await assert.rejects(jobs.finish(agent,job.id,lease,report,Buffer.from('0000ftyp-wrong')),{status:422})
  const incomplete=structuredClone(report)
  incomplete.steps.at(-1).status='failed'
  await assert.rejects(jobs.finish(agent,job.id,lease,incomplete,movie),{status:422})
  await assert.rejects(jobs.artifact('a',job.id,'movie'),{status:404})
  const pending=jobs.finish(agent,job.id,lease,report,movie)
  assert.equal(jobs.cancel(user,job.id).state,'cancelling')
  await assert.rejects(pending,{status:409})
  assert.equal(jobs.progress(agent,job.id,lease,{state:'cancelled'}).state,'cancelled')
  await assert.rejects(jobs.artifact('a',job.id,'report'),{status:404})
  await assert.rejects(jobs.artifact('b',job.id,'movie'),{status:404})
  const next=jobs.submit(user,request())
  const claim=jobs.claim(agent)
  jobs.progress(agent,next.id,claim.lease,{state:'uploading'})
  await jobs.finish(agent,next.id,claim.lease,report,movie)
  assert.deepEqual(await jobs.artifact('a',next.id,'movie'),movie)
  await assert.rejects(jobs.artifact('b',next.id,'movie'),{status:404})
  assert.equal(jobs.cancel(user,next.id).state,'completed')
})

test('private storage fails closed on invalid configuration or public access',async()=>{
  await assert.rejects(mediaStore('.', {ITSADEMO_MEDIA_BACKEND:'other'}),/Unknown/)
  await assert.rejects(mediaStore('.', {ITSADEMO_MEDIA_BACKEND:'azure',AZURE_STORAGE_ACCOUNT:'https://example.invalid'}),/account name/)
  await assert.rejects(mediaStore('.', {ITSADEMO_MEDIA_BACKEND:'azure',ITSADEMO_MEDIA_CONTAINER:'a/b'}),/container name/)
  await assert.rejects(blobMedia({getProperties:async()=>({blobPublicAccess:'blob'})}),/private container/)
  assert.throws(()=>objectKey({workspace:'../escape',job:'id',id:'abc'},'movie'))
})

test('failed uploads, lost leases and cancellations never publish orphaned files',async t=>{
  const objects=new Map()
  let failure='report',now=1000
  const media={
    id:'test',
    async put(ref,kind,bytes) {
      if (kind==='report' && failure==='report') throw Error('Upload failed')
      objects.set(objectKey(ref,kind),bytes)
      if (kind==='report' && failure==='cancel') jobs.cancel(user,ref.job)
      if (kind==='report' && failure==='expire') now+=leaseMs
    },
    async remove(ref,kind) {
      if (failure==='report') throw Error('Storage unavailable')
      objects.delete(objectKey(ref,kind))
    }
  }
  const jobs=queue(':memory:',()=>now,media)
  t.after(()=>jobs.close())
  jobs.publish(user.workspace,revision)
  const {report,movie}=files()
  for (failure of ['report','cancel','expire']) {
    const {id}=jobs.submit(user,request())
    const {lease}=jobs.claim(agent)
    jobs.progress(agent,id,lease,{state:'uploading'})
    await assert.rejects(jobs.finish(agent,id,lease,report,movie),{status:failure==='report'?503:409})
    await assert.rejects(jobs.artifact('a',id,'movie'),{status:404})
    await assert.rejects(jobs.artifact('a',id,'report'),{status:404})
    if (failure==='report') {
      assert.equal(objects.size,1)
      jobs.progress(agent,id,lease,{state:'failed'})
      failure='recovered'
      await jobs.cleanup()
    } else if (failure==='cancel') jobs.progress(agent,id,lease,{state:'cancelled'})
    else assert.equal(jobs.get('a',id).state,'interrupted')
    assert.equal(objects.size,0)
  }
})

test('only the winning upload survives restart, verified downloads and legacy SQLite reads',async t=>{
  const folder=mkdtempSync(join(tmpdir(),'itsademo-objects-'))
  const path=join(folder,'queue.sqlite'),store=localMedia(join(folder,'media'))
  let jobs=queue(path,Date.now,store)
  t.after(()=>{jobs.close();rmSync(folder,{recursive:true,force:true})})
  jobs.publish(user.workspace,revision)
  const {id}=jobs.submit(user,request()),{lease}=jobs.claim(agent)
  const {report,movie}=files()
  jobs.progress(agent,id,lease,{state:'uploading'})
  const outcomes=await Promise.allSettled([1,2].map(()=>jobs.finish(agent,id,lease,report,movie)))
  assert.equal(outcomes.filter(o=>o.status==='fulfilled').length,1)
  jobs.close()
  jobs=queue(path,Date.now,store)
  await jobs.cleanup()
  assert.deepEqual(await jobs.artifact('a',id,'movie'),movie)
  assert.deepEqual(JSON.parse(await jobs.artifact('a',id,'report')),report)
  assert.ok(!JSON.stringify(jobs.get('a',id)).includes('media_id'))
  const db=new DatabaseSync(path)
  try {
    assert.equal(db.prepare('SELECT count(*) AS n FROM recording_files').get().n,1)
    const row=db.prepare('SELECT movie,report FROM jobs WHERE id=?').get(id)
    assert.equal(row.movie,null)
    assert.equal(row.report,null)
    const read=store.get
    store.get=async(...args)=>{
      const bytes=await read(...args)
      bytes[0]^=1
      return bytes
    }
    for (const kind of ['movie','report']) await assert.rejects(jobs.artifact('a',id,kind),{status:503})
    db.prepare('UPDATE jobs SET media_id=NULL,movie=?,report=? WHERE id=?').run(movie,JSON.stringify(report),id)
    assert.deepEqual(await jobs.artifact('a',id,'movie'),movie)
    assert.deepEqual(JSON.parse(await jobs.artifact('a',id,'report')),report)
  } finally {db.close()}
})
