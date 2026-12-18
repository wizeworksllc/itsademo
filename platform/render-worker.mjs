import { fork,execFile } from 'node:child_process'
import { once } from 'node:events'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { tmpdir } from 'node:os'
import { createWriteStream,createReadStream } from 'node:fs'
import { mkdtemp,writeFile,readFile,rm } from 'node:fs/promises'
import { pipeline } from 'node:stream/promises'
import { setTimeout as sleep } from 'node:timers/promises'
import { hashFile } from '../src/evidence.js'
import { brandOf,totalFrames } from '../web/public/cut-plan.mjs'
import { captionRange } from '../web/public/caption-plan.mjs'
import { tabTiming } from '../web/public/evidence.mjs'
import { artwork } from '../web/local-takes.mjs'
import { uploadRecording } from './runner.mjs'
import { normalize,assetsOf } from './render-plan.mjs'
import { validatePlan } from '../web/public/mask-plan.mjs'
import { createContainer,renderImage } from './docker-render.mjs'

const hex=value=>typeof value==='string' && /^[a-f0-9]{64}$/.test(value)
const maxBytes=1024**3
function check(condition) {
  if (!condition) throw Error('Invalid render data.')
}

async function render(dir,kind,signal) {
  signal.throwIfAborted()
  // The worker gets private input files, never API, storage or database credentials.
  const env=Object.fromEntries(Object.entries(process.env).filter(([key])=>
    /^(PATH|SYSTEMROOT|WINDIR|TEMP|TMP|HOME|USERPROFILE|ITSADEMO_FFMPEG|ITSADEMO_FFPROBE)$/i.test(key)))
  const child=fork(new URL('./render.mjs',import.meta.url),[kind],{
    cwd:dir,env,execArgv:[],windowsHide:true,silent:true,detached:process.platform!=='win32'
  })
  child.stdout.resume()
  child.stderr.resume()
  function stop() {
    if (!child.pid || child.exitCode!==null || child.signalCode!==null) return
    if (process.platform==='win32') execFile('taskkill.exe',['/PID',String(child.pid),'/T','/F'],{windowsHide:true},
      error=>{if (error && child.exitCode===null) child.kill()})
    else try {process.kill(-child.pid,'SIGKILL')} catch {child.kill()}
  }
  signal.addEventListener('abort',stop,{once:true})
  try {
    const [code]=await once(child,'close')
    signal.throwIfAborted()
    check(code===0)
    return JSON.parse(await readFile(join(dir,'report.json'),'utf8'))
  } finally {signal.removeEventListener('abort',stop)}
}

async function prepare(dir,{kind,sources,kit,plan:input,masks},request,signal,image) {
  const plan=['probe','mask','browser'].includes(kind)?null:normalize(input)
  const expected=new Map()
  if (plan) for (const clip of plan.clips) if (!clip.card) expected.set(clip.take,clip.sha256)
  check(Array.isArray(sources) && sources.length===(plan?expected.size:1))
  if (kind==='mask') {
    const checked=validatePlan(masks)
    check(!input && !kit && checked.sha256===sources[0].checksum)
    await writeFile(join(dir,'masks.json'),JSON.stringify(checked),{flag:'wx',mode:0o600})
  }
  let total=0
  for (const {take,checksum} of sources) {
    check(hex(take) && hex(checksum) && (!plan || expected.get(take)===checksum))
    expected.delete(take)
    const path=join(dir,plan?take+'.mp4':'source.mp4')
    const response=await request('source',{take})
    const size=Number(response.headers.get('content-length'))
    total+=size
    if (image && total>=2*maxBytes) {
      await response.body.cancel()
      throw Error('The sources exceed the render container scratch space.')
    }
    check(Number.isSafeInteger(size) && size>8 && size<=maxBytes)
    await pipeline(response.body,createWriteStream(path,{flags:'wx',mode:0o600}),{signal})
    check(await hashFile(path)===checksum)
  }
  const write=(name,value)=>writeFile(join(dir,name+'.json'),JSON.stringify(value),{mode:0o600})
  if(kind==='browser'){
    check(input.kind==='browser'&&sources[0].checksum===input.source.checksum)
    await write('browser',input)
  }else{
    if (!plan) return
    for(const {kind,digest,size} of assetsOf(plan)){
      const response=await request('asset',{digest})
      const bytes=Number(response.headers.get('content-length'))
      total+=bytes
      check(Number.isSafeInteger(bytes)&&bytes>0&&(size?bytes===size:bytes<=4194304)&&total<2*maxBytes)
      const path=join(dir,digest+(kind==='audio'?'.pcm':'.png'))
      await pipeline(response.body,createWriteStream(path,{flags:'wx',mode:0o600}),{signal})
      check(await hashFile(path)===digest)
    }
    await write('assembly',plan.clips)
    if (plan.mix) await write('mix',plan.mix)
    const captions=captionRange(plan.captions,0,totalFrames(plan.clips))
    if (captions) await write('captions',captions)
  }
  const style=kind==='browser'?input.brand:brandOf(plan.clips)
  if (style) {
    const {images,id}=artwork(kit)
    check(id===style)
    const {font,ink,accent,background,mark}=kit
    await write('style',{font,ink,accent,background,mark:!!mark})
    for (const [name,bytes] of images) await writeFile(join(dir,name),bytes,{mode:0o600})
  }
}

