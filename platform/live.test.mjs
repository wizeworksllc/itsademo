import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter,once } from 'node:events'
import { PassThrough,Readable } from 'node:stream'
import { randomUUID } from 'node:crypto'
import { request } from 'node:http'
import { blank,step } from '../web/public/model.mjs'
import { customRevision } from './custom.mjs'
import { accept } from './runner.mjs'
import { sitePolicies,livePolicy,livePage,microsoftPolicy,jobPolicy,projectPolicies,resourcePolicy } from './live-sites.mjs'
import { liveProxy } from './live-proxy.mjs'
import { liveNetwork } from './live-network.mjs'
import { endpoint } from './private-channel.mjs'
import { controlRelay } from './control-relay.mjs'
import { connectionHints } from './connection-hints.mjs'
import { OPEN,CLOSE,END,DATA,CONTROL,frames } from './live-pipe.mjs'

const site='https://app.example',cdn='https://assets.example'
const policies=sitePolicies({[site]:[cdn]})
const [policy]=policies
const draft=blank()
draft.url=site+'/dashboard'
draft.scenes[0].steps=[step('assert','Projects','heading')]
const revision=customRevision(draft)
const job={protocol:2,kind:'record',id:randomUUID(),workspace:randomUUID(),target:'managed',device:null,
  project:'studio',revision:revision.id,draft:revision.draft,live:policy.id,storage:null,profile:false}
const acceptLive=(input,allowed=policies)=>accept(input,'http://127.0.0.1:4175',{target:'managed',previewPool:true},null,allowed)

test('sealed control rejects a different tab, revision, direction, tampering, replay and skipped commands',async()=>{
  const tab=await endpoint(),worker=await endpoint(),other=await endpoint()
  const input=await tab.connect(worker.publicKey,revision.id,'input')
  const output=await worker.connect(tab.publicKey,revision.id,'screen')
  const command=await input.seal({type:'text',value:'private'})
  assert.ok(!JSON.stringify(command).includes('private'))
  await assert.rejects(input.open(command))
  await assert.rejects((await other.connect(tab.publicKey,revision.id,'screen')).open(command))
  await assert.rejects((await worker.connect(tab.publicKey,'other','screen')).open(command))
  await assert.rejects(output.open({...command,box:command.box.slice(4)}))
  await assert.rejects(output.open(await input.seal({type:'check'})))
  assert.equal((await output.open(command)).value,'private')
  await assert.rejects(output.open(command))
  await output.seal('skipped')
  assert.equal(await input.open(await output.seal('latest')),'latest')
})

test('private preview expires when the tab stops polling and is erased on completion',async()=>{
  let now=0
  const relay=controlRelay({controlAuthor:()=> 'preparing',controlRunner:()=>{}},()=>now)
  const key=(await endpoint()).publicKey
  const packet={key,screen:{iv:'a'.repeat(16),box:'b'.repeat(24),seq:1}}
  const publish=()=>relay.publish(null,'id','lease',packet)
  await publish()
  now=20001
  await assert.rejects(publish(),{status:409})
  await relay.publish(null,'id','lease',{done:true})
  assert.deepEqual(await relay.poll(null,'id',{after:0}),{state:'preparing'})
  relay.close()
})

test('editor wakes both directions without republishing unchanged screens or duplicating input',async t=>{
  const relay=controlRelay({controlAuthor:()=> 'preparing',controlRunner:()=>{}})
  t.after(()=>relay.close())
  const key=(await endpoint()).publicKey
  const envelope=seq=>({seq,iv:'a'.repeat(16),box:'b'.repeat(24)})
  const publish=packet=>relay.publish(null,'id','lease',{key,...packet})
  const poll=body=>relay.poll(null,'id',body)
  await publish({screen:envelope(1)})
  const reading=poll({after:1,wait:true})
  const listening=publish({repeat:1,hold:250})
  await new Promise(resolve=>setImmediate(resolve))
  assert.deepEqual(await poll({after:1,input:envelope(1),sendOnly:true}),{state:'preparing'})
  assert.deepEqual(await listening,{fast:true,inputs:[envelope(1)]})
  assert.deepEqual(await publish({screen:envelope(2)}),{inputs:[]})
  assert.deepEqual(await reading,{fast:true,state:'preparing',key,screen:envelope(2)})
  await assert.rejects(publish({repeat:1,hold:100}),{status:409})
  await assert.rejects(publish({repeat:2,hold:251}),{status:400})
  const closed=assert.rejects(poll({after:2,wait:true}),{status:409})
  const dropped=assert.rejects(publish({repeat:2,hold:250}),{status:409})
  await new Promise(resolve=>setImmediate(resolve))
  relay.drop('id')
  await Promise.all([closed,dropped])
  await assert.rejects(publish({repeat:2,hold:100}),{status:409})
})

