import { setTimeout as sleep } from 'node:timers/promises'
import { runScriptedTake } from '../web/local-takes.mjs'
import { forma } from './forma.mjs'

// The local preview only accepts the exact, built-in Forma revision. A real
// managed runner requires isolated execution and a separate network policy.
export function accept(job,origin,agent) {
  const {draft,id:hash}=forma(origin,job.draft?.name,job.draft?.scenes?.[1]?.steps?.[2]?.input)
  const scope=agent.previewPool?/^[a-f0-9-]{36}$/.test(job.workspace):job.workspace===agent.workspace
  if (job.protocol!==1 || job.kind!=='record' || job.project!=='forma' || !scope ||
      job.target!==agent.target || job.device!==(agent.target==='device'?agent.id:null) ||
      job.revision!==hash || JSON.stringify(job.draft)!==JSON.stringify(draft))
    throw Error('Unsupported recording request.')
  return draft
}

export async function listen({origin,token,agent},shutdown) {
  async function call(path,body={},lease) {
    const binary=Buffer.isBuffer(body)
    const response=await fetch(origin+'/v1/runner/'+path,{method:'POST',redirect:'error',signal:AbortSignal.timeout(binary?90000:5000),
      headers:{Authorization:'Bearer '+token,'Content-Type':binary?'application/octet-stream':'application/json',
        ...(lease?{'X-Job-Lease':lease}:{})},body:binary?body:JSON.stringify(body)})
    if (!response.ok) throw Error('Runner request failed ('+response.status+').')
    return response.json()
  }
  async function perform(job) {
    const path=job.id+'/',controller=new AbortController()
    const progress=(state,scene)=>call(path+'progress',{state,scene},job.lease)
    let state='preparing',scene,cancelling=false,heartbeat,pending
    const signal=AbortSignal.any([shutdown,controller.signal])
    function update(phase,step) {
      if (phase==='recording' && state==='preparing') state='recording'
      if (phase==='rendering' || phase==='finishing') state='rendering'
      if (Number.isInteger(step)) scene=step
    }
    async function beat() {
      const live=await progress(state,scene)
      if (live.state==='cancelling') {
        cancelling=true
        controller.abort()
      }
    }
    try {
      const draft=accept(job,origin,agent)
      await beat()
      signal.throwIfAborted()
      function renew() {
        if (pending) return
        pending=beat().catch(()=>controller.abort()).finally(()=>{pending=null})
      }
      heartbeat=setInterval(renew,650)
      const {report,movie}=await runScriptedTake(draft,signal,update)
      clearInterval(heartbeat)
      await pending
      signal.throwIfAborted()
      state='uploading'
      await beat()
      signal.throwIfAborted()
      const index=Buffer.from(JSON.stringify(report)),prefix=Buffer.alloc(4)
      prefix.writeUInt32BE(index.length)
      // Storage I/O can exceed a lease, even after rendering is complete.
      heartbeat=setInterval(renew,2500)
      await call(path+'finish',Buffer.concat([prefix,index,movie]),job.lease)
    } catch {
      clearInterval(heartbeat)
      await pending
      if (shutdown.aborted || (controller.signal.aborted && !cancelling)) return
      // If a cancellation raced the upload, acknowledge it after work stops.
      const result=await progress(cancelling?'cancelled':'failed').catch(()=>null)
      if (result?.state==='cancelling') await progress('cancelled').catch(()=>{})
    } finally {clearInterval(heartbeat)}
  }
  while (!shutdown.aborted) {
    try {
      const job=await call('claim')
      if (job) await perform(job)
      else await sleep(700,undefined,{signal:shutdown})
    } catch {
      if (!shutdown.aborted) await sleep(1500)
    }
  }
}

if (process.send) {
  const stop=new AbortController()
  process.once('disconnect',()=>stop.abort())
  process.once('message',config=>listen(config,stop.signal).catch(()=>{process.exitCode=1}))
}
