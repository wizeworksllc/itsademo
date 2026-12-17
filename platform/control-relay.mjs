import { requireThat } from './jobs.mjs'
import { sharedControl } from './shared-control.mjs'

// One in-memory slot per active private start. API receives only public
// keys and authenticated ciphertext, never page pixels or keystrokes.
export function controlRelay(jobs,now=Date.now,cache) {
  const shared=cache && sharedControl(cache)
  const slots=new Map()
  // One short wait in each direction per take. Local peers wake immediately.
  // With separate API replicas, check the shared slot between short waits.
  const readers=new Map(),workers=new Map()
  async function until(map,id,ms,read,ready){
    const end=performance.now()+ms
    let result=await read()
    while(!ready(result)&&!map.has(id)){
      const left=end-performance.now()
      if(left<=0)break
      const active=await new Promise(resolve=>{
        const timer=setTimeout(()=>finish(true),shared?Math.min(35,left):left)
        function finish(ok=true){
          clearTimeout(timer)
          map.delete(id)
          resolve(ok)
        }
        map.set(id,{finish})
      })
      requireThat(active,409)
      result=await read()
    }
    return result
  }
  function drop(id) {
    workers.get(id)?.finish(false)
    readers.get(id)?.finish(false)
    if (shared) return shared.drop(id)
    clearTimeout(slots.get(id)?.timer)
    slots.delete(id)
  }
  function envelope(packet,max) {
    const {seq,iv,box}=packet??{}
    requireThat(Number.isSafeInteger(seq) && seq>0 && typeof iv==='string' && /^[A-Za-z0-9+/]{16}$/.test(iv) &&
      typeof box==='string' && box.length<=max && /^[A-Za-z0-9+/]+={0,2}$/.test(box))
    return {seq,iv,box}
  }
  return {
    drop,
    close(){
      for(const map of [workers,readers])for(const waiter of map.values())waiter.finish(false)
      for (const id of slots.keys()) drop(id)
    },
    async publish(agent,id,lease,packet) {
      await jobs.controlRunner(agent,id,lease)
      if (packet.done===true) {await drop(id);return {}}
      requireThat(typeof packet.key==='string' && /^B[A-Za-z0-9+/]{86}=$/.test(packet.key))
      const {key,hold=0,repeat}=packet
      requireThat(Number.isInteger(hold)&&hold>=0&&hold<=250)
      const screen=repeat===undefined?envelope(packet.screen,1024**2):null
      const seq=screen?.seq??repeat
      requireThat(Number.isSafeInteger(seq)&&seq>0)
      let publish=!!screen
      const take=async()=>{
        const writing=publish
        publish=false
        let reply
        if(shared)reply=writing?await shared.publish(id,key,screen):await shared.listen(id,key,seq)
        else{
          const slot=slots.get(id)??{seen:now(),key,inputs:[]}
          requireThat(slot.key===key && now()-slot.seen<20000,409)
          if(writing)slot.screen=screen
          else requireThat(slot.screen?.seq===seq,409)
          if(!slots.has(id)){
            slot.timer=setTimeout(()=>drop(id),190000)
            slot.timer.unref()
            slots.set(id,slot)
          }
          reply={inputs:slot.inputs.splice(0)}
        }
        if(writing)readers.get(id)?.finish()
        return reply
      }
      if(!hold)return take()
      const reply=await until(workers,id,hold,take,r=>r.inputs.length)
      return {...reply,fast:true}
    },
    async poll(user,id,body) {
      const state=await jobs.controlAuthor(user,id)
      if (state!=='preparing') return {state}
      requireThat(Number.isSafeInteger(body.after) && body.after>=0)
      const input=body.input?envelope(body.input,12000):null
      const read=()=>{
        if(shared)return shared.poll(id,state,body.after,input)
        const slot=slots.get(id)
        if(!slot){
          requireThat(!input,409)
          return {state}
        }
        requireThat(now()-slot.seen<20000,409)
        slot.seen=now()
        if(input){
          requireThat(slot.inputs.length<4,409)
          slot.inputs.push(input)
        }
        return {state,key:slot.key,screen:slot.screen.seq>body.after?slot.screen:null}
      }
      if(input){
        const reply=await read()
        workers.get(id)?.finish()
        return body.sendOnly===true?{state}:reply
      }
      if(body.wait!==true)return read()
      const reply=await until(readers,id,800,read,r=>r.screen||!r.key)
      return {...reply,fast:true}
    }
  }
}