test('temporary Microsoft destinations require a private session and a matching supervisor policy',async()=>{
  const extra=microsoftPolicy(policy),controller=(await endpoint()).publicKey
  const request={...job,controller,live:extra.id}
  const run=(input,enabled=true)=>accept(input,'',{target:'managed',previewPool:true},null,policies,false,enabled)
  assert.deepEqual(run(request),job.draft)
  assert.throws(()=>run(request,false))
  assert.throws(()=>run({...request,controller:null}))
  assert.equal(jobPolicy(policy,true,{...request,live:policy.id}),policy)
  assert.equal(jobPolicy(policy,true,{...request,live:'1'.repeat(64)}),null)
  assert.notEqual(extra.id,microsoftPolicy(sitePolicies({[site]:[]})[0]).id)
  assert.equal(microsoftPolicy(sitePolicies({[site]:[extra.signin[0]]})[0]),null)
})

test('the supervisor destroys temporary TLS connections and refuses to reopen them before capture',async()=>{
  const extra=microsoftPolicy(policy),sockets=[]
  const open=()=>{const socket=new PassThrough();socket.setTimeout=()=>{};sockets.push(socket);return socket}
  const provider=policy.origins.length
  const input=Readable.from([frame(OPEN,1,[0]),frame(OPEN,2,[provider]),
    frame(CONTROL,1,JSON.stringify({done:true})),frame(OPEN,3,[provider]),frame(END)])
  const output=new PassThrough()
  await collect(liveNetwork(input,output,extra,AbortSignal.timeout(3000),async()=>['93.184.216.34'],open,async()=>{
    assert.equal(sockets[0].destroyed,false)
    assert.equal(sockets[1].destroyed,true)
    return {}
  }))
  assert.equal(sockets.length,2)
  assert.ok(sockets.every(socket=>socket.destroyed))
})

test('public mode derives exactly the starting origin and rejects local or literal addresses',()=>{
  const single=livePolicy([],revision,true)
  assert.deepEqual(single.origins,[site])
  assert.equal(livePolicy([],revision),null)
  assert.deepEqual(livePolicy(policies,revision,true),policy)
  const agent={target:'managed',previewPool:true}
  assert.deepEqual(accept({...job,live:single.id},'',agent,null,[],true),job.draft)
  assert.throws(()=>accept(job,'',agent,null,[],true))
  for (const url of ['https://127.0.0.1/','http://localhost/','https://[::1]/','https://169.254.169.254/',
    'https://example.local/','https://intranet/'])
    assert.equal(livePolicy([],customRevision({...draft,url}),true),null)
})

test('live approval binds an exact site, its dependencies, a fresh session and the reviewed revision',()=>{
  for (const origin of ['http://app.example','https://*.example','https://user@app.example',site+'/',site+'/app',
    site+':444','https://localhost','https://127.1','https://[::1]','https://test.internal']) {
    assert.throws(()=>sitePolicies({[origin]:[]}))
    assert.throws(()=>sitePolicies({[site]:[origin]}))
  }
  assert.deepEqual(acceptLive(job),revision.draft)
  for (const change of [{live:null},{snapshot:policy.id},{profile:true},{storage:'local'},{storage:'workspace'},
    {revision:'a'.repeat(64)},{target:'device'},{draft:{...job.draft,url:cdn}}])
    assert.throws(()=>acceptLive({...job,...change}))
  for (const allowed of [[],sitePolicies({[site]:[]}),sitePolicies({[site]:[cdn,'https://more.example']})])
    assert.throws(()=>acceptLive(job,allowed))
  assert.equal(livePolicy(policies,customRevision({...draft,url:cdn})),null)
})

