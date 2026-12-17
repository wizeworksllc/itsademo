import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID,randomBytes } from 'node:crypto'
import { cacheConfig,openCache } from './session-cache.mjs'
import { endpoint } from './private-channel.mjs'
import { controlRelay } from './control-relay.mjs'
import { connectionHints } from './connection-hints.mjs'

// Always use the loopback Compose cache. Each case has its own namespace.
async function clients(t) {
  const config={...await cacheConfig({},true),secret:randomBytes(32)}
  const first=await openCache(config)
  t.after(()=>first.close())
  const second=await openCache(config)
  t.after(()=>second.close())
  return [first,second]
}

test('shared cache requires explicit TLS credentials and separate encryption material',async()=>{
  assert.equal(await cacheConfig({}),undefined)
  const env={ITSADEMO_CACHE_URL:'rediss://:test@cache.example:6380',ITSADEMO_CACHE_KEY:randomBytes(32).toString('hex')}
  const settings=await cacheConfig(env)
  assert.equal(settings.socket.tls,true)
  assert.equal(settings.socket.rejectUnauthorized,true)
  assert.equal(settings.socket.servername,'cache.example')
  for (const url of [undefined,'redis://:test@cache.example:6380','rediss://cache.example:6380',
    env.ITSADEMO_CACHE_URL+'?tls=false',env.ITSADEMO_CACHE_URL+'/1'])
    await assert.rejects(cacheConfig({...env,ITSADEMO_CACHE_URL:url}))
  await assert.rejects(cacheConfig({...env,ITSADEMO_CACHE_KEY:'short'}))
  await assert.rejects(cacheConfig(env,true))
})

test('encrypted connection lists survive API restarts, reject swaps and stay separate from approvals',async t=>{
  const [first,second]=await clients(t)
  const a=connectionHints(Date.now,first),b=connectionHints(Date.now,second)
  const id=randomUUID(),site='https://shop.example'
  const source={site,author:'author',workspace:'w',project:'p',version:2}
  const user={...source,id:source.author}
  const job={id,state:'completed',revision:'r',live:'policy'}
  const live={id:job.live,origins:[site]}
  const items=[{origin:'https://api.shop.example',kinds:['API']}]
  const get=async (account=user)=> (await b.lookup([job],account,'r',live)).get(id)
  await a.save(id,source,items)
  t.after(()=>b.drop(id))
  await assert.rejects(b.save(id,source,items),{status:409})
  const name=first.name('hints',id)
  const box=await first.run(c=>c.get(name))
  assert.ok(!name.includes(id) && !box.includes('shop.example'))
  assert.equal(second.open(randomUUID(),box),undefined)
  assert.equal(second.open(id,'%%%%'+box.slice(4)),undefined)
  assert.equal((await b.lookup([{...job,updated:Date.now()-1800001}],user,'r',live)).size,0)
  const ttl=await first.run(c=>c.pTTL(name))
  assert.ok(ttl>0 && ttl<=1800000)
  a.close()
  first.close()
  assert.deepEqual(await get(),items)
  for (const changed of [{id:'other'},{project:'other'},{workspace:'other'},{version:3}])
    assert.equal(await get({...user,...changed}),undefined)
  await b.drop(id)
  assert.equal(await get(),undefined)
})

test('two private relays share encrypted frames and consume each queued input once',async t=>{
  const [first,second]=await clients(t)
  const id=randomUUID(),tab=await endpoint(),worker=await endpoint()
  const input=await tab.connect(worker.publicKey,'revision','input')
  const screen=await worker.connect(tab.publicKey,'revision','screen')
  const jobs={controlRunner:()=>{},controlAuthor:()=> 'preparing'}
  const a=controlRelay(jobs,Date.now,first),b=controlRelay(jobs,Date.now,second)
  const name=first.name('preview',id)
  const send=(relay,packet)=>relay.publish(null,id,null,{key:worker.publicKey,screen:packet})
  const poll=(relay,packet)=>relay.poll(null,id,{after:1,input:packet})
  const initial=await screen.seal({jpeg:'private screen'})
  assert.deepEqual(await send(a,initial),{inputs:[]})
  const view=await b.poll(null,id,{after:0})
  assert.deepEqual(await input.open(view.screen),{jpeg:'private screen'})
  assert.ok(!(await first.run(c=>c.hGet(name,'screen'))).includes('private screen'))
  await assert.rejects(send(b,initial),{status:409})
  const commands=[]
  for (let i=0;i<4;i++) {
    const packet=await input.seal({text:'private text '+i})
    commands.push(packet)
    await poll(i%2?a:b,packet)
  }
  await assert.rejects(poll(a,await input.seal({text:'overflow'})),{status:409})
  assert.ok(!(await first.run(c=>c.hGet(name,'input1'))).includes('private text'))
  const next=await screen.seal('next frame')
  const delivered=await send(b,next)
  assert.deepEqual(delivered.inputs,commands)
  for (const [i,packet] of delivered.inputs.entries()) assert.equal((await screen.open(packet)).text,'private text '+i)
  await assert.rejects(poll(b,commands[0]),{status:409})
  assert.deepEqual(await send(a,await screen.seal('third frame')),{inputs:[]})
  const ttl=await first.run(c=>c.pTTL(name))
  assert.ok(ttl>0 && ttl<=190000)
  await b.publish(null,id,null,{done:true})
  assert.equal(await first.run(c=>c.pTTL(name)),-2)
  await assert.rejects(send(a,await screen.seal('late')),{status:409})
})

