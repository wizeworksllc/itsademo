import { randomUUID } from 'node:crypto'
import { fork,execFile } from 'node:child_process'
import { once } from 'node:events'
import { join } from 'node:path'
import { createWriteStream,createReadStream } from 'node:fs'
import { mkdtemp,writeFile,readFile,rm } from 'node:fs/promises'
import { pipeline } from 'node:stream/promises'
import { row } from './database.mjs'
import { requireThat,sha,leaseMs,maxMovie } from './jobs.mjs'
import { uploadRecording } from './runner.mjs'
import { cuts,brandOf,totalFrames } from '../web/public/cut-plan.mjs'
import { captionPlan,captionRange } from '../web/public/caption-plan.mjs'
import { mixPlan } from '../web/public/mix-plan.mjs'
import { starter } from '../web/public/brand-kit.mjs'
import { probe } from '../web/local-masks.mjs'

async function artwork(dir,id) {
  const kit={...starter}
  for (const key of ['logo','mark']) {
    const bytes=await readFile(new URL('../images/logo-'+(key==='logo'?'full':'mark')+'.png',import.meta.url))
    kit[key]='data:image/png;base64,'+bytes.toString('base64')
    await writeFile(join(dir,key+'.png'),bytes)
  }
  requireThat(sha(JSON.stringify(kit))===id,422,'This assembly uses an unavailable brand.')
  const {font,ink,accent,background}=kit
  await writeFile(join(dir,'style.json'),JSON.stringify({font,ink,accent,background,mark:true}))
}

function normalize(input,draft=false) {
  try {
    const clips=draft && input.clips?.length===0?[]:cuts(input.clips,true,{allowCardsOnly:draft})
    const mix=mixPlan(input.mix)
    if (mix?.voice || mix?.music) throw Error('External tracks require local Studio.')
    const captions=captionPlan(input.captions)
    const follow=input.follow?.captions?{captions:true}:undefined
    if (totalFrames(clips)>108000) throw Error('Keep a workspace video under one hour.')
    return {clips,mix,captions,follow}
  } catch (error) {requireThat(false,422,error.message)}
}

