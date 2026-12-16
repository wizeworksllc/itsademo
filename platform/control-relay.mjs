import { requireThat } from './jobs.mjs'
import { sharedControl } from './shared-control.mjs'

// One in-memory slot per active private start. API receives only public
// keys and authenticated ciphertext, never page pixels or keystrokes.
export function controlRelay(jobs,now=Date.now,cache) {
  const shared=cache && sharedControl(cache)
  const slots=new Map()
  function drop(id) {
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
    close(){for (const id of slots.keys()) drop(id)},
    async publish(agent,id,lease,packet) {
      await jobs.controlRunner(agent,id,lease)
      if (packet.done===true) {await drop(id);return {}}
      requireThat(typeof packet.key==='string' && /^B[A-Za-z0-9+/]{86}=$/.test(packet.key))
      const screen=envelope(packet.screen,1024**2)
      if (shared) return shared.publish(id,packet.key,screen)
      const slot=slots.get(id)??{seen:now(),key:packet.key,inputs:[]}
      requireThat(slot.key===packet.key && now()-slot.seen<20000,409)
      slot.screen=screen
      if (!slots.has(id)) {
        slot.timer=setTimeout(()=>drop(id),190000)
        slot.timer.unref()
        slots.set(id,slot)
      }
      return {inputs:slot.inputs.splice(0)}
    },
    async poll(user,id,body) {
      const state=await jobs.controlAuthor(user,id)
      if (state!=='preparing') return {state}
      requireThat(Number.isSafeInteger(body.after) && body.after>=0)
      if (shared) return shared.poll(id,state,body.after,body.input?envelope(body.input,12000):null)
      const slot=slots.get(id)
      if (!slot) return {state}
      requireThat(now()-slot.seen<20000,409)
      slot.seen=now()
      if (body.input) {
        requireThat(slot.inputs.length<4,409)
        slot.inputs.push(envelope(body.input,12000))
      }
      return {state,key:slot.key,screen:slot.screen.seq>body.after?slot.screen:null}
    }
  }
}