function frame(type,id=0,data=[]) {
  const header=Buffer.alloc(7)
  header[0]=type
  header.writeUInt16BE(id,1)
  header.writeUInt32BE(data.length,3)
  return Buffer.concat([header,Buffer.from(data)])
}
const collect=async iterable=>Buffer.concat(await Array.fromAsync(iterable))

test('arbitrarily split relay messages end before the unmodified movie and evidence stream',async()=>{
  const body=Buffer.from([0,255,3,0,8,9])
  const stream=Buffer.concat([frame(OPEN,1,[0]),frame(DATA,1,[0,1,2]),frame(CLOSE,1),frame(END),body])
  for (const chunks of [[stream],Array.from(stream,byte=>Buffer.from([byte]))]) {
    const packets=await Array.fromAsync(frames(chunks))
    assert.deepEqual(packets.slice(0,4).map(p=>p.type),[OPEN,DATA,CLOSE,END])
    assert.deepEqual(Buffer.concat(packets.slice(4)),body)
  }
  for (const bad of [frame(OPEN,1),frame(OPEN,0,[1]),frame(OPEN,257,[1]),frame(DATA,1,Buffer.alloc(65537)),
    frame(15,1),frame(END,1),frame(CLOSE,1),Buffer.alloc(3)])
    await assert.rejects(Array.fromAsync(frames([bad])))
})

test('host refuses unknown destinations and nonpublic DNS answers before connecting',async()=>{
  let calls=0
  const dial=()=>{calls++;throw Error('Unexpected connection')}
  const run=(input,resolve)=>collect(liveNetwork(Readable.from(input),new PassThrough(),policy,
    AbortSignal.timeout(2000),resolve,dial))
  await assert.rejects(run([frame(OPEN,1,[2])],()=>assert.fail('Unexpected DNS')))
  for (const ip of ['10.10.0.1','127.0.0.1','169.254.169.254','168.63.129.16','::1','100.64.0.2']) {
    await run([frame(OPEN,1,[0]),frame(END)],async()=>['93.184.216.34',ip])
  }
  assert.equal(calls,0)
})

test('website traffic continues during a pending browser input request',async()=>{
  const input=new PassThrough(),output=new PassThrough()
  const pending=Promise.withResolvers(),opened=Promise.withResolvers()
  const relay=collect(liveNetwork(input,output,policy,AbortSignal.timeout(3000),async()=>['93.184.216.34'],()=>{
    const socket=new PassThrough()
    socket.setTimeout=()=>{}
    opened.resolve()
    return socket
  },()=>pending.promise))
  input.write(frame(CONTROL,1,JSON.stringify({hold:180})))
  input.write(frame(OPEN,1,[0]))
  const timeout=setTimeout(()=>opened.reject(Error('Site traffic stalled')),1500)
  try{await opened.promise}finally{clearTimeout(timeout)}
  const response=once(output,'data')
  pending.resolve({inputs:[]})
  assert.equal((await response)[0][0],CONTROL)
  input.end(frame(END))
  await relay
})

test('host pins one public result per origin for the entire take and closes sockets on cancellation',async()=>{
  let resolutions=0
  const input=new PassThrough(),output=new PassThrough(),controller=new AbortController(),sockets=[]
  const resolve=async host=>{
    assert.equal(host,'app.example.')
    resolutions++
    return ['93.184.216.34']
  }
  const opened=Promise.withResolvers()
  const relay=collect(liveNetwork(input,output,policy,controller.signal,resolve,({host,port,signal})=>{
    assert.equal(host,'93.184.216.34')
    assert.equal(port,443)
    assert.equal(signal,controller.signal)
    const socket=new PassThrough()
    socket.setTimeout=()=>{}
    sockets.push(socket)
    if (sockets.length===2) opened.resolve()
    return socket
  }))
  input.write(frame(OPEN,1,[0]))
  input.write(frame(OPEN,2,[0]))
  await opened.promise
  controller.abort()
  input.end(frame(END))
  await assert.rejects(relay,{name:'AbortError'})
  assert.equal(resolutions,1)
  assert.ok(sockets.every(socket=>socket.destroyed))
})

