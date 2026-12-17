// Trusted supervisor for a host with Docker. Only the supervised
// networkless container runs Chromium. It never receives the API credential.
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { setTimeout as wait } from 'node:timers/promises'
import { recordImage,removeRecorders } from './docker-render.mjs'
import { listen } from './runner.mjs'

export function workerSettings(env) {
  const {ITSADEMO_API_ORIGIN:origin,ITSADEMO_RUNNER_TOKEN:token}=env
  const url=URL.parse(origin)
  if (!url || url.origin!==origin || !(url.protocol==='https:' ||
      (url.protocol==='http:' && url.hostname==='127.0.0.1' && url.port)))
    throw Error('Use an HTTPS API origin or a local test server.')
  if (typeof token!=='string' || !/^[a-f0-9]{64}$/.test(token))
    throw Error('Expected a 32-byte hex recording credential.')
  return {origin,token}
}

async function record(settings,recorder,signal) {
  const owner=randomUUID()
  try {
    await listen({...settings,owner,recorder,singleJob:true,agent:{target:'managed',previewPool:true},
      policies:[],publicSites:true,projectResources:true,liveMicrosoft:true,log:console.log},signal)
  } finally {await removeRecorders(owner)}
}

// Optional scheduler for one dedicated host. An external job scheduler
// runs the default command instead, once per execution.
async function watch(settings,recorder,signal) {
  const running=new Set()
  try {
    while (!signal.aborted) {
      const response=await fetch(settings.origin+'/v1/runner/backlog',{
        headers:{Authorization:'Bearer '+settings.token},redirect:'error',
        signal:AbortSignal.any([signal,AbortSignal.timeout(5000)])})
      if (!response.ok) throw Error('Scheduler unavailable.')
      const {backlog}=await response.json()
      if (!Number.isSafeInteger(backlog) || backlog<0) throw Error('Invalid demand.')
      const starts=Math.min(2-running.size,backlog)
      for (let i=0;i<starts && !signal.aborted;i++) {
        const take=record(settings,recorder,signal).catch(()=>{
          if (!signal.aborted) console.error('Worker stopped. Check the recording status before starting another take.')
        }).finally(()=>running.delete(take))
        running.add(take)
      }
      await wait(3000,undefined,{signal})
    }
  } catch (error) {
    if (!signal.aborted) throw error
  } finally {await Promise.all(running)}
}

async function main() {
  const settings=workerSettings(process.env)
  delete process.env.ITSADEMO_RUNNER_TOKEN
  const args=process.argv.slice(2)
  if (args.length && (args.length!==1 || args[0]!=='--watch')) throw Error('Unexpected recording option.')
  const stop=new AbortController()
  for (const signal of ['SIGINT','SIGTERM','disconnect']) process.once(signal,()=>stop.abort())
  const recorder=await recordImage()
  if (args.length) await watch(settings,recorder,stop.signal)
  else await record(settings,recorder,stop.signal)
}

if (process.argv[1]===fileURLToPath(import.meta.url)) main().catch(()=>{
  console.error('Recording worker stopped. Check the API settings and isolated Docker recorder.')
  process.exitCode=1
}).finally(()=>{if (process.connected) process.disconnect()})