// Only the broker knows database identities, object names and storage credentials.
export async function listen({origin,token,folder=tmpdir(),image},shutdown) {
  const url=new URL(origin)
  // Loopback for the preview, a cluster Service name or HTTPS for the hosted worker.
  const local=url.protocol==='http:' && (url.hostname==='127.0.0.1' || url.hostname.endsWith('.svc.cluster.local'))
  check(url.origin===origin && (local || url.protocol==='https:') && hex(token))
  async function send(path,data,lease,signal,headers={}) {
    const stream=headers['Content-Type']==='video/mp4',binary=Buffer.isBuffer(data)
    const timeout=path.endsWith('/finish') || stream || path.endsWith('/source')?300000:binary?45000:12000
    const response=await fetch(origin+'/v1/render/'+path,{method:'POST',redirect:'error',
      signal:AbortSignal.any([signal,AbortSignal.timeout(timeout)]),
      headers:{Authorization:'Bearer '+token,'Content-Type':binary?'application/octet-stream':'application/json',
        ...(lease?{'X-Job-Lease':lease}:{}),...headers},
      body:stream || binary?data:JSON.stringify(data),...(stream?{duplex:'half'}:{})})
    if (!response.ok) {
      await response.body?.cancel()
      throw Object.assign(Error('Render request failed.'),{status:response.status})
    }
    return response
  }
  async function perform(job) {
    const {id,kind,lease}=job
    check(['export','preview','probe','mask','browser'].includes(kind) && [id,lease].every(s=>typeof s==='string' && /^[a-f0-9-]{36}$/.test(s)))
    const stop=new AbortController()
    const signal=AbortSignal.any([shutdown,stop.signal,AbortSignal.timeout(['export','browser'].includes(kind)?3600000:300000)])
    const request=(action,data,headers)=>send(id+'/'+action,data,lease,signal,headers)
    const call=async(...args)=>(await request(...args)).json()
    let state='rendering',pending,dir
    async function beat() {
      const result=await call('progress',{state})
      if (result.state==='cancelling') stop.abort()
    }
    const timer=setInterval(()=>{
      if (!pending) pending=beat().catch(()=>stop.abort()).finally(()=>{pending=null})
    },1500)
    try {
      await beat()
      signal.throwIfAborted()
      dir=await mkdtemp(join(folder,'itsademo-render-'))
      await prepare(dir,job,request,signal,image)
      signal.throwIfAborted()
      const report=image?await (await createContainer(image)).run(dir,kind,signal):await render(dir,kind,signal)
      if (kind==='probe') return await call('details',report)
      const file=join(dir,'movie.mp4')
      check(report.output.bytes<=maxBytes)
      if (kind==='mask') check(report.kind==='masked' && report.audio===false && report.frames===job.masks.frames)
      if (kind==='preview' || kind==='mask') return await call(kind,createReadStream(file,{signal}),{
        'Content-Type':'video/mp4','Content-Length':String(report.output.bytes)})
      state='uploading'
      await pending
      await beat()
      if (kind==='browser'&&!job.plan.screen) report.tabTiming=tabTiming(job.plan.scenes,report.output.seconds)
      await uploadRecording(call,report,file,signal)
    } catch {
      clearInterval(timer)
      await pending
      if (!shutdown.aborted) {
        const progress=async state=>(await send(id+'/progress',{state},lease,shutdown)).json()
        const result=await progress('failed').catch(()=>null)
        if (result?.state==='cancelling') await progress('cancelled').catch(()=>{})
      }
    } finally {
      clearInterval(timer)
      await pending
      if (dir) await rm(dir,{recursive:true,force:true,maxRetries:5})
    }
  }
  while (!shutdown.aborted) {
    try {
      const job=await (await send('claim',{},null,shutdown)).json()
      if (job) await perform(job)
      else await sleep(400,undefined,{signal:shutdown})
    } catch (error) {
      if (error.status===403) throw Error('Render worker authorization failed.')
      if (!shutdown.aborted) await sleep(1000,undefined,{signal:shutdown}).catch(()=>{})
    }
  }
}

if (process.argv[1]===fileURLToPath(import.meta.url)) {
  const stop=new AbortController()
  for (const signal of ['disconnect','SIGINT','SIGTERM']) process.once(signal,()=>stop.abort())
  const config=process.send?(await once(process,'message'))[0]:{
    image:process.argv.includes('--docker-render')?await renderImage():undefined,
    origin:process.env.ITSADEMO_RENDER_ORIGIN || 'http://127.0.0.1:4175',token:process.env.ITSADEMO_RENDER_TOKEN}
  delete process.env.ITSADEMO_RENDER_TOKEN
  await listen(config,stop.signal)
}