test('container proxy refuses unapproved tunnels and plain HTTP without forwarding a byte',async()=>{
  const input=new PassThrough(),output=new PassThrough()
  const proxy=await liveProxy(policy.origins,input,output)
  try {
    for (const [method,path] of [['CONNECT','other.example:443'],['CONNECT','app.example:80'],
      ['CONNECT','127.0.0.1:443'],['GET','http://app.example/']]) {
      const req=request(proxy.server,{method,path,agent:false})
      const response=once(req,method==='CONNECT'?'connect':'response')
      req.end()
      const [res,socket]=await response
      socket?.destroy()
      res.resume()
      assert.equal(res.statusCode,403)
    }
    assert.equal(output.readableLength,0)
  } finally {
    input.end(frame(END))
    await proxy.close()
  }
})

test('private windows cannot nest, leave approved origins or survive the start of capture',async()=>{
  const extra=microsoftPolicy(policy),[provider,asset]=extra.signin
  for (const mode of ['second','after','asset','unknown','download','opener']) {
    const context=new EventEmitter(),page=new EventEmitter()
    let blocked=false
    context.route=async()=>{}
    context.close=async()=>{}
    page.mainFrame=()=>page
    const check=await livePage(context,page,extra,()=>{blocked=true},{documents:1})
    const popup=new EventEmitter()
    popup.mainFrame=()=>popup
    popup.opener=async()=>mode==='opener'?null:page
    popup.isClosed=()=>false
    popup.url=()=>provider+'/authorize'
    assert.throws(check.finishSignIn)
    context.emit('page',popup)
    await Promise.resolve()
    assert.equal(check.current().tab,popup)
    assert.throws(check.finishSignIn)
    if (mode==='second') context.emit('page',new EventEmitter())
    if (mode==='download') popup.emit('download')
    if (mode==='after') {
      popup.emit('close')
      check.finishSignIn()
      check()
      page.url=()=>provider+'/authorize'
      page.emit('framenavigated',page)
    }
    if (mode==='asset' || mode==='unknown') {
      popup.url=()=>mode==='asset'?asset+'/login':'https://other.example/'
      popup.emit('framenavigated',popup)
    }
    assert.ok(blocked,mode)
    assert.throws(check)
  }
})

test('project sites are exact, independent of ordering and subordinate to operator settings',()=>{
  const api='https://api.example',origins=[site,cdn,api]
  const approved=resourcePolicy(site,[cdn,api])
  assert.deepEqual(approved,resourcePolicy(site,[api,cdn]))
  assert.equal(projectPolicies(policies,site,origins),policies)
  assert.deepEqual(projectPolicies([],api,origins),[])
  assert.deepEqual(projectPolicies([],site,origins),[approved])
  assert.throws(()=>acceptLive({...job,live:approved.id,origins}))
  for (const value of [null,api,[api,api],[site],['http://api.example'],[api+'/secret'],[api+'?token=secret'],
    ['https://127.0.0.1'],['https://db.internal'],['https://login.microsoftonline.com'],['https://accounts.google.com'],
    ['https://*.example'],['https://a:b@api.example'],[api+':8443'],Array.from({length:16},(_,i)=>'https://host'+i+'.example')])
    assert.throws(()=>resourcePolicy(site,value))
})

test('the sample store can load prices and photos independently on each new preview',async()=>{
  const price='https://api.shop.example',photo='https://images.shop.example'
  for (const approved of [[],[price],[photo],[price,photo]]) {
    const context=new EventEmitter(),page=new EventEmitter()
    let route
    context.route=async(_,callback)=>{route=callback}
    const guard=await livePage(context,page,resourcePolicy('https://shop.example',approved),assert.fail,{blockedResources:0})
    for (const [origin,type] of [[price,'fetch'],[photo,'image']]) {
      let loaded
      await route({request:()=>({url:()=>origin+'/product/1',resourceType:()=>type,isNavigationRequest:()=>false}),
        continue:async()=>{loaded=true},abort:async()=>{loaded=false}})
      assert.equal(loaded,approved.includes(origin))
    }
    assert.deepEqual(guard.blocked(),[{origin:price,kinds:['API']},{origin:photo,kinds:['image']}]
      .filter(item=>!approved.includes(item.origin)))
  }
})

