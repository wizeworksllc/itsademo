import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { EventEmitter } from 'node:events'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { superviseRecorder,recordingSlots } from './recording-supervisor.mjs'
import { join } from 'node:path'
import { mkdtempSync,readFileSync,rmSync,writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { queue,leaseMs,fixtureRevision,sha,blockSize,cloudStartLimit } from './jobs.mjs'
import { accept,sampleRequest,uploadRecording } from './runner.mjs'
import { sampleFiles } from './record.mjs'
import { forma,presentation } from './forma.mjs'
import { starter } from '../web/public/brand-kit.mjs'
import { artwork } from '../web/scripted-take.mjs'
import { localMedia,mediaStore,blobMedia,objectKey } from './media.mjs'
import { fixture } from './fixtures.mjs'
import { pool,migrate } from './database.mjs'
import { devices } from './devices.mjs'
import { sharing } from './sharing.mjs'
import { customRevision } from './custom.mjs'
import { blank } from '../web/public/model.mjs'
import { start } from './dev.mjs'
import { assemblyService } from './assembly-service.mjs'
import { recordingStorage } from './recording-storage.mjs'
import { endpoint } from './private-channel.mjs'
import { controlRelay } from './control-relay.mjs'
import { workspaces } from './workspaces.mjs'
import { resourcePolicy } from './live-sites.mjs'
import { browserUploads } from './browser-upload.mjs'
import { browserDevices,browserPulse,cliBrowsers } from './browser-devices.mjs'
import { tabTiming } from '../web/public/evidence.mjs'

test('extension timing preserves action starts across scenes without private data',()=>{
  const scenes=[
    {name:'Open',line:'Narration',steps:[{action:'click',at:801,box:[0,0,1,1],value:'selector'}]},
    {name:'Edit',steps:[{action:'type',at:1702,input:'private'},{action:'pause',at:1702}]}
  ]
  assert.deepEqual(tabTiming(scenes,3),[
    {name:'Open',steps:[{action:'click',at:801}]},
    {name:'Edit',steps:[{action:'type',at:1702},{action:'pause',at:1702}]}
  ])
  assert.throws(()=>tabTiming(scenes.toReversed(),3))
  assert.throws(()=>tabTiming([{name:'Private',steps:[{action:'signIn',at:0}]}],3))
  for(const at of [-1,1.5,NaN,10000])assert.throws(()=>tabTiming([{name:'Wait',steps:[{action:'pause',at}]}],3))
})

const origin='http://127.0.0.1:4175'
const revision=fixtureRevision(origin)
const user={id:'author',workspace:'a',project:'p',version:1}
const agent={id:'pool-1',workspace:'a',target:'managed'}
const machine={id:'my-machine',workspace:'a',target:'device'}
const request=()=>({revision:revision.id,target:'managed',request:randomUUID()})

async function seed(db) {
  await db.query(`INSERT INTO "user"(id,name,email,"emailVerified") VALUES('author','Tester','test@example.com',true);
    INSERT INTO workspaces VALUES ('a','First'),('b','Second');
    INSERT INTO members(workspace,user_id,role) VALUES('a','author','owner'),('b','author','owner');
    INSERT INTO device_links(id,name,workspace,owner_id,token_hash,expires,last_seen)
      VALUES('my-machine','Test PC','a','author','test',0,extract(epoch from now())*1000);
    INSERT INTO projects(id,workspace,name,example) VALUES ('p','a','One','Demo'),('q','b','Two','Demo')`)
}

async function setup(t,media,clock=Date.now) {
  const {db}=await fixture(t)
  await seed(db)
  const jobs=queue(db,clock,media)
  await jobs.publish('a',revision)
  return jobs
}

test('CLI requests need a separate grant, current version and a browser in the same workspace',async t=>{
  const {db}=await fixture(t)
  await seed(db)
  const links=devices(db)
  const pair=async dispatch=>{
    const {code,poll}=await links.start('Laptop')
    const {id}=await links.review(user,code)
    await links.decide(user,id,true,dispatch)
    const token=sha(randomUUID())
    await links.activate(poll,user.workspace,sha(token))
    return {token,id}
  }
  const plain=await pair(),sender=await pair(true)
  const key=sha(randomUUID())
  const {id}=await browserDevices(db,user,'pair',{name:'Office',hash:sha(key)})
  const post=(action,data={},token=sender.token)=>cliBrowsers(db,token,action,{workspace:user.workspace,...data})
  await assert.rejects(post('browsers',{},plain.token),{status:403})
  await assert.rejects(post('browsers',{},key),{status:403})
  await assert.rejects(post('browsers',{workspace:'b'}),{status:403})
  const send={id,project:user.project,version:1}
  await assert.rejects(post('request',send),{status:409}) // Forma sample
  await db.query(`UPDATE projects SET draft='{"input":"private"}'`)
  assert.deepEqual(await post('browsers'),{browsers:[{id,name:'Office',online:true,busy:false}],
    scenarios:[{id:'p',name:'One',version:1}]})
  await assert.rejects(post('request',{...send,project:'q'}),{status:409})
  await assert.rejects(post('request',{...send,version:2}),{status:409})
  const {request}=await post('request',send)
  assert.equal((await post('browsers')).browsers[0].busy,true)
  assert.equal((await db.query('SELECT count(*)::int AS n FROM jobs')).rows[0].n,0)
  await assert.rejects(post('request',send),{status:409})
  await browserDevices(db,user,'open',{id,key,request})
  await links.revoke('a',sender.id)
  await assert.rejects(post('request',send),{status:403})
  await assert.rejects(post('browsers'),{status:403})
})

test('browser requests are owner scoped, expire, pin the saved version and open once',async t=>{
  const {db}=await fixture(t)
  await seed(db)
  await db.query("UPDATE projects SET draft='{}' WHERE id='p'")
  let now=1000000
  const key='a'.repeat(64),hash=sha(key)
  const call=(action,body={},scope=user)=>browserDevices(db,scope,action,body,now)
  const {id}=await call('pair',{name:'Office',hash})
  assert.equal((await call('pair',{name:'Office',hash})).id,id)
  assert.equal(JSON.stringify(await call('list')).includes(hash),false)
  const other={...user,workspace:'b',project:'q'}
  assert.deepEqual(await call('list',{},other),[])
  await assert.rejects(call('revoke',{id},other))
  await assert.rejects(call('send',{id,version:1},other))
  await assert.rejects(call('send',{id,version:2}))
  now+=96000
  assert.equal((await call('list'))[0].online,false)
  await assert.rejects(call('send',{id,version:1}))
  assert.deepEqual(await browserPulse(db,key,now),{pending:false})
  const {request}=await call('send',{id,version:1})
  assert.deepEqual(await browserPulse(db,key,now),{pending:true})
  await assert.rejects(call('send',{id,version:1}))
  await assert.rejects(call('open',{id,request,key:hash}))
  await assert.rejects(call('open',{id,request,key},{...user,version:2}))
  const opened=await Promise.allSettled([call('open',{id,request,key}),call('open',{id,request,key})])
  assert.equal(opened.filter(r=>r.status==='fulfilled').length,1)
  const second=await call('send',{id,version:1})
  now+=600001
  await assert.rejects(call('open',{...second,id,key}))
  assert.deepEqual(await browserPulse(db,key,now),{pending:false})
  const third=await call('send',{id,version:1})
  await call('cancel',{id,...third})
  await assert.rejects(call('open',{id,key,...third}))
  await call('revoke',{id})
  await assert.rejects(browserPulse(db,key,now))
  assert.deepEqual(await call('list'),[])
})

test('a browser upload is scoped, resumable, and readable only by its render claim',async t=>{
  const {db}=await fixture(t)
  await seed(db)
  const dir=mkdtempSync(join(tmpdir(),'tab-upload-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const media=localMedia(dir),jobs=queue(db,Date.now,media)
  const upload=browserUploads(db,jobs,media)
  const draft={...blank(),url:'https://example.org'}
  const video=Buffer.alloc(600000)
  video.write('ftyp',4)
  const body={version:1,request:randomUUID(),settings:{embedded:true,zoom:true,captions:false,highlights:false},
    marks:[{at:0}],bytes:video.length,checksum:sha(video)}
  const begin=b=>upload(user,draft,'begin',b)
  await assert.rejects(begin({...body,version:2}),{status:409})
  await assert.rejects(begin({...body,marks:[{at:1,box:[0,0,3,3]}]}),{status:422})
  const {id,blockSize}=await begin(body)
  const headers={'x-tab-job':id,'x-tab-part':'0'}
  const part=(actor,data)=>upload(actor,draft,'part',data,headers)
  const first=video.subarray(0,blockSize)
  for(const other of [{id:'stranger'},{workspace:'b',project:'q'},{project:'q'}])
    await assert.rejects(part({...user,...other},first),{status:409})
  await assert.rejects(part(user,Buffer.alloc(blockSize)),{status:422})
  await part(user,first)
  assert.equal((await begin(body)).next,1)
  const finish=()=>upload(user,draft,'finish',{},headers)
  await assert.rejects(finish(),{status:409})
  headers['x-tab-part']='1'
  await part(user,video.subarray(blockSize))
  await finish()
  assert.equal((await begin(body)).queued,true)
  await jobs.cleanup()
  await assert.rejects(jobs.movie('a',id),{status:404})
  assert.equal(await jobs.claim(agent),null)
  const renderer={...agent,render:true}
  const task=await jobs.claim(renderer)
  assert.equal(task.plan.closingHoldMs,1400+850)
  await assert.rejects(jobs.tabSource(renderer,id,randomUUID(),task.plan.source),{status:409})
  const source=await jobs.tabSource(renderer,id,task.lease,task.plan.source)
  assert.deepEqual(Buffer.concat(await Array.fromAsync(source.read())),video)
  await jobs.progress(renderer,id,task.lease,{state:'failed'})
  await jobs.cleanup()
  assert.equal((await db.query('SELECT * FROM recording_files')).rowCount,0)
})

test('a static tab with no more encoded frames still zooms out and holds the last scene',t=>{
  const cwd=mkdtempSync(join(tmpdir(),'tab-ending-'))
  t.after(()=>rmSync(cwd,{recursive:true,force:true}))
  const ffmpeg=(...args)=>execFileSync(process.env.ITSADEMO_FFMPEG||'ffmpeg',['-v','error',...args],{cwd,windowsHide:true})
  ffmpeg('-f','lavfi','-i','color=blue:s=480x270:r=30:d=1,drawbox=x=0:y=0:w=40:h=ih:color=red:t=fill',
    '-c:v','libx264','-pix_fmt','yuv420p','source.mp4')
  const bytes=readFileSync(join(cwd,'source.mp4'))
  // Same shortfall as the second RocketEase take. Only camera moves
  // and pauses follow the last frame, with no further site interaction.
  const plan={source:{bytes:bytes.length,checksum:sha(bytes),ready:true},
    settings:{embedded:false,zoom:true,highlights:false,captions:false},
    scenes:[{name:'Chart',steps:[{action:'focus',at:0,box:[.48,.48,.04,.04]},
      {action:'wide',at:2275},{action:'pause',at:2281}]}],closingHoldMs:1350+850}
  writeFileSync(join(cwd,'browser.json'),JSON.stringify(plan))
  const render=()=>execFileSync(process.execPath,[fileURLToPath(new URL('./render.mjs',import.meta.url)),'browser'],
    {cwd,windowsHide:true,stdio:'pipe'})
  render()
  const report=JSON.parse(readFileSync(join(cwd,'report.json')))
  assert.equal(report.frames,Math.ceil(4481*30/1000))
  const leftEdge=time=>ffmpeg('-ss',String(time),'-i','movie.mp4','-frames:v','1',
    '-vf','crop=2:2:10:100','-pix_fmt','rgb24','-f','rawvideo','pipe:1')
  assert.ok(leftEdge(1.5)[2]>200,'zoomed view crops the red stripe')
  assert.ok(leftEdge(4.4)[0]>200,'final wide view restores the red stripe')
  plan.scenes[0].steps[1].action='click'
  writeFileSync(join(cwd,'browser.json'),JSON.stringify(plan))
  assert.throws(render,/Missing tab footage/)
  plan.closingHoldMs=600000
  writeFileSync(join(cwd,'browser.json'),JSON.stringify(plan))
  assert.throws(render,/Invalid capture timing/)
})

test('audience is explicit, immutable on retry and scoped to a completed movie',async t=>{
  const {db}=await fixture(t)
  await seed(db)
  const jobs=queue(db),links=sharing(db,randomUUID(),'https://studio.itsademo.app')
  await jobs.publish('a',revision)
  assert.equal((await jobs.submit(user,request())).visibility,'private')
  await assert.rejects(jobs.submit(user,{...request(),visibility:'listed'}),{status:400})
  const body={...request(),visibility:'public'}
  const job=await jobs.submit(user,body)
  assert.equal(job.visibility,'public')
  assert.equal(job.share_id,undefined)
  await assert.rejects(jobs.submit(user,{...body,visibility:'private'}),{status:409})
  await assert.rejects(links.settings(user,job.id),{status:404})
  await db.query("INSERT INTO recording_files(id,workspace,job,backend,movie_bytes,report_bytes,report_sha) VALUES('f','a',$1,'test',1,1,'x')",[job.id])
  await db.query("UPDATE jobs SET state='completed',media_id='f' WHERE id=$1",[job.id])
  await assert.rejects(links.settings({...user,project:'q'},job.id,'private'),{status:404})
  await assert.rejects(links.settings({...user,id:'stranger'},job.id,'public'),{status:404})
  const token=new URL((await links.settings(user,job.id)).url).hash.slice(1)
  await assert.rejects(links.open(token.slice(0,37)+'x'.repeat(43)),{status:404})
  const {cookie,path}=await links.open(token)
  assert.match(cookie,/HttpOnly; SameSite=Strict; Secure/)
  assert.ok(!path.includes(token))
  const share=path.split('/').at(-1)
  assert.equal((await links.resolve(share,cookie)).id,job.id)
  await db.query("UPDATE jobs SET state='trashed',purge_at=1 WHERE id=$1",[job.id])
  await db.query("UPDATE jobs SET state='completed',purge_at=NULL WHERE id=$1",[job.id])
  await assert.rejects(links.resolve(share,cookie),{status:404})
  await assert.rejects(links.open(token),{status:404})
  assert.equal((await jobs.get('a',job.id)).visibility,'private')
})

test('only owners save connections, only active managed leases read them and changing sites clears them',async t=>{
  const {db}=await fixture(t)
  await seed(db)
  let now=Date.now()
  const library=workspaces(db,origin),jobs=queue(db,()=>now)
  const site='https://demo.example',origins=['https://api.example']
  const draft={...blank(),url:site+'/account'}
  await db.query('UPDATE projects SET draft=$1 WHERE id=$2',[JSON.stringify(draft),user.project])
  const scope=()=>library.resolve(user,'a','p')
  const first=await scope(),body={site,origins,version:1}
  await assert.rejects(library.saveResources({...first,active:{...first.active,role:'member'}},body),{status:403})
  await assert.rejects(library.saveResources(first,{...body,site:origins[0]}),{status:409})
  await library.saveResources(first,body)
  await assert.rejects(library.saveResources(first,body),{status:409})
  const next=await scope(),custom=next.revision,policy=resourcePolicy(site,origins)
  assert.equal(custom.id,first.revision.id)
  assert.deepEqual(next.resources,policy.origins)
  assert.equal((await library.resolve(user,'b','q')).resources,null)
  assert.ok(!JSON.stringify(next.projects).includes(origins[0]))
  await jobs.publish('a',custom)
  const {id}=await jobs.submit({...user,version:2},{...request(),revision:custom.id,live:policy.id},custom.plan,{live:policy.id})
  const runner={...agent,previewPool:true}
  const {lease}=await jobs.claim(runner)
  assert.deepEqual(await jobs.resources(runner,id,lease),policy.origins)
  assert.deepEqual(await jobs.suggestionSource(runner,id,lease),{author:user.id,project:'p',workspace:'a',site,version:2})
  await assert.rejects(jobs.suggestionSource(agent,id,lease),{status:403})
  await assert.rejects(jobs.suggestionSource({...runner,workspace:'b'},id,lease),{status:409})
  await assert.rejects(jobs.suggestionSource(runner,id,randomUUID()),{status:409})
  await assert.rejects(jobs.resources(agent,id,lease),{status:403})
  await assert.rejects(jobs.resources({...runner,workspace:'b'},id,lease),{status:409})
  await assert.rejects(jobs.resources(runner,id,randomUUID()),{status:409})
  now+=leaseMs+1
  await assert.rejects(jobs.resources(runner,id,lease),{status:409})
  await assert.rejects(jobs.suggestionSource(runner,id,lease),{status:409})
  await library.write(next,{draft:{...draft,url:site+'/settings'},version:2},true)
  assert.deepEqual((await scope()).resources,policy.origins)
  await library.write(await scope(),{draft:{...draft,url:'https://other.example/'},version:3},true)
  assert.equal((await scope()).resources,null)
})

test('offline Forma accepts only the pinned sample and matching artwork',()=>{
  const logo='data:image/png;base64,'+readFileSync(new URL('../images/logo-full.png',import.meta.url),'base64')
  const {kit,id}=artwork({...starter,logo})
  const style={...starter,brand:{name:kit.name,id}}
  const sample=forma(origin,'Story','Summer',style)
  const claim={protocol:2,kind:'record',project:'forma',target:'managed',device:null,profile:false,
    workspace:randomUUID(),id:randomUUID(),lease:randomUUID(),revision:sample.id,draft:sample.draft,kit}
  const accepted=accept(claim,origin,{...agent,previewPool:true})
  const request=sampleRequest(origin,claim,accepted)
  assert.deepEqual(request,{port:4175,name:'Story',example:'Summer',revision:sample.id,style:presentation(style),kit})
  assert.deepEqual(sampleFiles(request).at(-1),['demo.json',sample.script])
  for (const change of [{port:80},{port:4176},{port:'4175'},{kit:null},{kit:{...kit,accent:'#000000'}},
    {revision:'0'.repeat(64)},{example:'Other'},{style:{...style,zoom:false}}])
    assert.throws(()=>sampleFiles({...request,...change}))
  for (const change of [{project:'studio'},{target:'device'}])
    assert.throws(()=>sampleRequest(origin,{...claim,...change},accepted))
})

test('one request, immutable revision, atomic claim and strict workspace boundaries',async t=>{
  const jobs=await setup(t)
  const body=request(),job=await jobs.submit(user,body)
  assert.equal((await jobs.submit(user,body)).id,job.id)
  await assert.rejects(jobs.submit(user,{...body,revision:'missing'}),{status:404})
  await assert.rejects(jobs.submit(user,{...body,target:'device',device:machine.id}),{status:409})
  await assert.rejects(jobs.submit(user,{...request(),target:'device',device:'other'}),{status:404})
  assert.deepEqual(await jobs.list('b'),[])
  await assert.rejects(jobs.get('b',job.id),{status:404})
  await assert.rejects(jobs.cancel({...user,workspace:'b'},job.id),{status:404})
  assert.equal(await jobs.claim({...agent,workspace:'b'}),null)
  assert.equal(await jobs.claim(machine),null)
  const claim=await jobs.claim(agent)
  assert.equal(claim.id,job.id)
  assert.equal(await jobs.claim({...agent,id:'another'}),null)
  await assert.rejects(jobs.progress(machine,claim.id,claim.lease,{state:'recording'}),{status:409})
  await assert.rejects(jobs.progress(agent,claim.id,'other',{state:'recording'}),{status:409})
  assert.deepEqual(accept(claim,origin,agent),revision.draft)
  assert.throws(()=>accept({...claim,draft:{...claim.draft,url:'https://example.invalid'}},origin,agent))
  assert.throws(()=>accept(claim,origin,machine))
  const next=await jobs.submit(user,request())
  assert.equal(await jobs.claim(agent),null)
  assert.equal((await jobs.cancel(user,next.id)).state,'cancelled')
  assert.equal(await jobs.claim({...agent,id:'another'}),null)
})

test('independent PostgreSQL clients serialize duplicate submissions and skip locked claims',async t=>{
  const {db,config}=await fixture(t)
  const second=pool(config)
  try {
    await seed(db)
    assert.deepEqual(await Promise.all([migrate(db),migrate(second)]),[0,0])
    const a=queue(db),b=queue(second),shared={...agent,previewPool:true}
    await a.publish('a',revision)
    await a.publish('b',revision)
    const input=request()
    const concurrent=await Promise.all([a.submit(user,input),b.submit(user,input)])
    assert.equal(concurrent[0].id,concurrent[1].id)
    await b.submit({...user,workspace:'b',project:'q'},request())
    const locked=await db.connect()
    try {
      await locked.query('BEGIN')
      await locked.query('SELECT id FROM jobs WHERE id=$1 FOR UPDATE',[concurrent[0].id])
      const claimed=await b.claim(shared)
      assert.equal(claimed.workspace,'b')
      assert.equal(await a.claim(shared),null)
      await b.progress({...shared,workspace:'b'},claimed.id,claimed.lease,{state:'failed'})
    } finally {
      await locked.query('ROLLBACK')
      locked.release()
    }
    const claims=await Promise.all([a.claim(shared),b.claim({...shared,id:'runner-two'})])
    assert.equal(claims.filter(Boolean).length,1)
    assert.equal(claims.find(Boolean).id,concurrent[0].id)
    await a.submit(user,request())
    await a.submit(user,request())
    const same={...shared,id:'runner-three'}
    assert.equal(await a.claim(same),null)
    await b.submit({...user,workspace:'b',project:'q'},request())
    const attempts=await Promise.all([a.claim(same),b.claim(same)])
    assert.equal(attempts.filter(Boolean).length,1)
    assert.equal(attempts.find(Boolean).workspace,'b')
  } finally {await second.end()}
})

test('external demand counts runnable live workspaces and reconstructs only active recording leases',async t=>{
  let now=Date.now()
  const {db}=await fixture(t)
  await seed(db)
  const jobs=queue(db,()=>now),peer=queue(db,()=>now)
  const remote={id:'managed-external-1',external:true,target:'managed',previewPool:true}
  const draft={...blank(),url:'https://demo.example/account'}
  const custom=customRevision(draft),live='a'.repeat(64)
  await jobs.publish('a',revision)
  await jobs.submit(user,request())
  assert.equal(await jobs.claim(remote),null)
  assert.deepEqual(await jobs.backlog(),{backlog:0})
  await db.query('UPDATE projects SET draft=$1',[JSON.stringify(draft)])
  const submit=(u,controller)=>jobs.submit(u,{...request(),revision:custom.id,live,controller},custom.plan,{live})
  const other={...user,workspace:'b',project:'q'}
  for (const workspace of ['a','b']) await jobs.publish(workspace,custom)
  const body={...request(),revision:custom.id,live}
  const retry=()=>jobs.submit(user,body,custom.plan,{live,available:false})
  await assert.rejects(retry(),{status:503})
  const first=await jobs.submit(user,body,custom.plan,{live,available:true})
  assert.equal((await retry()).id,first.id)
  const waiting=await submit(user)
  const abandoned=await submit(other,'B'+'a'.repeat(86)+'=')
  assert.deepEqual(await jobs.backlog(),{backlog:2})
  assert.deepEqual(await jobs.backlog('b'),{backlog:1})
  now+=30001
  assert.deepEqual(await jobs.backlog(),{backlog:1})
  assert.equal((await jobs.get('b',abandoned.id)).state,'cancelled')
  assert.equal(await jobs.claim({...remote,scope:'b'}),null)
  const claim=await jobs.claim({...remote,scope:'a'})
  assert.equal(claim.id,first.id)
  assert.deepEqual(await peer.backlog(),{backlog:0})
  assert.deepEqual(await peer.externalAgent(first.id,claim.lease),{...remote,workspace:'a'})
  await assert.rejects(peer.externalAgent(first.id,claim.lease,'b'),{status:409})
  await assert.rejects(peer.externalAgent(first.id,randomUUID()),{status:409})
  await assert.rejects(peer.externalAgent(waiting.id,claim.lease),{status:409})
  await submit(other)
  assert.equal(await peer.claim(remote),null)
  const second=await peer.claim({...remote,id:'managed-external-2'})
  assert.equal(second.workspace,'b')
  await assert.rejects(jobs.externalAgent(first.id,second.lease),{status:409})
  now+=leaseMs+1
  await assert.rejects(peer.externalAgent(first.id,claim.lease),{status:409})
  assert.deepEqual(await jobs.backlog(),{backlog:1})
  assert.equal((await jobs.get('a',first.id)).state,'interrupted')
  assert.equal((await jobs.claim(remote)).id,waiting.id)
})

test('managed slots are bounded and require isolation for concurrent takes',()=>{
  assert.deepEqual(recordingSlots(false),['managed-1'])
  assert.deepEqual(recordingSlots(true,'2'),['managed-docker-1','managed-docker-2'])
  assert.equal(recordingSlots(true,4).length,4)
  for (const n of [0,5,'',' 2','2x',1.5,null,[2]]) assert.throws(()=>recordingSlots(true,n))
  assert.throws(()=>recordingSlots(false,2),/Docker/)
})

test('cloud capacity is atomic across API instances, with independent workspaces and devices',async t=>{
  const {db,config,close}=await fixture()
  const second=pool(config)
  t.after(async()=>{await second.end();await close()})
  await seed(db)
  const a=queue(db),b=queue(second)
  await a.publish('a',revision)
  await b.publish('b',revision)
  const inputs=Array.from({length:8},request)
  const results=await Promise.allSettled(inputs.map((body,i)=>(i%2?a:b).submit(user,body)))
  const rejected=results.filter(r=>r.status==='rejected')
  assert.equal(rejected.length,3)
  assert.ok(rejected.every(r=>r.reason.status===429))
  const index=results.findIndex(r=>r.status==='fulfilled')
  assert.equal((await b.submit(user,inputs[index])).id,results[index].value.id)
  const first={...agent,previewPool:true},other={...first,id:'pool-2'}
  const claims=await Promise.all([a.claim(first),b.claim(other)])
  assert.equal(claims.filter(Boolean).length,1)
  const running=claims.find(Boolean),free=claims[0]?other:first
  assert.deepEqual(await a.recordingQueue('a'),{waiting:4,running:1,limit:5,nextProject:'p'})
  assert.deepEqual(await b.recordingQueue('b'),{waiting:0,running:0,limit:5,nextProject:null})
  await a.submit(user,{...request(),target:'device',device:machine.id})
  assert.ok(await b.claim(machine))
  const parallel=await b.submit({...user,workspace:'b',project:'q'},request())
  assert.equal((await a.claim(free)).id,parallel.id)
  await a.cancel(user,running.id)
  await assert.rejects(b.submit(user,request()),{status:429})
  const third={...first,id:'pool-3'}
  assert.equal(await b.claim(third),null)
  await a.progress(claims[0]?first:other,running.id,running.lease,{state:'cancelled'})
  const oldest=(await b.list('a')).filter(j=>j.state==='queued').at(-1)
  assert.equal((await b.claim(third)).id,oldest.id)
  assert.ok(await a.submit(user,request()))
})

test('cloud start limits are opt-in and invalid settings fail closed',()=>{
  assert.equal(cloudStartLimit(),null)
  assert.equal(cloudStartLimit('25'),25)
  for (const n of ['',0,1.2,'-1','5x',null,' 2',[],[1],1000000]) assert.throws(()=>cloudStartLimit(n))
})

test('account reservations serialize across workspaces, survive restart and release on queued cancellation',async t=>{
  const {db,config,close}=await fixture()
  const second=pool(config)
  t.after(async()=>{await second.end();await close()})
  await seed(db)
  await db.query(`INSERT INTO "user"(id,name,email,"emailVerified") VALUES('peer','Peer','peer@example.com',true);
    INSERT INTO members(workspace,user_id,role) VALUES('a','peer','owner')`)
  const jobs=queue(db,Date.now,undefined,1),peer=queue(second,Date.now,undefined,'1')
  const users=[user,{...user,workspace:'b',project:'q'}],inputs=[request(),request()]
  await jobs.publish('a',revision)
  await jobs.publish('b',revision)
  const results=await Promise.allSettled(users.map((u,i)=>(i?peer:jobs).submit(u,inputs[i])))
  const won=results.findIndex(r=>r.status==='fulfilled')
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1)
  assert.equal(results[1-won].reason.status,429)
  const accepted=results[won].value
  assert.equal((await peer.submit(users[won],inputs[won])).id,accepted.id)
  assert.equal((await jobs.list(users[1-won].workspace)).length,0)
  assert.deepEqual(await queue(second,Date.now,undefined,1).cloudUsage(user.id),
    {limit:1,started:0,reserved:1,available:0,availableAt:null,waiting:{workspace:users[won].workspace,project:users[won].project}})
  assert.equal((await jobs.cloudUsage('peer')).available,1)
  await peer.submit({...user,id:'peer'},request())
  await jobs.submit(user,{...request(),target:'device',device:machine.id})
  assert.ok(await jobs.claim(machine))
  await peer.cancel(users[won],accepted.id)
  assert.equal((await jobs.cloudUsage(user.id)).available,1)
  assert.ok(await jobs.submit(users[1-won],inputs[1-won]))
  assert.equal(await queue(db).cloudUsage(user.id),null)
})

test('a cloud start expires 24 hours after claim, even after cancellation, failure or a lower limit',async t=>{
  const {db}=await fixture(t)
  await seed(db)
  let now=1000
  const jobs=queue(db,()=>now,undefined,2)
  await jobs.publish('a',revision)
  const one=request(),first=await jobs.submit(user,one)
  now=2000
  const a=await jobs.claim(agent)
  await jobs.cancel(user,first.id)
  await jobs.progress(agent,a.id,a.lease,{state:'cancelled'})
  const second=await jobs.submit(user,request())
  assert.deepEqual(await jobs.cloudUsage(user.id),{limit:2,started:1,reserved:1,available:0,
    availableAt:86402000,waiting:{workspace:'a',project:'p'}})
  now=3000
  const b=await jobs.claim(agent)
  now=4000
  await jobs.progress(agent,second.id,b.lease,{state:'failed'})
  assert.equal((await jobs.submit(user,one)).id,first.id)
  await assert.rejects(jobs.submit(user,request()),{status:429})
  assert.equal((await queue(db,()=>now,undefined,1).cloudUsage(user.id)).availableAt,86403000)
  now=86401999
  assert.equal((await jobs.cloudUsage(user.id)).available,0)
  now++
  assert.equal((await jobs.cloudUsage(user.id)).available,1)
  await jobs.submit(user,request())
  now+=1000
  assert.deepEqual(await jobs.cloudUsage(user.id),{limit:2,started:0,reserved:1,available:1,availableAt:null})
})

test('queued jobs survive restart, abandoned work is interrupted once and never replayed',async t=>{
  const {db,config}=await fixture(t)
  await seed(db)
  let now=1000
  const first=pool(config)
  const body={...request(),target:'device',device:machine.id}
  let job
  try {
    const jobs=queue(first,()=>now)
    await jobs.publish('a',revision)
    job=await jobs.submit(user,body)
  } finally {await first.end()}
  const jobs=queue(db,()=>now)
  assert.equal(await jobs.claim(agent),null)
  await assert.rejects(jobs.claim({...machine,id:'other'}),{status:403})
  const {lease}=await jobs.claim(machine)
  now+=leaseMs-500
  await jobs.progress(machine,job.id,lease,{state:'recording',scene:0})
  await assert.rejects(jobs.progress(machine,job.id,lease,{state:'recording',scene:3}),{status:400})
  await assert.rejects(jobs.progress(machine,job.id,lease,{state:'preparing'}),{status:409})
  now+=600
  assert.equal((await jobs.get('a',job.id)).state,'recording')
  now+=leaseMs
  assert.equal(await jobs.claim(machine),null)
  assert.equal((await jobs.submit(user,body)).state,'interrupted')
  await assert.rejects(jobs.progress(machine,job.id,lease,{state:'uploading'}),{status:409})
})

test('closing the managed supervisor retires its credential and stops replacement',async()=>{
  let config,started=0
  const child=new EventEmitter()
  child.connected=true
  child.send=(message,callback)=>{config=message;callback()}
  child.disconnect=()=>{child.connected=false;queueMicrotask(()=>child.emit('exit',0))}
  const supervisor=superviseRecorder({},assert.fail,()=>{started++;return child})
  const agent=supervisor.authenticate(config.token)
  assert.ok(agent)
  agent.lastSeen=Date.now()
  assert.equal(supervisor.status().online,true)
  const closing=supervisor.close()
  assert.equal(supervisor.authenticate(config.token),undefined)
  await closing
  assert.equal(supervisor.status().online,false)
  assert.equal(started,1)
})

test('a stopped recording worker can interrupt only its own current lease and never replay it',async t=>{
  const jobs=await setup(t)
  const runner={...agent,previewPool:true}
  const first=request(),second=request()
  const job=await jobs.submit(user,first)
  const waiting=await jobs.submit(user,second)
  const claim=await jobs.claim(runner)
  await jobs.progress(runner,claim.id,claim.lease,{state:'recording',scene:1})
  await assert.rejects(jobs.interrupt(machine,claim),{status:403})
  await assert.rejects(jobs.interrupt({...runner,render:true},claim),{status:403})
  for (const changed of [{workspace:'b'},{lease:randomUUID()},{id:waiting.id}])
    assert.equal(await jobs.interrupt(runner,{...claim,...changed}),undefined)
  assert.equal(await jobs.interrupt({...runner,id:'another'},claim),undefined)
  assert.equal((await jobs.get('a',job.id)).state,'recording')
  assert.equal((await jobs.interrupt(runner,claim)).id,job.id)
  const stopped=await jobs.submit(user,first)
  assert.equal(stopped.state,'interrupted')
  assert.equal(stopped.scene,1)
  await assert.rejects(jobs.progress(runner,job.id,claim.lease,{state:'uploading'}),{status:409})
  const next=await jobs.claim(runner)
  assert.equal(next.id,waiting.id)
  assert.equal(await jobs.interrupt(runner,claim),undefined)
  assert.equal((await jobs.get('a',waiting.id)).state,'preparing')
})

async function artifact(jobs,workspace,id,type) {
  if (type==='report') return jobs.report(workspace,id)
  const movie=await jobs.movie(workspace,id)
  return Buffer.concat(await Array.fromAsync(movie.read()))
}
async function complete(jobs,agent,id,lease,report,movie) {
  const upload=await jobs.begin(agent,id,lease,report)
  await jobs.part(agent,id,lease,upload.id,0,report.output.sha256,movie)
  return jobs.finish(agent,id,lease,upload.id,report)
}

function files() {
  const movie=Buffer.from('0000ftyp-video')
  const steps=JSON.parse(revision.script).scenes.flatMap(scene=>scene.steps.map(({action},i)=>
    ({action,status:'done',step:i+1,scene:scene.name})))
  const report={kind:'run',scenario:{sha256:revision.id},status:'complete',finishedAt:new Date().toISOString(),steps,
    output:{bytes:movie.length,seconds:1,sha256:sha(movie)}}
  return {report,movie}
}

test('concurrent uploads reserve workspace bytes once, including reports, through trash and deletion',async t=>{
  const {db}=await fixture(t)
  await seed(db)
  const {movie,report}=files()
  const size=movie.length+Buffer.byteLength(JSON.stringify(report))
  const folder=mkdtempSync(join(tmpdir(),'itsademo-limit-'))
  t.after(()=>rmSync(folder,{recursive:true,force:true}))
  const media=localMedia(folder),jobs=queue(db,Date.now,media,undefined,String(size))
  for (const n of [0,-1,NaN,'1.5',true,Number.MAX_SAFE_INTEGER+1])
    assert.throws(()=>queue(db,Date.now,media,undefined,n))
  await jobs.publish('a',revision)
  const cloud=request(),device={...request(),target:'device',device:machine.id}
  await jobs.submit(user,cloud)
  await jobs.submit(user,device)
  const claims=await Promise.all([agent,machine].map(async worker=>{
    const {id,lease}=await jobs.claim(worker)
    await jobs.progress(worker,id,lease,{state:'uploading'})
    return [worker,id,lease]
  }))
  const starts=await Promise.allSettled(claims.map(args=>jobs.begin(...args,report)))
  assert.equal(starts.filter(r=>r.status==='fulfilled').length,1)
  const index=starts.findIndex(r=>r.status==='fulfilled')
  assert.equal(starts[1-index].reason.status,413)
  const rejected=await jobs.get('a',claims[1-index][1])
  assert.equal(rejected.state,'failed')
  assert.equal(rejected.mediaFull,true)
  assert.equal(await jobs.storageFull('a'),true)
  assert.equal(await jobs.storageFull('b'),false)
  const storage=recordingStorage(db,jobs)
  assert.equal((await storage.list(user,{})).pending,size)
  const args=claims[index],id=args[1]
  assert.equal((await jobs.begin(...args,report)).id,starts[index].value.id)
  await complete(jobs,...args,report,movie)
  assert.equal((await jobs.submit(user,index?device:cloud)).id,id)
  const body={id,project:'p',days:30,version:0}
  await storage.change(user,'trash',body)
  await assert.rejects(jobs.submit(user,request()),/storage is full/)
  assert.equal((await storage.list(user,{})).trashBytes,size)
  await storage.change(user,'delete',{...body,version:1})
  assert.equal(await jobs.storageFull('a'),false)
  assert.ok(await jobs.submit(user,request()))
})

test('trash is private, restorable until its original deadline and cleaned up after partial failure',async t=>{
  const {db}=await fixture(t)
  await seed(db)
  const folder=mkdtempSync(join(tmpdir(),'itsademo-trash-'))
  t.after(()=>rmSync(folder,{recursive:true,force:true}))
  let now=1700000000000
  const media=localMedia(folder),jobs=queue(db,()=>now,media,1)
  await jobs.publish('a',revision)
  const input=request(),{id}=await jobs.submit(user,input)
  const {lease}=await jobs.claim(agent)
  const {movie,report}=files()
  await jobs.progress(agent,id,lease,{state:'uploading'})
  await complete(jobs,agent,id,lease,report,movie)
  const library=assemblyService(db,jobs)
  t.after(()=>library.close())
  const storage=recordingStorage(db,jobs,()=>now)
  const list=(trash=false)=>storage.list(user,{trash})
  const change=(action,version,days=30)=>storage.change(user,action,{id,project:'p',version,days})
  const initial=await list()
  assert.equal(initial.bytes,movie.length+Buffer.byteLength(JSON.stringify(report)))
  assert.equal(initial.items[0].version,0)
  assert.equal((await storage.list({...user,workspace:'b'},{})).bytes,0)
  await assert.rejects(storage.change({...user,id:'other'},'trash',{id,project:'p',version:0,days:30}),{status:403})
  await assert.rejects(storage.change({...user,workspace:'b'},'trash',{id,project:'q',version:0,days:30}),{status:404})
  await assert.rejects(change('delete',0),{status:409})
  const first=await change('trash',0)
  assert.equal(first.deadline,now+30*86400000)
  assert.equal((await list()).active,0)
  assert.equal((await list(true)).trashBytes,initial.bytes)
  assert.deepEqual(await jobs.list('a'),[])
  assert.deepEqual((await library.library(user)).sources,[])
  for (const kind of ['movie','report']) await assert.rejects(artifact(jobs,'a',id,kind),{status:404})
  await jobs.cleanup()
  await change('restore',1)
  assert.deepEqual(await artifact(jobs,'a',id,'movie'),movie)
  await assert.rejects(change('trash',0),{status:409})
  await storage.change(user,'policy',{previous:30,days:7})
  await assert.rejects(storage.change(user,'policy',{previous:30,days:90}),{status:409})
  await assert.rejects(change('trash',2),{status:409})
  const second=await change('trash',2,7)
  assert.equal(second.deadline,now+7*86400000)
  await assert.rejects(change('delete',1),{status:409})
  await storage.change(user,'policy',{previous:7,days:90})
  assert.equal((await list(true)).items[0].deadline,second.deadline)
  now=second.deadline
  await assert.rejects(change('restore',3),{status:410})
  const remove=media.remove
  media.remove=async function(file,kind) {
    if (kind==='report') throw Error('Temporary outage')
    return remove.call(media,file,kind)
  }
  await jobs.cleanup()
  assert.equal((await list()).pending,initial.bytes)
  assert.equal((await jobs.submit(user,input)).state,'deleted')
  await assert.rejects(change('restore',3),{status:404})
  media.remove=remove
  await jobs.cleanup()
  assert.equal((await list()).bytes,0)
  assert.equal((await db.query('SELECT * FROM recording_files')).rowCount,0)
})

test('render claims survive queued restarts, isolate inputs and reject cancelled or expired leases',async t=>{
  const {db,config}=await fixture(t)
  await seed(db)
  const folder=mkdtempSync(join(tmpdir(),'itsademo-queue-'))
  const jobs=queue(db,Date.now,localMedia(join(folder,'media')))
  const cuts=assemblyService(db,jobs)
  const renderToken=sha(randomUUID())
  const boot=()=>start({port:0,database:config,folder,workers:false,renderToken})
  let server
  try {
    await jobs.publish('a',revision)
    await jobs.submit(user,request())
    const original=await jobs.claim(agent)
    const {report,movie}=files()
    await jobs.progress(agent,original.id,original.lease,{state:'uploading'})
    await complete(jobs,agent,original.id,original.lease,report,movie)
    const take=sha(original.id)
    const clip={take,sha256:sha(movie),first:0,last:29,finishedAt:report.finishedAt,title:'Original',mute:false}
    await cuts.save(user,{version:0,plan:{clips:[clip]}})
    const storage=recordingStorage(db,jobs)
    const trash=()=>storage.change(user,'trash',{project:user.project,id:original.id,version:0,days:30})
    await assert.rejects(trash(),/saved assembly/)
    const submit=(version=1)=>cuts.create(user,{request:randomUUID(),version})
    server=await boot()
    const cancelled=await submit()
    assert.equal((await jobs.cancel(user,cancelled.id)).state,'cancelled')
    const queued=await submit()
    assert.equal((await jobs.get('a',queued.id)).state,'queued')
    assert.equal(await jobs.claim({...agent,previewPool:true}),null)
    await cuts.save(user,{version:1,plan:{clips:[{...clip,title:'Next version'}]}})
    await cuts.save(user,{version:2,plan:{clips:[]}})
    await assert.rejects(trash(),/export in progress/)
    await cuts.save(user,{version:3,plan:{clips:[{...clip,title:'Next version'}]}})
    await server.close()
    server=await boot()
    const call=(path,body={},lease='',token=renderToken)=>fetch(server.origin+'/v1/'+path,{method:'POST',
      headers:{'Content-Type':'application/json',Authorization:'Bearer '+token,'X-Job-Lease':lease},body:JSON.stringify(body)})
    assert.equal((await call('render/claim',{},'',sha('invalid'))).status,403)
    assert.equal((await call('runner/claim')).status,403)
    const claim=async()=> (await call('render/claim')).json()
    const [a,b]=await Promise.all([claim(),claim()])
    assert.equal([a,b].filter(Boolean).length,1)
    const job=a??b
    assert.equal(job.id,queued.id)
    assert.equal(job.plan.clips[0].title,'Original')
    assert.deepEqual(job.sources,[{take,checksum:sha(movie)}])
    assert.equal(job.workspace,undefined)
    const path='render/'+job.id+'/'
    assert.equal((await call(path+'source',{take},randomUUID())).status,409)
    assert.equal((await call(path+'source',{take:sha('another recording')},job.lease)).status,404)
    assert.deepEqual(Buffer.from(await (await call(path+'source',{take},job.lease)).arrayBuffer()),movie)
    assert.equal((await call(path+'begin',{report},job.lease)).status,409)
    await jobs.cancel(user,job.id)
    assert.equal((await call(path+'source',{take},job.lease)).status,409)
    assert.equal((await (await call(path+'progress',{state:'cancelled'},job.lease)).json()).state,'cancelled')
    const abandoned=await submit(4)
    const lost=await claim()
    assert.equal(lost.id,abandoned.id)
    await server.close()
    server=await boot()
    await db.query('UPDATE jobs SET expires=0 WHERE id=$1',[lost.id])
    assert.equal(await claim(),null)
    assert.equal((await jobs.get('a',lost.id)).state,'interrupted')
    assert.equal((await call('render/'+lost.id+'/source',{take},lost.lease)).status,409)
    assert.equal((await cuts.library(user)).plan.clips[0].title,'Next version')
    assert.equal((await cuts.library(user)).exports.length,0)
    await submit(4)
    assert.equal((await claim()).plan.clips[0].title,'Next version')
  } finally {
    cuts.close()
    await server?.close()
    rmSync(folder,{recursive:true,force:true})
  }
})
test('device limits follow clients and owners across API processes and expire',async t=>{
  const {db}=await fixture(t)
  let at=100
  const a=devices(db,()=>at),b=devices(db,()=>at)
  for (let i=0;i<12;i++) await (i%2?a:b).start('Test','192.0.2.1')
  await assert.rejects(a.start('Other','192.0.2.1'),{status:429})
  const next=await b.start('Other','192.0.2.2')
  for (let i=0;i<8;i++) await assert.rejects(a.review(user,'invalid'),{status:404})
  await assert.rejects(b.review(user,next.code),{status:429})
  at+=60000
  await b.clean()
  assert.equal((await db.query('SELECT * FROM pairing_limits')).rowCount,0)
  assert.ok(await a.review(user,next.code))
})

test('pairing requires both confirmations and revocation invalidates active and queued work',async t=>{
  const {db}=await fixture(t)
  await seed(db)
  let time=5000
  const links=devices(db,()=>time)
  const folder=mkdtempSync(join(tmpdir(),'itsademo-device-'))
  t.after(()=>rmSync(folder,{recursive:true,force:true}))
  const jobs=queue(db,()=>time,localMedia(folder))
  await jobs.publish('a',revision)
  await assert.rejects(links.start('Bad\nName'),{status:400})
  const expired=await links.start('First')
  time+=expired.expiresIn
  await assert.rejects(links.review(user,expired.code),{status:404})
  await assert.rejects(links.poll(expired.poll),{status:403})
  await links.clean()
  const denied=await links.start('Second')
  const review=await links.review(user,denied.code)
  await links.decide(user,review.id,false)
  await assert.rejects(links.poll(denied.poll),{status:403})
  const {poll,code}=await links.start('My laptop')
  const token=sha(randomUUID())
  assert.equal(await links.poll(poll),null)
  await assert.rejects(links.activate(poll,'a',sha(token)),{status:403})
  const link=await links.review(user,code.toLowerCase().replace('-',''))
  const actions=await Promise.allSettled([1,2].map(()=>links.decide(user,link.id,true)))
  assert.equal(actions.filter(r=>r.status==='fulfilled').length,1)
  await assert.rejects(links.review(user,code),{status:404})
  assert.equal((await links.poll(poll)).workspace,'a')
  await assert.rejects(links.activate(poll,'b',sha(token)),{status:403})
  await links.activate(poll,'a',sha(token))
  await assert.rejects(links.activate(poll,'a',sha(token)),{status:403})
  await assert.rejects(links.authenticate(poll),{status:403})
  const saved=JSON.stringify((await db.query('SELECT * FROM device_links')).rows)
  assert.ok(![token,code,poll].some(value=>saved.includes(value)))
  const runner=await devices(db,()=>time).authenticate(token,true)
  const submit=()=>jobs.submit(user,{...request(),target:'device',device:runner.id})
  const first=await submit(),next=await submit()
  const {id,lease}=await jobs.claim(runner)
  assert.equal(id,first.id)
  await jobs.progress(runner,id,lease,{state:'uploading'})
  const {report,movie}=files()
  const upload=await jobs.begin(runner,id,lease,report)
  await jobs.part(runner,id,lease,upload.id,0,sha(movie),movie)
  await links.revoke('a',runner.id)
  assert.equal((await jobs.get('a',first.id)).state,'interrupted')
  assert.equal((await jobs.get('a',next.id)).state,'cancelled')
  await assert.rejects(links.authenticate(token),{status:403})
  await assert.rejects(jobs.claim(runner),{status:403})
  await assert.rejects(submit(),{status:404})
  await assert.rejects(jobs.finish(runner,id,lease,upload.id,report),{status:409})
  await jobs.cleanup()
  assert.equal((await db.query('SELECT * FROM recording_files')).rowCount,0)
  for (let i=0;i<4;i++) await assert.rejects(links.review(user,'XXXXX-XXXXX'),{status:404})
  await assert.rejects(links.review(user,'XXXXX-XXXXX'),{status:429})
})

test('private control is bound to the author, original tab, project, preparing worker and live lease',async t=>{
  const {db}=await fixture(t)
  await seed(db)
  let now=Date.now()
  const jobs=queue(db,()=>now,undefined,2)
  const custom=customRevision({...blank(),url:'https://demo.example/account'})
  await db.query('UPDATE projects SET draft=$1 WHERE id=$2',[JSON.stringify(custom.draft),user.project])
  await jobs.publish(user.workspace,custom)
  const tab=await endpoint(),worker=await endpoint(),live='c'.repeat(64)
  const input={...request(),revision:custom.id,live,controller:tab.publicKey}
  const submit=body=>jobs.submit(user,body,custom.plan,{live,snapshot:live})
  await assert.rejects(submit({...input,controller:'invalid'}),{status:400})
  await assert.rejects(submit({...input,live:null,snapshot:live}),{status:400})
  const orphan=await submit({...input,request:randomUUID()})
  const job=await submit(input)
  now+=20000
  await assert.rejects(jobs.controlAuthor({...user,id:'someone-else'},orphan.id),{status:404})
  assert.equal(await jobs.controlAuthor(user,job.id),'queued')
  assert.equal((await jobs.cloudUsage(user.id)).available,0)
  now+=11000
  // No worker poll or dashboard refresh between timeout and resubmission.
  const replacement=await submit({...input,request:randomUUID()})
  assert.equal((await jobs.get('a',orphan.id)).state,'cancelled')
  await jobs.cancel(user,replacement.id)
  assert.equal((await jobs.cloudUsage(user.id)).available,1)
  assert.equal(job.interactive,true)
  assert.equal(job.controller,undefined)
  await assert.rejects(submit({...input,controller:worker.publicKey}),{status:409})
  const runner={...agent,previewPool:true}
  const {id,lease,controller}=await jobs.claim(runner)
  assert.equal(controller,tab.publicKey)
  await assert.rejects(jobs.suggestionSource(runner,id,lease),{status:409})
  const relay=controlRelay(jobs,()=>now)
  t.after(()=>relay.close())
  const author=await tab.connect(worker.publicKey,job.revision,'input')
  const recorder=await worker.connect(controller,job.revision,'screen')
  const packet={key:worker.publicKey,screen:await recorder.seal({jpeg:'pixels'})}
  const publish=()=>relay.publish(runner,id,lease,packet)
  await assert.rejects(relay.publish(runner,id,'wrong',packet),{status:409})
  await assert.rejects(relay.publish(agent,id,lease,packet),{status:409})
  assert.deepEqual(await publish(),{inputs:[]})
  for (const other of [{id:'other'},{project:'q'},{workspace:'b'}])
    await assert.rejects(relay.poll({...user,...other},id,{after:0}),{status:404})
  const response=await relay.poll(user,id,{after:0,input:await author.seal(['private'])})
  assert.deepEqual(await author.open(response.screen),{jpeg:'pixels'})
  assert.equal((await relay.poll(user,id,{after:1})).screen,null)
  const delivery=await publish()
  assert.deepEqual(await recorder.open(delivery.inputs[0]),['private'])
  assert.deepEqual(await publish(),{inputs:[]})
  now+=leaseMs+1
  await assert.rejects(publish(),{status:409})
  await assert.rejects(relay.poll(user,id,{after:0}),{status:409})
})

test('custom claims bind the dedicated profile and storage choice to a reviewed device revision',async t=>{
  const {db}=await fixture(t)
  await seed(db)
  const jobs=queue(db)
  const draft={...blank(),url:'https://demo.example/account'}
  const custom=customRevision(draft)
  await db.query('UPDATE projects SET draft=$1 WHERE id=$2',[JSON.stringify(draft),user.project])
  await jobs.publish(user.workspace,custom)
  const input={...request(),revision:custom.id,target:'device',device:machine.id,storage:'local',profile:true}
  const submit=body=>jobs.submit(user,body,custom.plan)
  await assert.rejects(submit({...input,target:'managed',device:null}),{status:400})
  await assert.rejects(submit({...input,profile:'chrome'}),{status:400})
  const {id}=await submit(input)
  await assert.rejects(submit({...input,storage:'workspace'}),{status:409})
  await assert.rejects(submit({...input,profile:false}),{status:409})
  const claim=await jobs.claim(machine)
  assert.equal(claim.profile,true)
  assert.equal(claim.storage,'local')
  assert.deepEqual(accept(claim,origin,machine),draft)
  assert.throws(()=>accept({...claim,draft:{...draft,url:'https://other.example/'}},origin,machine))
  assert.throws(()=>accept({...claim,storage:'elsewhere'},origin,machine))
  assert.throws(()=>accept({...claim,target:'managed',device:null},origin,agent))
  const progress=state=>jobs.progress(machine,id,claim.lease,{state})
  assert.equal((await jobs.get('a',id)).state,'awaiting')
  await assert.rejects(progress('recording'),{status:409})
  await progress('preparing')
  await progress('rendering')
  await assert.rejects(progress('uploading'),{status:409})
  await assert.rejects(jobs.begin(machine,id,claim.lease,{}),{status:409})
  assert.equal((await progress('saved')).state,'saved')
})

test('a bad checksum or cancellation prevents release of both files',async t=>{
  const folder=mkdtempSync(join(tmpdir(),'itsademo-media-'))
  t.after(()=>rmSync(folder,{recursive:true,force:true}))
  const jobs=await setup(t,localMedia(folder))
  const job=await jobs.submit(user,request())
  const {lease}=await jobs.claim(agent)
  const {movie,report}=files()
  await jobs.progress(agent,job.id,lease,{state:'uploading'})
  await assert.rejects(complete(jobs,agent,job.id,lease,report,Buffer.from('0000ftyp-wrong')),{status:422})
  const incomplete=structuredClone(report)
  incomplete.steps.at(-1).status='failed'
  await assert.rejects(complete(jobs,agent,job.id,lease,incomplete,movie),{status:422})
  await assert.rejects(artifact(jobs,'a',job.id,'movie'),{status:404})
  assert.equal((await jobs.cancel(user,job.id)).state,'cancelling')
  await assert.rejects(complete(jobs,agent,job.id,lease,report,movie),{status:409})
  assert.equal((await jobs.progress(agent,job.id,lease,{state:'cancelled'})).state,'cancelled')
  await assert.rejects(artifact(jobs,'a',job.id,'report'),{status:404})
  await assert.rejects(artifact(jobs,'b',job.id,'movie'),{status:404})
  const next=await jobs.submit(user,request())
  const claim=await jobs.claim(agent)
  await jobs.progress(agent,next.id,claim.lease,{state:'uploading'})
  await complete(jobs,agent,next.id,claim.lease,report,movie)
  assert.deepEqual(await artifact(jobs,'a',next.id,'movie'),movie)
  await assert.rejects(artifact(jobs,'b',next.id,'movie'),{status:404})
  assert.equal((await jobs.cancel(user,next.id)).state,'completed')
})

test('valid individual blocks cannot publish a video with a different whole-file hash',async t=>{
  const folder=mkdtempSync(join(tmpdir(),'itsademo-integrity-'))
  t.after(()=>rmSync(folder,{recursive:true,force:true}))
  const jobs=await setup(t,localMedia(folder))
  const {id}=await jobs.submit(user,request())
  const {lease}=await jobs.claim(agent)
  const {report,movie}=files()
  const args=[agent,id,lease]
  await jobs.progress(...args,{state:'uploading'})
  const upload=await jobs.begin(...args,report)
  movie[8]^=1
  await jobs.part(...args,upload.id,0,sha(movie),movie)
  await assert.rejects(jobs.finish(...args,upload.id,report),{status:422})
  await assert.rejects(jobs.movie('a',id),{status:404})
  await assert.rejects(jobs.report('a',id),{status:404})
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
    async stage(ref,index,hash,bytes) {objects.set(objectKey(ref,'movie'),bytes)},
    async commit() {},
    async range(ref) {return objects.get(objectKey(ref,'movie'))},
    async get(ref,kind) {return objects.get(objectKey(ref,kind))},
    async put(ref,kind,bytes) {
      if (kind==='report' && failure==='report') throw Error('Upload failed')
      objects.set(objectKey(ref,kind),bytes)
      if (kind==='report' && failure==='cancel') await jobs.cancel(user,ref.job)
      if (kind==='report' && failure==='expire') now+=leaseMs
    },
    async remove(ref,kind) {
      if (failure==='report') throw Error('Storage unavailable')
      objects.delete(objectKey(ref,kind))
    }
  }
  const jobs=await setup(t,media,()=>now)
  const {report,movie}=files()
  for (failure of ['report','cancel','expire']) {
    const {id}=await jobs.submit(user,request())
    const {lease}=await jobs.claim(agent)
    await jobs.progress(agent,id,lease,{state:'uploading'})
    await assert.rejects(complete(jobs,agent,id,lease,report,movie),{status:failure==='report'?503:409})
    await assert.rejects(artifact(jobs,'a',id,'movie'),{status:404})
    await assert.rejects(artifact(jobs,'a',id,'report'),{status:404})
    if (failure==='report') {
      assert.equal(objects.size,1)
      await jobs.progress(agent,id,lease,{state:'failed'})
      await jobs.cleanup()
      assert.equal(objects.size,1)
      failure='recovered'
      await jobs.cleanup()
    } else if (failure==='cancel') await jobs.progress(agent,id,lease,{state:'cancelled'})
    else assert.equal((await jobs.get('a',id)).state,'interrupted')
    await jobs.cleanup()
    assert.equal(objects.size,0)
  }
})

test('only the winning upload survives restart and corrupt downloads fail verification',async t=>{
  const folder=mkdtempSync(join(tmpdir(),'itsademo-objects-'))
  const store=localMedia(join(folder,'media'))
  const {db}=await fixture(t)
  await seed(db)
  let jobs=queue(db,Date.now,store)
  t.after(()=>rmSync(folder,{recursive:true,force:true}))
  await jobs.publish(user.workspace,revision)
  const {id}=await jobs.submit(user,request()),{lease}=await jobs.claim(agent)
  const {report,movie}=files()
  await jobs.progress(agent,id,lease,{state:'uploading'})
  const outcomes=await Promise.allSettled([1,2].map(()=>complete(jobs,agent,id,lease,report,movie)))
  assert.equal(outcomes.filter(o=>o.status==='fulfilled').length,1)
  jobs=queue(db,Date.now,store)
  await jobs.cleanup()
  assert.deepEqual(await artifact(jobs,'a',id,'movie'),movie)
  assert.deepEqual(JSON.parse(await artifact(jobs,'a',id,'report')),report)
  assert.ok(!JSON.stringify(await jobs.get('a',id)).includes('media_id'))
  assert.equal((await db.query('SELECT count(*)::int AS n FROM recording_files')).rows[0].n,1)
  for (const method of ['get','range']) {
    const read=store[method]
    store[method]=async(...args)=>{
      const bytes=await read(...args)
      bytes[0]^=1
      return bytes
    }
  }
  for (const kind of ['movie','report']) await assert.rejects(artifact(jobs,'a',id,kind),{status:503})
})

test('a lost response resumes from PostgreSQL and a seek verifies just the intersecting blocks',async t=>{
  const folder=mkdtempSync(join(tmpdir(),'itsademo-blocks-'))
  t.after(()=>rmSync(folder,{recursive:true,force:true}))
  const {db}=await fixture(t)
  await seed(db)
  const store=localMedia(folder)
  let jobs=queue(db,Date.now,store)
  await jobs.publish(user.workspace,revision)
  const {id}=await jobs.submit(user,request())
  const {lease}=await jobs.claim(agent)
  const args=[agent,id,lease]
  await jobs.progress(...args,{state:'uploading'})
  const movie=Buffer.alloc(8*blockSize+137,17)
  movie.write('0000ftyp')
  movie.write('crossing the boundary',blockSize-7)
  const path=join(folder,'test.mp4')
  writeFileSync(path,movie)
  const {report}=files()
  Object.assign(report.output,{bytes:movie.length,sha256:sha(movie)})
  const upload=await jobs.begin(...args,report)
  const first=movie.subarray(0,blockSize)
  await assert.rejects(jobs.part(...args,upload.id,1,sha(first),first),{status:409})
  await assert.rejects(jobs.part(agent,id,'wrong',upload.id,0,sha(first),first),{status:409})
  await assert.rejects(jobs.finish(...args,upload.id,report),{status:409})
  const sent=[],offsets=[]
  const result=await uploadRecording(async(action,body,headers)=>{
    if (action==='begin') {
      const current=await jobs.begin(...args,body.report)
      offsets.push(current.next)
      assert.equal(current.id,upload.id)
      return current
    }
    if (action==='finish') return jobs.finish(...args,body.id,body.report)
    const index=Number(headers['X-Block-Index'])
    sent.push(index)
    const response=await jobs.part(...args,headers['X-Upload-Id'],index,headers['X-Block-SHA256'],body)
    if (!index && sent.length===1) {
      jobs=queue(db,Date.now,store)
      assert.deepEqual(await jobs.part(...args,upload.id,0,sha(first),first),{next:1})
      const other=Buffer.from(first)
      other[8]^=1
      await assert.rejects(jobs.part(...args,upload.id,0,sha(other),other),{status:409})
      await assert.rejects(jobs.begin(...args,{...report,output:{...report.output,seconds:2}}),{status:409})
      assert.equal(Number((await jobs.list('a'))[0].percent),Math.floor(100*blockSize/movie.length))
      throw new TypeError('Lost connection')
    }
    return response
  },report,path,new AbortController().signal)
  assert.equal(result.state,'completed')
  assert.deepEqual(sent,[0,1,2,3,4,5,6,7,8])
  assert.deepEqual(offsets,[0,1])
  const video=await jobs.movie('a',id)
  const reads=[],range=store.range
  store.range=(ref,start,length)=>{reads.push(start);return range(ref,start,length)}
  assert.deepEqual(Buffer.concat(await Array.fromAsync(video.read(blockSize-7,blockSize+14))),
    movie.subarray(blockSize-7,blockSize+15))
  assert.deepEqual(reads,[0,blockSize])
  await db.query('UPDATE recording_files SET block_size=NULL,block_hashes=DEFAULT,movie_sha=NULL WHERE job=$1',[id])
  const legacy=await jobs.movie('a',id)
  assert.deepEqual(Buffer.concat(await Array.fromAsync(legacy.read(2,9))),movie.subarray(2,10))
})
