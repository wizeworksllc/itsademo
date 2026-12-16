import { fileURLToPath } from 'node:url'
import { setTimeout as sleep } from 'node:timers/promises'
import { open } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { runScriptedTake } from '../web/local-takes.mjs'
import { forma } from './forma.mjs'

// The local preview only accepts the exact, built-in Forma revision. A real
// managed runner requires isolated execution and a separate network policy.
export function accept(job,origin,agent) {
  const {draft,id:hash}=forma(origin,job.draft?.name,job.draft?.scenes?.[1]?.steps?.[2]?.input)
  const scope=agent.previewPool?/^[a-f0-9-]{36}$/.test(job.workspace):job.workspace===agent.workspace
  if (job.protocol!==2 || job.kind!=='record' || job.project!=='forma' || !scope ||
      job.target!==agent.target || job.device!==(agent.target==='device'?agent.id:null) ||
      job.revision!==hash || JSON.stringify(job.draft)!==JSON.stringify(draft))
    throw Error('Unsupported recording request.')
  return draft
}

const transient=error=>error instanceof TypeError || error.name==='TimeoutError' || error.status>=500

export async function uploadRecording(send,report,path,signal) {
  const file=await open(path,'r')
  try {
    const {size}=await file.stat()
    if (size!==report.output.bytes) throw Error('Unexpected video size.')
    for (let attempt=0;;attempt++) {
      signal.throwIfAborted()
      try {
        // The server may have stored a block even if its acknowledgment was lost.
        const {id,blockSize,next}=await send('begin',{report})
        if (!Number.isInteger(blockSize) || blockSize<1 || blockSize>2*1024**2 ||
            !Number.isInteger(next) || next<0 || next>Math.ceil(size/blockSize)) throw Error('Invalid upload position.')
        for (let index=next;index*blockSize<size;index++) {
          signal.throwIfAborted()
          const start=index*blockSize,bytes=Buffer.alloc(Math.min(blockSize,size-start))
          let n=0
          while (n<bytes.length) {
            const {bytesRead}=await file.read(bytes,n,bytes.length-n,start+n)
            if (!bytesRead) throw Error('Video truncated.')
            n+=bytesRead
          }
          const hash=createHash('sha256').update(bytes).digest('hex')
          await send('part',bytes,{'X-Upload-Id':id,'X-Block-Index':String(index),'X-Block-SHA256':hash})
        }
        signal.throwIfAborted()
        return await send('finish',{id,report})
      } catch (error) {
        if (signal.aborted || !transient(error) || attempt>=4) throw error
        await sleep(350*2**attempt,undefined,{signal})
      }
    }
  } finally {await file.close()}
}

export async function listen({origin,token,agent,log=()=>{}},shutdown) {
  async function call(path,body={},lease,headers={},signal=shutdown) {
    const binary=Buffer.isBuffer(body)
    const timeout=path.endsWith('/finish')?300000:binary?45000:5000
    const response=await fetch(origin+'/v1/runner/'+path,{method:'POST',redirect:'error',signal:AbortSignal.any([signal,AbortSignal.timeout(timeout)]),
      headers:{...headers,Authorization:'Bearer '+token,'Content-Type':binary?'application/octet-stream':'application/json',
        ...(lease?{'X-Job-Lease':lease}:{})},body:binary?body:JSON.stringify(body)})
    if (!response.ok) throw Object.assign(Error('Runner request failed.'),{status:response.status})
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
      log('Recording the Forma walkthrough in a fresh browser.')
      let missed=0
      function renew() {
        if (pending) return
        pending=beat().then(()=>{missed=0}).catch(error=>{
          if (state!=='uploading' || !transient(error) || ++missed>=3) controller.abort()
        }).finally(()=>{pending=null})
      }
      heartbeat=setInterval(renew,650)
      await runScriptedTake(draft,signal,update,async(report,file)=>{
        clearInterval(heartbeat)
        await pending
        signal.throwIfAborted()
        state='uploading'
        await beat()
        log('Uploading the MP4 and report to the paired workspace.')
        heartbeat=setInterval(renew,2500)
        await uploadRecording((action,body,headers)=>call(path+action,body,job.lease,headers,signal),report,file,signal)
        log('Recording ready for review.')
      })
    } catch {
      clearInterval(heartbeat)
      await pending
      log(cancelling?'Recording cancelled.':'Recording stopped. Check the workspace for its status.')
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
    } catch (error) {
      if (error.status===403) throw Error('This device is no longer authorized. Run itsademo device unpair to clear the saved pairing.')
      if (!shutdown.aborted) await sleep(1500)
    }
  }
}

if (process.send && process.argv[1]===fileURLToPath(import.meta.url)) {
  const stop=new AbortController()
  process.once('disconnect',()=>stop.abort())
  process.once('message',config=>listen(config,stop.signal).catch(()=>{process.exitCode=1}))
}