test('blocked requests suggest only bounded site names and types, without paths or credentials',async()=>{
  const context=new EventEmitter(),page=new EventEmitter()
  let route
  context.route=async(_,handler)=>{route=handler}
  const guard=await livePage(context,page,policy,assert.fail,{documents:1,blockedResources:0})
  const deny=(url,type)=>route({request:()=>({url:()=>url,resourceType:()=>type,isNavigationRequest:()=>false}),
    continue:assert.fail,abort:async()=>{}})
  await deny('https://api.example/customer/secret?key=private','fetch')
  await deny('https://api.example/private','xhr')
  await deny('https://api.example/icon','image')
  await deny('https://user:secret@secret.example/','fetch')
  await deny('https://login.microsoftonline.com/private','script')
  await deny('https://localhost/private','image')
  assert.deepEqual(guard.blocked(),[{origin:'https://api.example',kinds:['API','image']}])
  for (let i=0;i<25;i++) await deny('https://img'+i+'.example/photo','image')
  assert.equal(guard.blocked().length,15)
  guard.beginCapture()
  assert.deepEqual(guard.blocked(),[])
  await deny('https://catalog.example/items','fetch')
  assert.deepEqual(guard.blocked(),[{origin:'https://catalog.example',kinds:['API']}])
})

test('temporary blocked sites require the original author, project, revision and live policy',t=>{
  let now=0
  const hints=connectionHints(()=>now)
  t.after(()=>hints.close())
  const source={site,author:'a',workspace:'w',project:'p'}
  const user={id:'a',workspace:'w',project:'p'}
  const item={origin:'https://api.example',kinds:['API']}
  const take={...job,state:'completed'}
  const get=(changes={},account=user)=>hints.available({...take,...changes},account,revision.id,policy,null)
  for (const invalid of [{origin:item.origin+'/private'},{origin:site},{origin:'https://localhost'},
    {kinds:['secret']},{kinds:['font','font']},{origin:'https://login.microsoftonline.com'}])
    assert.throws(()=>hints.save(job.id,source,[{...item,...invalid}]),{status:400})
  hints.save(job.id,source,[{...item,details:'not retained'},{origin:cdn,kinds:['script']}])
  assert.deepEqual(get(),[item])
  assert.deepEqual(get({state:'failed'}),[item])
  for (const changes of [{state:'preparing'},{state:'cancelled'},{state:'interrupted'},{id:'other'},
    {revision:'other'},{live:'other'}]) assert.deepEqual(get(changes),[])
  for (const changes of [{id:'other'},{workspace:'other'},{project:'other'}])
    assert.deepEqual(get({},{...user,...changes}),[])
  hints.changed('w','other')
  assert.deepEqual(get(),[item])
  hints.changed('w','p')
  assert.deepEqual(get(),[])
  hints.save(job.id,source,[item])
  now+=30*60*1000
  assert.deepEqual(get(),[])
})

test('live navigation cannot promote an asset origin to a document or continue after a popup',async()=>{
  for (const destination of [cdn,'http://app.example/','https://other.example/','file:///','popup','download']) {
    const context=new EventEmitter(),page=new EventEmitter()
    let blocked=false,route
    context.route=async(_,handler)=>{route=handler}
    context.close=async()=>{}
    page.mainFrame=()=>page
    const verify=await livePage(context,page,policy,()=>{blocked=true},{documents:1,blockedResources:0})
    const run=async url=>{
      let action
      await route({request:()=>({url:()=>url,isNavigationRequest:()=>false}),
        continue:async()=>{action='allowed'},abort:async()=>{action='denied'}})
      return action
    }
    assert.equal(await run(cdn+'/main.js'),'allowed')
    assert.equal(await run('https://other.example/'),'denied')
    verify()
    if (destination==='popup') context.emit('page')
    else if (destination==='download') page.emit('download')
    else {
      page.url=()=>destination
      page.emit('framenavigated',page)
    }
    assert.equal(blocked,true)
    assert.throws(verify)
  }
})
