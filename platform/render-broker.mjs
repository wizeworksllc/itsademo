import { randomUUID } from 'node:crypto'
import { pipeline } from 'node:stream/promises'
import { brandOf } from '../web/public/cut-plan.mjs'
import { requireThat,leaseMs,maxMovie } from './jobs.mjs'
import { sendVideo } from './video.mjs'
import { assetsOf } from './render-plan.mjs'

// Exports wait in PostgreSQL. A preview or probe exists only while the
// requesting browser is connected, and can never publish to the library.
export function renderBroker(jobs,brands,checked,assets) {
  const interactive=new Set(),active=new Map(),claiming=new Set()
  let closed=false
  function release(task,error,value) {
    if (active.get(task.worker)===task) active.delete(task.worker)
    clearTimeout(task.timer)
    if (interactive.delete(task)) {
      task.signal.removeEventListener('abort',task.abort)
      if (error) task.reject(error)
      else task.resolve(value)
    }
  }
  const failure=(message,status=503)=>Object.assign(Error(message),{status})
  function renew(task) {
    clearTimeout(task.timer)
    task.timer=setTimeout(()=>release(task,failure('Video worker disconnected. Try again.')),leaseMs)
    task.timer.unref()
  }
  function run(kind,user,cut,aborted,res) {
    requireThat(!closed && interactive.size<4,503,'Video workers are busy. Try again shortly.')
    const signal=AbortSignal.any([aborted,AbortSignal.timeout(kind==='probe'?120000:300000)])
    signal.throwIfAborted()
    return new Promise((resolve,reject)=>{
      const task={kind,user,cut,signal,res,resolve,reject,id:randomUUID(),lease:randomUUID()}
      task.abort=()=>release(task,failure('Preview stopped.'))
      signal.addEventListener('abort',task.abort,{once:true})
      task.timer=setTimeout(()=>release(task,failure('No video worker available. Try again shortly.')),30000)
      interactive.add(task)
    })
  }
  async function claim(worker) {
    if (closed || claiming.has(worker) || active.has(worker)) return null
    claiming.add(worker)
    let task
    try {
      task=Array.from(interactive).find(t=>!t.worker)
      if (!task) {
        const job=await jobs.claim(worker)
        if (!job) return null
        const {id,workspace,project,lease}=job
        task={kind:'export',id,lease,agent:{...worker,workspace},user:{workspace,project}}
        if(job.plan.kind==='browser'){
          task.kind='browser'
          const source=job.plan.source
          task.cut={plan:job.plan,selected:new Map([[source.checksum,source]])}
        }else task.cut=await checked(task.user,job.plan)
      }
      task.worker=worker
      active.set(worker,task)
      renew(task)
      const {kind,id,lease,user,cut:{plan,selected}}=task
      const sources=[]
      for (const [take,record] of selected) {
        if (plan && kind!=='browser') {
          const report=JSON.parse(await jobs.report(user.workspace,record.id))
          requireThat(plan.clips.every(c=>c.take!==take || c.finishedAt===report.finishedAt),422,'Source changed.')
        }
        sources.push({take,checksum:record.checksum})
      }
      const style=kind==='browser'?plan.brand:plan && brandOf(plan.clips)
      const kit=style?await brands.get(user.workspace,style):undefined
      requireThat(!closed && active.get(worker)===task,409)
      if (task.agent) await jobs.rendering(task.agent,id,lease)
      return {kind,id,lease,plan,sources,kit,masks:task.cut.masks}
    } catch (error) {
      if (task) {
        release(task,error)
        if (task.agent) {
          const job=await jobs.progress(task.agent,task.id,task.lease,{state:'failed'}).catch(()=>null)
          if (job?.state==='cancelling') await jobs.progress(task.agent,task.id,task.lease,{state:'cancelled'})
        }
      }
      throw error
    } finally {claiming.delete(worker)}
  }
  async function handle(worker,path,req,res,read,reply,upload) {
    if (path==='/v1/render/claim') {
      await read(req,false)
      return reply(await claim(worker))
    }
    const route=/^\/v1\/render\/([a-f0-9-]{36})\/(asset|source|progress|preview|mask|details|begin|part|finish)$/.exec(path)
    requireThat(route,404)
    const [,id,action]=route,task=active.get(worker)
    requireThat(task && task.id===id && task.lease===req.headers['x-job-lease'],409,'Render expired.')
    const {kind,lease,agent}=task
    if(action==='asset'){
      const {digest}=await read(req,false)
      requireThat(['preview','export'].includes(kind),404)
      const ref=assetsOf(task.cut.plan).find(r=>r.digest===digest)
      requireThat(ref,404)
      const bytes=await assets.get(task.user,ref.kind,digest)
      requireThat(active.get(worker)===task,409)
      res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Length':bytes.length,'Cache-Control':'no-store'})
      return res.end(bytes)
    }
    if (action==='source') {
      const {take}=await read(req,false)
      const record=task.cut.selected.get(take)
      requireThat(record,404)
      if (agent) await jobs.rendering(agent,id,lease)
      const movie=kind==='browser'?await jobs.tabSource(agent,id,lease,record):await jobs.movie(task.user.workspace,record.id)
      requireThat(movie.checksum===record.checksum && active.get(worker)===task,409)
      return sendVideo(req,res,movie)
    }
    if (action==='progress') {
      const {state}=await read(req,false)
      requireThat(['rendering','failed',...(agent?['uploading','cancelled']:[])].includes(state))
      const result=agent?await jobs.progress(agent,id,lease,{state}):{state}
      if (['failed','cancelled'].includes(result.state)) release(task,failure('Unable to process this video.',422))
      else renew(task)
      return reply({state:result.state})
    }
    if (action==='details') {
      requireThat(kind==='probe',409)
      const {width,height,frames,audio}=await read(req,false)
      requireThat([width,height,frames].every(n=>Number.isSafeInteger(n) && n>0) && typeof audio==='boolean',422)
      release(task,null,{width,height,frames,audio})
      return reply({})
    }
    if (action==='preview' || action==='mask') {
      const length=Number(req.headers['content-length'])
      requireThat(kind===action && !task.streaming && req.headers['content-type']==='video/mp4' &&
        Number.isSafeInteger(length) && length>8 && length<=maxMovie,422)
      task.streaming=true
      try {
        if (kind==='mask') {
          const record=task.cut.selected.values().next().value
          const current=await jobs.movie(task.user.workspace,record.id)
          requireThat(current.checksum===record.checksum && active.get(worker)===task,409)
        }
        task.res.writeHead(200,{'Content-Type':'video/mp4','Content-Length':length,'Cache-Control':'private, no-store'})
        await pipeline(req,task.res,{signal:task.signal})
        release(task)
        return reply({})
      } catch (error) {release(task,error);throw error}
    }
    requireThat(kind==='export'||kind==='browser',409)
    const result=await upload(agent,id,lease,action)
    if (action==='finish') release(task)
    return reply(result)
  }
  function close() {
    closed=true
    for (const task of interactive) release(task,failure('Preview closed.'))
    for (const task of active.values()) release(task)
  }
  return {handle,run,close}
}