test('idle editor and worker on different replicas receive one input and its next frame',async t=>{
  const [first,second]=await clients(t)
  const jobs={controlRunner:()=>{},controlAuthor:()=> 'preparing'}
  const a=controlRelay(jobs,Date.now,first),b=controlRelay(jobs,Date.now,second)
  const id=randomUUID(),key=(await endpoint()).publicKey
  const envelope=seq=>({seq,iv:'a'.repeat(16),box:'b'.repeat(24)})
  await a.publish(null,id,null,{key,screen:envelope(1)})
  const next=b.poll(null,id,{after:1,wait:true})
  const listener=a.publish(null,id,null,{key,repeat:1,hold:250})
  await new Promise(resolve=>setTimeout(resolve,15))
  await b.poll(null,id,{after:1,input:envelope(1),sendOnly:true})
  assert.deepEqual(await listener,{fast:true,inputs:[envelope(1)]})
  assert.deepEqual(await a.publish(null,id,null,{key,screen:envelope(2)}),{inputs:[]})
  assert.deepEqual(await next,{state:'preparing',fast:true,key,screen:envelope(2)})
  await assert.rejects(a.publish(null,id,null,{key,repeat:1,hold:25}),{status:409})
  await b.drop(id)
  await assert.rejects(a.publish(null,id,null,{key,repeat:2,hold:25}),{status:409})
})

test('two API polls cannot enqueue the same action twice',async t=>{
  const [first,second]=await clients(t)
  const id=randomUUID(),key=(await endpoint()).publicKey
  const jobs={controlRunner:()=>{},controlAuthor:()=> 'preparing'}
  const a=controlRelay(jobs,Date.now,first),b=controlRelay(jobs,Date.now,second)
  const envelope=seq=>({seq,iv:'a'.repeat(16),box:'b'.repeat(24)})
  await a.publish(null,id,null,{key,screen:envelope(1)})
  const input=envelope(1)
  const attempts=await Promise.allSettled([a,b].map(relay=>relay.poll(null,id,{after:1,input})))
  assert.equal(attempts.filter(x=>x.status==='fulfilled').length,1)
  assert.equal(attempts.find(x=>x.status==='rejected').reason.status,409)
  const next=await b.publish(null,id,null,{key,screen:envelope(2)})
  assert.deepEqual(next.inputs,[input])
  await a.drop(id)
  assert.deepEqual(await b.poll(null,id,{after:0}),{state:'preparing'})
})

test('expired and disconnected sessions fail closed while workspace lists stay available',async t=>{
  const [first,second]=await clients(t)
  const id=randomUUID(),key=(await endpoint()).publicKey
  const jobs={controlRunner:()=>{},controlAuthor:()=> 'preparing'}
  const a=controlRelay(jobs,Date.now,first),b=controlRelay(jobs,Date.now,second)
  const publish=seq=>a.publish(null,id,null,{key,screen:{seq,iv:'a'.repeat(16),box:'b'.repeat(24)}})
  await publish(1)
  // Advance the slot's elapsed time without sleeping or changing system time.
  await second.run(c=>c.pExpire(second.name('preview',id),169000))
  await assert.rejects(publish(2),{status:409})
  assert.deepEqual(await b.poll(null,id,{after:0}),{state:'preparing'})
  first.close()
  await assert.rejects(publish(3),{status:503})
  const hints=connectionHints(Date.now,first)
  assert.equal((await hints.lookup([{id,state:'failed',revision:'r',live:'p'}],{},'r',{id:'p'})).size,0)
})
