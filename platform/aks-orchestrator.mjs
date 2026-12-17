// Trial-only orchestrator. KEDA can read a count. Only an authenticated,
// ready browser can initiate one take. Neither receives the API credential.
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { createSecureServer } from 'node:http2'
import { addAbortSignal } from 'node:stream'
import { fileURLToPath } from 'node:url'
import { workerSettings } from './record-worker.mjs'
import { listen } from './runner.mjs'
import { liveNetwork } from './live-network.mjs'
import { receive } from './render-io.mjs'
import { podAdmission } from './aks-identity.mjs'

export function orchestrator({origin,token,workspace,tls,admit}) {
  workerSettings({ITSADEMO_API_ORIGIN:origin,ITSADEMO_RUNNER_TOKEN:token})
  if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(workspace)) throw Error('Expected a trial workspace.')
  const stop=new AbortController(),sessions=new Set()
  let active,poll
  // Poll only when KEDA asks. Losing the scaler also expires the API's
  // availability heartbeat. Never cache a positive result across failures.
  async function demand() {
    const response=await fetch(origin+'/v1/runner/trial/backlog',{redirect:'error',
      signal:AbortSignal.any([stop.signal,AbortSignal.timeout(5000)]),
      headers:{Authorization:'Bearer '+token,'X-Recording-Workspace':workspace}})
    if (response.status!==200) {await response.body?.cancel();throw Error('Trial offline.')}
    const data=await response.json()
    if (![0,1].includes(data.backlog)) throw Error('Invalid workspace demand.')
    return data.backlog
  }
  const metrics=createServer(async(req,res)=>{
    res.setHeader('Cache-Control','no-store')
    if (req.method!=='GET' || req.url!=='/backlog') return res.writeHead(404).end()
    try {
      poll??=demand().finally(()=>{poll=undefined})
      const backlog=await poll
      res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify({backlog:active?0:backlog}))
    } catch {res.writeHead(503).end()}
  })
  const relay=createSecureServer({...tls,minVersion:'TLSv1.3',allowHTTP1:false,handshakeTimeout:5000,
    settings:{maxConcurrentStreams:1,maxHeaderListSize:16384}})
  relay.maxConnections=12
  relay.on('session',session=>{
    sessions.add(session)
    session.on('error',()=>{})
    session.once('close',()=>sessions.delete(session))
    session.setTimeout(15000,()=>session.destroy())
  })
  async function serve(stream,headers) {
    const session=stream.session
    const key=/^Bearer ([A-Za-z0-9_.-]{1,12000})$/.exec(headers.authorization)?.[1]
    const decline=code=>stream.respond({':status':code},{endStream:true})
    if (!key || headers[':path']!=='/take' || headers[':method']!=='POST') return decline(403)
    const lost=new AbortController()
    stream.once('close',()=>lost.abort())
    try {
      await admit(key,session.socket.remoteAddress,AbortSignal.any([stop.signal,lost.signal,AbortSignal.timeout(8000)]))
    } catch {return decline(403)}
    if (lost.signal.aborted || stop.signal.aborted || stream.readableEnded) return stream.destroy()
    if (active) return decline(204)
    session.setTimeout(360000)
    let started=false
    const recorder={async run(dir,request,signal,onScene,policy,control) {
      if (started || !policy || stream.destroyed) throw Error('Browser unavailable.')
      started=true
      addAbortSignal(signal,stream)
      stream.respond({':status':200,'cache-control':'no-store'})
      stream.write(JSON.stringify(request)+'\n')
      const response=liveNetwork(stream,stream,policy,signal,undefined,undefined,control,onScene)
      try {return await receive(response,dir,'record')}
      finally {await response.return()}
    }}
    // Keep the slot through verification and upload, even after a successful
    // client half-close. A failed read ends this take and never retries it.
    active=listen({origin,token,trialWorkspace:workspace,singleJob:true,recorder,
      agent:{target:'managed',previewPool:true},policies:[],publicSites:true,projectResources:true},stop.signal)
    try {
      await active
      if (!started && !stream.destroyed) decline(204)
    } finally {
      active=undefined
      if (started && !stream.destroyed) stream.destroy()
      session.close()
    }
  }
  relay.on('stream',(stream,headers)=>{
    stream.on('error',()=>{})
    serve(stream,headers).catch(()=>stream.destroy())
  })
  return {metrics,relay,async close(){
    stop.abort()
    const closed=[metrics,relay].map(server=>new Promise(resolve=>server.close(resolve)))
    metrics.closeAllConnections()
    for (const session of sessions) session.destroy()
    await Promise.allSettled([...closed,active,poll])
  }}
}

async function main() {
  const settings=workerSettings(process.env)
  delete process.env.ITSADEMO_RUNNER_TOKEN
  const tls={cert:await readFile('/relay/tls.crt'),key:await readFile('/relay/tls.key')}
  const app=orchestrator({...settings,tls,workspace:process.env.ITSADEMO_RECORD_WORKSPACE,
    admit:podAdmission(process.env.ITSADEMO_BROWSER_IMAGE)})
  try {
    app.relay.listen(8443,'0.0.0.0')
    await once(app.relay,'listening')
    app.metrics.listen(8080,'0.0.0.0')
    await once(app.metrics,'listening')
    await Promise.race(['SIGINT','SIGTERM'].map(name=>once(process,name)))
  } finally {await app.close()}
}

if (process.argv[1]===fileURLToPath(import.meta.url)) main().catch(()=>{
  console.error('Recording orchestrator stopped. Check trial and relay configuration.')
  process.exitCode=1
})
