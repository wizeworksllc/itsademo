// Disposable Workspace, real SDK client, real paired CLI and local MP4.
import assert from 'node:assert/strict'
import {randomUUID,randomBytes,createHash} from 'node:crypto'
import {mkdtemp,readFile,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {setTimeout as wait} from 'node:timers/promises'
import {chromium} from 'playwright'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import {start} from '../platform/dev.mjs'
import {fixture} from '../platform/fixtures.mjs'
import {devices} from '../platform/devices.mjs'
import {listen} from '../platform/runner.mjs'
import {sha} from '../platform/jobs.mjs'
import {action,submit,nav} from '../platform/workspace-qa.mjs'
import {starter} from '../web/public/brand-kit.mjs'
import {storeReady} from './store-check.mjs'

const folder=await mkdtemp(join(tmpdir(),'itsademo-workspace-mcp-'))
const {db,config,close}=await fixture()
const sessions=[],stop=new AbortController()
let server,browser,worker
try{
  server=await start({folder,database:config,port:0,workers:false})
  const {origin}=server,url=new URL(origin+'/mcp')
  browser=await chromium.launch({channel:'chrome',headless:true,chromiumSandbox:true})
  const page=await browser.newPage({viewport:{width:1440,height:900}})
  page.setDefaultTimeout(7000)
  const email='assistant@example.com',password=randomUUID()
  const auth=path=>page.request.post(origin+'/api/auth/'+path,{headers:{origin},data:{email,password,name:'Tester'}})
  assert.ok((await auth('sign-up/email')).ok())
  await db.query('UPDATE "user" SET "emailVerified"=true WHERE email=$1',[email])
  assert.ok((await auth('sign-in/email')).ok())
  await page.goto(origin+'/workspace')
  await nav(page,'Settings')
  await action(page,'mcp')
  await page.waitForSelector('#prompt [data-mcp-url]')
  assert.equal(await page.inputValue('#prompt [data-mcp-url]'),url.href)
  await submit(page)
  await page.fill('#prompt [name=name]','Test connection')
  for(const permission of ['edit','record','videos'])await page.check('#prompt [name='+permission+']')
  await submit(page)
  const key=await page.inputValue('#prompt [data-key]')
  assert.ok(key.startsWith('iad_mcp_'))
  await page.setViewportSize({width:360,height:800})
  assert.ok(await page.locator('#prompt').evaluate(box=>box.scrollWidth<=box.clientWidth))
  await page.setViewportSize({width:1440,height:900})
  await submit(page)
  const bearer=value=>({Authorization:'Bearer '+value})
  const dbGrant=(await db.query('SELECT * FROM mcp_connections')).rows[0]
  assert.ok(!JSON.stringify(dbGrant).includes(key))
  const user={workspace:dbGrant.workspace,id:dbGrant.owner_id}
  const projectId=(await db.query('SELECT id FROM projects LIMIT 1')).rows[0].id
  const api=async(path,data={},workspace=user.workspace,project=projectId)=>{
    const rsp=await page.request.post(origin+'/v1/'+path,{headers:{origin,'X-Itsademo':'preview','X-Workspace':workspace,'X-Project':project},data})
    assert.ok(rsp.ok(),path+' '+rsp.status())
    return rsp.json()
  }
  assert.equal((await page.request.post(url.href,{data:{}})).status(),401)
  // One origin: the endpoint, its metadata and sign-in share it.
  const metadata=origin+'/.well-known/oauth-protected-resource/mcp'
  assert.ok((await fetch(url,{method:'POST'})).headers.get('www-authenticate').includes(`resource_metadata="${metadata}"`))
  assert.equal((await (await fetch(metadata)).json()).resource,url.href)
  assert.equal((await fetch(url,{method:'POST',headers:{...bearer(key),origin:'https://foreign.example'}})).status,403)
  assert.equal((await fetch(url,{method:'POST',headers:bearer(sha(randomUUID()))})).status,401)
  const connect=async token=>{
    const client=new Client({name:'itsademo-workspace-check',version:'1'})
    await client.connect(new StreamableHTTPClientTransport(url,{requestInit:{headers:bearer(token)}}))
    sessions.push(client)
    return client
  }
  const client=await connect(key)
  const {tools}=await client.listTools()
  assert.equal(tools.length,12)
  storeReady(tools)
  const hints=name=>tools.find(t=>t.name===name).annotations
  assert.equal(hints('get_scenario').readOnlyHint,true)
  assert.equal(hints('create_scenario').readOnlyHint,false)
  assert.equal(hints('update_scenario').destructiveHint,true)
  assert.ok(hints('request_recording').destructiveHint&&hints('request_recording').openWorldHint)
  const call=async(name,args={},fail=false,via=client)=>{
    const result=await via.callTool({name,arguments:args})
    if(fail){assert.ok(result.isError,name+' should fail');return}
    assert.ok(!result.isError,name+': '+(result.isError?result.content[0].text:''))
    return result.structuredContent
  }
  const reader=await api('mcp/create',{name:'Read only',permissions:[],days:7})
  const limited=await connect(reader.key)
  assert.equal((await limited.listTools()).tools.length,5)
  assert.ok(!(await call('list_scenarios')).scenarios.length)
  const project={name:'Local demonstration',url:origin+'/forma.html',scenes:[{name:'Open',steps:[{action:'pause',duration:1100}]}]}
  const {scenarioId}=await call('create_scenario',{project})
  const first=await call('get_scenario',{scenarioId},false,limited)
  assert.equal(first.version,1)
  const edit={scenarioId,version:1,project:{...first.project,name:'Updated example'}}
  await assert.rejects(call('update_scenario',edit,false,limited))
  assert.equal((await call('update_scenario',edit)).version,2)
  await call('update_scenario',edit,true)
  assert.equal((await call('list_scenarios')).scenarios[0].name,edit.project.name)
  const kit={...starter,name:'Assistant test brand'}
  for(const key of ['logo','mark']){
    const file=key==='logo'?'full':'mark'
    kit[key]='data:image/png;base64,'+(await readFile(new URL('../images/logo-'+file+'.png',import.meta.url))).toString('base64')
  }
  const {brands}=await api('brands/save',{kit,version:(await api('brands/library')).version})
  const branded=await api('projects/create',{draft:project,brandId:brands[0].id})
  const item=await call('get_scenario',{scenarioId:branded.project})
  assert.equal(item.brand,kit.name)
  await call('update_scenario',{scenarioId:item.scenarioId,version:item.version,project:{...item.project,name:'Branded demo'}})
  assert.equal((await call('get_scenario',{scenarioId:item.scenarioId})).brand,kit.name)
  const other=await api('workspaces/create',{name:'Elsewhere'})
  const otherProject=(await db.query('SELECT id FROM projects WHERE workspace=$1',[other.workspace])).rows[0].id
  const otherKey=await api('mcp/create',{name:'Other',permissions:['videos'],days:7},other.workspace,otherProject)
  const elsewhere=await connect(otherKey.key)
  await call('get_scenario',{scenarioId},true,elsewhere)
  console.log('Key creation, sign-in isolation, scopes, shared draft format, edit conflict and workspace isolation passed.')

  const browserKey=sha(randomUUID())
  const {id:browserId}=await api('browsers/pair',{name:'Lab browser',hash:sha(browserKey)})
  const request={scenarioId,version:2,deviceType:'browser',deviceId:browserId,requestId:randomUUID()}
  await call('request_recording',{...request,version:1},true)
  const approval={key:browserKey,id:browserId,connection:dbGrant.id,nonce:randomUUID(),version:2}
  const approve=(action,params={})=>api('browsers/'+action,{...approval,...params},user.workspace,scenarioId)
  const auto={...request,unattended:true,requestId:randomUUID()}
  await call('request_recording',auto,true)
  await assert.rejects(approve('arm',{key:sha('wrong')}),/403/)
  await assert.rejects(approve('arm',{version:1}),/409/)
  await approve('arm')
  assert.ok((await approve('poll')).waiting)
  const secondary=await api('mcp/create',{name:'Second recorder',permissions:['record'],days:7})
  const secondClient=await connect(secondary.key)
  assert.equal((await call('list_devices',{},false,secondClient)).devices[0].preapproved,undefined)
  await call('request_recording',auto,true,secondClient)
  await assert.rejects(approve('arm',{nonce:randomUUID()}),/409/)
  await assert.rejects(approve('poll',{nonce:randomUUID()}),/409/)
  assert.equal((await call('list_devices')).devices[0].preapproved.scenarioId,scenarioId)
  await call('request_recording',request,true)
  assert.equal((await call('request_recording',auto)).state,'dispatched')
  await call('request_recording',{...auto,unattended:false},true)
  await call('request_recording',{...auto,requestId:randomUUID()},true)
  assert.ok((await approve('poll')).ticket)
  await assert.rejects(approve('poll'),/409/)
  assert.equal((await call('request_recording',auto)).state,'starting')
  await call('request_recording',{...auto,requestId:randomUUID()},true)
  await approve('arm')
  const cancelled={...auto,requestId:randomUUID()}
  await call('request_recording',cancelled)
  await approve('disarm')
  assert.equal((await call('request_recording',cancelled)).state,'declined')
  await approve('arm')
  await db.query('UPDATE browser_approvals SET seen=0 WHERE device=$1',[browserId])
  await call('request_recording',{...auto,requestId:randomUUID()},true)
  await assert.rejects(approve('poll'),/409/)
  await approve('arm',{connection:secondary.id})
  await call('request_recording',auto,false,secondClient)
  await api('mcp/revoke',{id:secondary.id})
  await assert.rejects(approve('poll',{connection:secondary.id}),/403/)
  assert.equal((await call('list_devices')).devices[0].busy,false)
  console.log('Single-use browser preapproval, expiry, connection isolation, cancellation and revocation passed.')
  const saved=await approve('arm',{remember:'scenario'})
  const trusted=async()=> (await call('list_devices')).devices[0].preapproved
  const another={...auto,scenarioId:item.scenarioId,version:2,requestId:randomUUID()}
  assert.equal((await trusted()).scope,'scenario')
  await call('request_recording',another,true)
  const relink=randomUUID()
  await approve('arm',{trust:saved.trust,nonce:relink})
  await assert.rejects(approve('poll'),/409/)
  await approve('disarm',{nonce:relink})
  assert.equal(await trusted(),undefined)
  await approve('arm',{trust:saved.trust})
  await assert.rejects(approve('arm',{remember:'device',origin}),/409/)
  for(let n=0;n<2;n++){
    const repeat={...auto,requestId:randomUUID()}
    assert.equal((await call('request_recording',repeat)).state,'dispatched')
    const take=await approve('poll')
    assert.equal(take.draft.url,project.url)
    assert.equal(take.project,scenarioId)
    assert.equal(await trusted(),undefined)
    await assert.rejects(approve('arm',{trust:randomUUID()}),/409/)
    await approve('arm',{trust:saved.trust})
    assert.equal((await call('request_recording',repeat)).state,'starting')
  }
  await approve('untrust',{trust:saved.trust})
  await assert.rejects(approve('arm',{trust:saved.trust}),/409/)
  await assert.rejects(approve('arm',{remember:'device',origin:'https://wrong.test'}),/409/)
  const broad=await approve('arm',{remember:'device',origin})
  assert.equal((await trusted()).origin,origin)
  assert.equal((await trusted()).scope,'device')
  const outside=await call('create_scenario',{project:{...project,name:'Outside',url:'https://example.org/'}})
  await call('request_recording',{...auto,requestId:randomUUID(),scenarioId:outside.scenarioId,version:1},true)
  assert.equal((await call('request_recording',another)).state,'dispatched')
  assert.equal((await approve('poll')).project,item.scenarioId)
  await approve('arm',{trust:broad.trust,origin})
  const reserved={...auto,requestId:randomUUID()}
  await call('request_recording',reserved)
  await approve('untrust',{trust:broad.trust})
  assert.equal((await call('request_recording',reserved)).state,'declined')
  await assert.rejects(approve('poll'),/409/)
  const elsewhereApproval={...approval,version:1,nonce:randomUUID(),remember:'scenario'}
  const savedOutside=await api('browsers/arm',elsewhereApproval,user.workspace,outside.scenarioId)
  await call('update_scenario',{scenarioId:outside.scenarioId,version:1,project:{...project,name:'Edited outside'}})
  assert.equal(await trusted(),undefined)
  assert.equal((await approve('list'))[0].trust,null)
  await assert.rejects(api('browsers/arm',{...approval,trust:savedOutside.trust},user.workspace,outside.scenarioId),/409/)
  const scoped=await api('mcp/create',{name:'Scoped recording',permissions:['record'],days:7})
  await approve('arm',{connection:scoped.id,remember:'device',origin})
  assert.equal(await trusted(),undefined)
  await call('request_recording',{...auto,requestId:randomUUID()},true)
  await api('mcp/revoke',{id:scoped.id})
  assert.equal((await approve('list'))[0].trust,null)
  console.log('Repeat scenario, relink, version invalidation, same-site device dispatch, origin boundary and revocation passed.')
  const pending=await call('request_recording',request)
  assert.equal(pending.state,'awaiting_approval')
  assert.deepEqual(await call('request_recording',request),pending)
  const presence={key:browserKey,id:browserId}
  await db.query('UPDATE browser_devices SET last_seen=0 WHERE id=$1',[browserId])
  await assert.rejects(api('browsers/presence',{...presence,key:sha('wrong')}),/403/)
  await assert.rejects(api('browsers/presence',presence,other.workspace,otherProject),/403/)
  const waiting=()=>call('get_recording_status',{requestId:request.requestId})
  assert.equal((await waiting()).deviceOnline,false)
  await api('browsers/presence',presence)
  const seen=await waiting()
  assert.equal(seen.state,'awaiting_approval')
  assert.equal(seen.deviceOnline,true)
  assert.equal(seen.checkedInSinceRequest,true)
  await call('request_recording',{...request,requestId:randomUUID()},true)
  const [device]=await api('browsers/list')
  await api('browsers/cancel',{id:device.id,request:device.request.id})
  assert.equal((await call('get_recording_status',{requestId:request.requestId})).state,'declined')
  assert.equal((await db.query('SELECT id FROM jobs')).rowCount,0)
  const trace={...request,requestId:randomUUID()}
  await call('request_recording',trace)
  const [paired]=await api('browsers/list')
  assert.equal(paired.request.tracked,true)
  const ticket=paired.request.id
  await api('browsers/open',{id:browserId,request:ticket,key:browserKey},user.workspace,scenarioId)
  const status=()=>call('get_recording_status',{requestId:trace.requestId})
  const progress=update=>api('mcp/progress',{ticket,...update},user.workspace,scenarioId)
  await api('mcp/progress',{ticket,phase:'linking',sequence:10},other.workspace,otherProject)
  assert.equal((await status()).state,'opened')
  await progress({phase:'recording',step:1,total:2,sequence:2})
  await progress({phase:'linking',sequence:1})
  assert.equal((await status()).state,'recording')
  await db.query('UPDATE mcp_requests SET observed=observed-95000 WHERE ticket=$1',[ticket])
  assert.equal((await status()).stalled,true)
  await assert.rejects(progress({phase:'failed',issue:'private page contents',sequence:3}),/400/)
  await progress({phase:'failed',step:2,total:2,issue:'target',sequence:4})
  const failed=await status()
  assert.equal(failed.state,'failed')
  assert.equal(failed.step,2)
  assert.equal(failed.issue,'target')
  assert.equal(failed.stalled,false)
  console.log('Ordered, scoped recording progress, stalled takes and sanitized failure details passed.')
  await progress({phase:'starting',step:1,total:2,issue:'start_frame',sequence:5})
  const starting=await status()
  assert.equal(starting.state,'starting')
  assert.equal(starting.startupStage,'frame')
  assert.equal(starting.issue,undefined)
  await assert.rejects(progress({phase:'starting',issue:'start_frame_timeout',sequence:6}),/400/)
  await assert.rejects(progress({phase:'failed',issue:'start_private_timeout',sequence:6}),/400/)
  await progress({phase:'failed',step:1,total:2,issue:'start_frame_timeout',sequence:7})
  const timeout=await status()
  assert.equal(timeout.state,'failed')
  assert.equal(timeout.startupFailure,'timeout')
  assert.equal(timeout.startupStage,'frame')
  assert.match(timeout.instructions,/first video frame/)
  assert.equal(timeout.step,1)
  const links=devices(db)
  const {code,poll}=await links.start('QA computer')
  const {id}=await links.review(user,code)
  await links.decide(user,id,true)
  const token=randomBytes(32).toString('hex')
  await links.activate(poll,user.workspace,sha(token))
  const agent=await links.authenticate(token,true)
  const list=await call('list_devices')
  assert.equal(list.devices.length,2)
  assert.ok(list.devices.find(d=>d.deviceType==='cli'&&d.deviceId===id&&d.online))
  const requestId=randomUUID(),take={...request,deviceType:'cli',deviceId:id,requestId}
  const queued=await call('request_recording',take)
  assert.equal(queued.state,'queued')
  assert.equal((await call('request_recording',take)).recordingId,queued.recordingId)
  await call('request_recording',{...take,requestId:randomUUID()},true)
  assert.ok((await call('list_devices')).devices.find(d=>d.deviceId===id).busy)
  assert.equal((await db.query('SELECT id FROM jobs')).rowCount,1)
  await call('get_recording',{recordingId:queued.recordingId},true)
  let approvals=0
  worker=listen({origin,token,agent,approveTake:async job=>{
    assert.equal(job.id,queued.recordingId)
    assert.equal(job.storage,'workspace')
    assert.equal(job.profile,false)
    approvals++
    return true
  }},stop.signal).catch(error=>{if(!stop.signal.aborted)throw error})
  let done
  for(let n=0;n<100;n++){
    await wait(500)
    done=await call('get_recording_status',{requestId})
    if(['completed','failed','interrupted','declined'].includes(done.state))break
  }
  assert.equal(approvals,1)
  assert.equal(done.state,'completed')
  assert.equal((await call('list_recordings',{scenarioId})).recordings[0].recordingId,done.recordingId)
  const video=await call('get_recording',{recordingId:done.recordingId})
  const download=async token=>fetch(video.downloadUrl,{headers:token?bearer(token):{}})
  assert.equal((await download()).status,401)
  assert.equal((await download(reader.key)).status,403)
  assert.equal((await download(otherKey.key)).status,404)
  const mp4=await download(key)
  assert.equal(mp4.status,200)
  assert.equal(createHash('sha256').update(Buffer.from(await mp4.arrayBuffer())).digest('hex'),video.checksum)
  const digest=createHash('sha256')
  const partUri=i=>video.resourceTemplate.replace('{part}',String(i))
  for(let i=0;i<video.parts;i++){
    const {contents}=await client.readResource({uri:partUri(i)})
    digest.update(Buffer.from(contents[0].blob,'base64'))
  }
  assert.equal(digest.digest('hex'),video.checksum)
  await assert.rejects(client.readResource({uri:partUri(video.parts)}))
  await assert.rejects(elsewhere.readResource({uri:partUri(0)}))
  await assert.rejects(limited.readResource({uri:partUri(0)}))
  console.log('Paired browser dispatch and decline, CLI confirmation, private upload, status and MP4 checksum passed.')
  await action(page,'mcp')
  await page.locator('#prompt [data-remove="'+dbGrant.id+'"]').click()
  await page.waitForSelector('#question:has-text("Revoke connection")')
  await submit(page)
  await page.waitForSelector('#prompt [data-mcp-url]')
  assert.equal((await download(key)).status,401)
  await db.query('UPDATE mcp_connections SET expires=0')
  assert.equal((await fetch(url,{method:'POST',headers:bearer(reader.key)})).status,401)
  console.log('Workspace revocation and expiration passed.')
} finally {
  stop.abort()
  await worker
  for(const session of sessions)await session.close()
  await browser?.close()
  await server?.close()
  await close()
  await rm(folder,{recursive:true,force:true})
}