async function render(dir,preview,signal) {
  signal.throwIfAborted()
  // The worker gets private input files, never API, storage or database credentials.
  const env=Object.fromEntries(Object.entries(process.env).filter(([key])=>
    /^(PATH|SYSTEMROOT|WINDIR|TEMP|TMP|HOME|USERPROFILE|ITSADEMO_FFMPEG|ITSADEMO_FFPROBE)$/i.test(key)))
  const child=fork(new URL('./render.mjs',import.meta.url),[preview?'preview':'export'],{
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
    requireThat(code===0,422,'Could not render this sequence. Check the sources and trim ranges.')
    return JSON.parse(await readFile(join(dir,'report.json'),'utf8'))
  } finally {signal.removeEventListener('abort',stop)}
}

export function assemblyService(db,jobs,folder) {
  const shutdown=new AbortController(),renders=new Set(),probes=new Set(),metadata=new Map()
  const track=(pool,promise)=>{
    pool.add(promise)
    promise.then(()=>pool.delete(promise),()=>pool.delete(promise))
    return promise
  }
  function limited(pool,operation) {
    requireThat(!shutdown.signal.aborted && pool.size<2,503,'The video workers are busy. Try again shortly.')
    return track(pool,operation())
  }
  async function recordings(user) {
    const {rows}=await db.query(`SELECT id,revision,checksum,updated::float8,seconds FROM jobs
      WHERE workspace=$1 AND project_id=$2 AND state='completed' AND assembly IS NULL ORDER BY ordinal DESC`,
      [user.workspace,user.project])
    return new Map(rows.map(record=>[sha(record.id),record]))
  }
  async function library(user) {
    const cut=await row(db,'SELECT version,plan FROM project_cuts WHERE workspace=$1 AND project=$2',user.workspace,user.project)
    const sources=await recordings(user)
    const {rows:exports}=await db.query(`SELECT id,checksum,updated::float8,seconds FROM jobs
      WHERE workspace=$1 AND project_id=$2 AND state='completed' AND assembly IS NOT NULL ORDER BY ordinal DESC`,
      [user.workspace,user.project])
    return {version:cut?.version??0,plan:cut?.plan??{clips:[]},
      exports,sources:Array.from(sources,([take,record])=>({take,...record}))}
  }
  function source(sources,take,checksum) {
    const record=sources.get(take)
    requireThat(record && record.checksum===checksum,404,'Source recording unavailable in this project.')
    return record
  }
  async function stage(user,record,path,signal) {
    const movie=await jobs.movie(user.workspace,record.id)
    await pipeline(movie.read(),createWriteStream(path,{flags:'wx',mode:0o600}),{signal})
  }
  async function info(user,{take,checksum},aborted) {
    const signal=AbortSignal.any([aborted,shutdown.signal,AbortSignal.timeout(120000)])
    const record=source(await recordings(user),take,checksum)
    const report=JSON.parse(await jobs.report(user.workspace,record.id))
    const {draft}=await row(db,'SELECT draft FROM revisions WHERE workspace=$1 AND id=$2',user.workspace,record.revision)
    let details=metadata.get(record.id)
    if (!details) {
      const dir=await mkdtemp(join(folder,'probe-'))
      try {
        const path=join(dir,'source.mp4')
        await stage(user,record,path,signal)
        details=await probe(path,true)
        if (metadata.size>=128) metadata.delete(metadata.keys().next().value)
        metadata.set(record.id,details)
      } finally {await rm(dir,{recursive:true,force:true,maxRetries:3})}
    }
    return {report,draft,details:{...details,sha256:checksum,finishedAt:report.finishedAt}}
  }
  async function checked(user,input,draft=false) {
    const plan=normalize(input,draft)
    const sources=await recordings(user),selected=new Map()
    for (const clip of plan.clips) {
      if (clip.card) continue
      selected.set(clip.take,source(sources,clip.take,clip.sha256))
    }
    return {plan,selected}
  }
  async function save(user,body) {
    const {plan}=await checked(user,body.plan,true)
    const {workspace,project}=user
    const version=body.version
    requireThat(Number.isSafeInteger(version) && version>=0)
    const json=JSON.stringify(plan)
    const updated=version===0?
      await row(db,`INSERT INTO project_cuts(workspace,project,version,plan) VALUES($1,$2,1,$3)
        ON CONFLICT DO NOTHING RETURNING version`,workspace,project,json):
      await row(db,`UPDATE project_cuts SET version=version+1,plan=$1
        WHERE workspace=$2 AND project=$3 AND version=$4 RETURNING version`,json,workspace,project,version)
    requireThat(updated,409,'Another tab changed this assembly. Reload before editing further.')
    return updated
  }
  async function produce(user,{plan,selected},preview,signal,consume) {
    const dir=await mkdtemp(join(folder,'assembly-'))
    try {
      for (const [take,record] of selected) {
        signal.throwIfAborted()
        const report=JSON.parse(await jobs.report(user.workspace,record.id))
        requireThat(plan.clips.every(c=>c.take!==take || c.sha256===record.checksum && c.finishedAt===report.finishedAt),
          422,'A source recording has changed.')
        await stage(user,record,join(dir,take+'.mp4'),signal)
      }
      const write=(name,value)=>writeFile(join(dir,name+'.json'),JSON.stringify(value),{mode:0o600})
      await write('assembly',plan.clips)
      if (plan.mix) await write('mix',plan.mix)
      const captions=captionRange(plan.captions,0,totalFrames(plan.clips))
      if (captions) await write('captions',captions)
      if (brandOf(plan.clips)) await artwork(dir,brandOf(plan.clips))
      const report=await render(dir,preview,signal)
      await consume(report,join(dir,'movie.mp4'))
    } finally {await rm(dir,{recursive:true,force:true,maxRetries:3})}
  }
  async function finish(user,cut,agent,id,lease) {
    const stop=new AbortController()
    const signal=AbortSignal.any([stop.signal,shutdown.signal,AbortSignal.timeout(3600000)])
    let state='rendering',pending
    const progress=async()=>{
      const job=await jobs.progress(agent,id,lease,{state})
      if (job.state==='cancelling') stop.abort()
    }
    const timer=setInterval(()=>{
      if (!pending) pending=progress().catch(()=>stop.abort()).finally(()=>{pending=null})
    },1500)
    try {
      await produce(user,cut,false,signal,async(report,file)=>{
        requireThat(report.output.bytes<=maxMovie,413)
        state='uploading'
        await pending
        await progress()
        await uploadRecording((action,body,headers)=>{
          if (action==='begin') return jobs.begin(agent,id,lease,report)
          if (action==='part') return jobs.part(agent,id,lease,headers['X-Upload-Id'],Number(headers['X-Block-Index']),headers['X-Block-SHA256'],body)
          return jobs.finish(agent,id,lease,body.id,report)
        },report,file,signal)
      })
    } catch {
      const result=await jobs.progress(agent,id,lease,{state:'failed'}).catch(()=>null)
      if (result?.state==='cancelling') await jobs.progress(agent,id,lease,{state:'cancelled'}).catch(()=>{})
    } finally {clearInterval(timer);await pending}
  }
  async function create(user,{request,version}) {
    requireThat(typeof request==='string' && /^[a-f0-9-]{36}$/.test(request) && Number.isInteger(version))
    const {workspace,project}=user
    const saved=await row(db,'SELECT plan FROM project_cuts WHERE workspace=$1 AND project=$2 AND version=$3',workspace,project,version)
    requireThat(saved,409,'Reload the current assembly before exporting.')
    const cut=await checked(user,saved.plan)
    const id=randomUUID(),lease=randomUUID(),now=Date.now()
    const agent={workspace,id:'export-'+id,render:true}
    const inserted=await row(db,`INSERT INTO jobs(id,workspace,author,request,revision,target,state,created,updated,project_id,
      runner,lease,expires,assembly) VALUES($1,$2,$3,$4,$5,'managed','rendering',$6,$6,$7,$8,$9,$10,$11)
      ON CONFLICT(workspace,author,request) DO NOTHING RETURNING id`,id,workspace,user.id,request,
      cut.selected.values().next().value.revision,now,project,agent.id,lease,now+leaseMs,JSON.stringify(cut.plan))
    if (inserted) {
      // Keep the slot occupied after the HTTP request returns the job ID.
      track(renders,finish(user,cut,agent,id,lease))
      return {id}
    }
    const existing=await row(db,`SELECT id,assembly FROM jobs WHERE workspace=$1 AND project_id=$2 AND author=$3 AND request=$4`,
      workspace,project,user.id,request)
    requireThat(existing && JSON.stringify(existing.assembly)===JSON.stringify(cut.plan),409)
    return {id:existing.id}
  }
  return {library,save,
    create:(user,body)=>limited(renders,()=>create(user,body)),
    info:(user,body,signal)=>limited(probes,()=>info(user,body,signal)),
    async preview(user,body,res,aborted) {
      const cut=await checked(user,body)
      const signal=AbortSignal.any([aborted,shutdown.signal,AbortSignal.timeout(300000)])
      return limited(renders,()=>produce(user,cut,true,signal,async(report,file)=>{
        res.writeHead(200,{'Content-Type':'video/mp4','Content-Length':report.output.bytes,'Cache-Control':'private, no-store'})
        await pipeline(createReadStream(file),res,{signal})
      }))
    },
    async close() {
      shutdown.abort()
      while (renders.size || probes.size) await Promise.allSettled([...renders,...probes])
    }
  }
}
