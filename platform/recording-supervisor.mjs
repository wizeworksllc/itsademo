import { fork } from 'node:child_process'
import { randomBytes,randomUUID } from 'node:crypto'
import { mkdtemp,rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { removeRecorders } from './docker-render.mjs'

function workerEnvironment(docker) {
  const env=docker?Object.fromEntries(Object.entries(process.env).filter(([name])=>
    /^(PATH|SYSTEMROOT|WINDIR|TEMP|TMP|HOME|USERPROFILE)$/i.test(name))):{...process.env}
  for (const key of Object.keys(env))
    if (/^(AZURE_|ITSADEMO_RENDER_|ITSADEMO_RUNNER_|ITSADEMO_MEDIA_|ITSADEMO_CACHE_|IDENTITY_|MSI_|ITSADEMO_DATABASE_|DATABASE_URL|PG)/i.test(key)) delete env[key]
  for (const key of ['GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET','RESEND_API_KEY','ITSADEMO_MAIL_FROM','BETTER_AUTH_SECRET'])
    delete env[key]
  return env
}

export function recordingSlots(docker,count=1) {
  if (!['number','string'].includes(typeof count) || !/^[1-4]$/.test(String(count)))
    throw Error('ITSADEMO_RECORD_WORKERS must be a whole number from 1 to 4.')
  if (!docker && Number(count)>1) throw Error('Multiple recording workers require Docker recording.')
  return Array.from({length:Number(count)},(_,i)=>docker?'managed-docker-'+(i+1):'managed-1')
}

// Slot names are shared across hosts. PostgreSQL grants each slot one lease.
export function recordingPool(slots,config,interrupt,launch) {
  const workers=slots.map(id=>superviseRecorder(config,interrupt,launch,id))
  return {
    authenticate(key) {
      for (const worker of workers) {
        const agent=worker.authenticate(key)
        if (agent) return agent
      }
    },
    status:()=>({id:slots[0],target:'managed',online:workers.some(worker=>worker.status().online)}),
    close:()=>Promise.all(workers.map(worker=>worker.close()))
  }
}

// Each child gets its own credential and scratch space. The stable slot
// ID is never sufficient to interrupt a job. The exact lease must match.
export function superviseRecorder(config,interrupt,launch=fork,id=recordingSlots(config.recorder)[0]) {
  const stop=new AbortController()
  let active
  async function run() {
    let delay=1000
    while (!stop.signal.aborted) {
      const started=Date.now(),token=randomBytes(32).toString('hex')
      const agent={id,target:'managed',previewPool:true,lastSeen:0}
      const owner=randomUUID()
      let scratch
      try {
        if (config.recorder) scratch=await mkdtemp(join(tmpdir(),'itsademo-worker-'))
        if (stop.signal.aborted) break
        const child=launch(new URL('./runner.mjs',import.meta.url),[],{
          windowsHide:true,execArgv:[],env:workerEnvironment(config.recorder)})
        active={token,agent,child}
        await new Promise(resolve=>{
          child.once('exit',resolve)
          // Spawn failures have no exit event. A send failure on an
          // existing child must terminate it before another can start.
          const failed=()=>{
            if (!child.pid) resolve()
            else if (child.exitCode===null && !child.killed) child.kill()
          }
          child.on('error',failed)
          try {
            child.send({...config,token,agent,owner,scratch},error=>{if (error) failed()})
          } catch {failed()}
        })
      } catch {
        console.warn('Could not start the recording worker.')
      } finally {
        active=undefined
        agent.retired=true
        const cleanup=[]
        if (agent.claim) cleanup.push(interrupt(agent,agent.claim))
        if (scratch) {
          if (agent.claim) cleanup.push(removeRecorders(owner))
          cleanup.push(rm(scratch,{recursive:true,force:true,maxRetries:3}))
        }
        if ((await Promise.allSettled(cleanup)).some(r=>r.status==='rejected'))
          console.warn('Recording worker cleanup was incomplete. Check the worker host and expired leases.')
      }
      if (stop.signal.aborted) break
      if (Date.now()-started>=30000) delay=1000
      console.warn('Recording worker stopped. Starting a replacement without replaying the take.')
      await sleep(delay,undefined,{signal:stop.signal}).catch(()=>{})
      delay=Math.min(delay*2,30000)
    }
  }
  const finished=run()
  return {
    authenticate:key=>!stop.signal.aborted && active && active.token===key?active.agent:undefined,
    status:()=>({id,target:'managed',online:!stop.signal.aborted && !!active && Date.now()-active.agent.lastSeen<6000}),
    async close() {
      stop.abort()
      const child=active?.child
      if (child?.connected) child.disconnect()
      const timeout=setTimeout(()=>{if (child && active?.child===child) child.kill()},5000)
      try {await finished} finally {clearTimeout(timeout)}
    }
  }
}
