import { fileURLToPath } from 'node:url'
import { setTimeout as sleep } from 'node:timers/promises'
import { open,copyFile,mkdir,mkdtemp,writeFile,rm } from 'node:fs/promises'
import { homedir,tmpdir } from 'node:os'
import { join } from 'node:path'
import { hashFile } from '../src/evidence.js'
import { matchesTake } from '../web/public/evidence.mjs'
import { customRevision,recordingOptions,stepsComplete } from './custom.mjs'
import { createHash } from 'node:crypto'
import { runScriptedTake,artwork } from '../web/local-takes.mjs'
import { forma,presentation } from './forma.mjs'
import { createRecorder } from './docker-render.mjs'
import { eligible,verifyCopy } from './site-copy.mjs'
import { livePolicy,jobPolicy,projectPolicies } from './live-sites.mjs'

// Policies come from supervisor configuration and the separate leased
// project permission lookup. A job or draft cannot extend them.
export function accept(job,origin,agent,site,policies,publicSites=false,liveMicrosoft=false) {
  const revision=job.project==='studio'?customRevision(job.draft):
    forma(origin,job.draft?.name,job.draft?.scenes?.[1]?.steps?.[2]?.input,job.draft)
  const {draft,id:hash}=revision
  const scope=agent.previewPool?/^[a-f0-9-]{36}$/.test(job.workspace):job.workspace===agent.workspace
  const snapshot=agent.previewPool && site && site.workspace===job.workspace && eligible(site.copy,revision)
    ?verifyCopy(site.copy):null
  const live=agent.previewPool && !snapshot?jobPolicy(livePolicy(policies,revision,publicSites),liveMicrosoft,job):null
  if (job.protocol!==2 || job.kind!=='record' || job.project!==revision.project || !scope ||
      !/^[a-f0-9-]{36}$/.test(job.id) || (revision.plan && agent.previewPool && !job.snapshot && !job.live) ||
      !recordingOptions(revision.plan,job,{snapshot,live:live?.id}) ||
      job.target!==agent.target || job.device!==(agent.target==='device'?agent.id:null) ||
      job.revision!==hash || JSON.stringify(job.draft)!==JSON.stringify(draft))
    throw Error('Unsupported recording request.')
  if (!draft.brand) return draft
  const {kit,id}=artwork(job.kit)
  if (id!==draft.brand.id || kit.name!==draft.brand.name) throw Error('The recording brand has changed.')
  const {brand,...project}=draft
  return {format:'itsademo.project.v2',project,brand:kit}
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

async function saveLocal(folder,job,report,file,signal) {
  if (!await matchesTake(report,{draft:job.draft},'start') || report.status!=='complete' ||
      report.settings?.profile!==job.profile || !stepsComplete(report,job.draft)) throw Error('Invalid recording.')
  await mkdir(folder,{recursive:true,mode:0o700})
  const dir=await mkdtemp(join(folder,job.id.slice(0,8)+'-'))
  try {
    const movie=join(dir,'movie.mp4')
    await copyFile(file,movie)
    if (await hashFile(movie)!==report.output.sha256) throw Error('Video verification failed.')
    await writeFile(join(dir,'movie.run.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx',mode:0o600})
    signal.throwIfAborted()
    return dir
  } catch (error) {
    await rm(dir,{recursive:true,force:true})
    throw error
  }
}

// The browser receives only sample parameters and verified artwork. The host
// retains the job lease, runner credential and workspace upload connection.
export function sampleRequest(origin,job,accepted) {
  if (job.project!=='forma' || job.target!=='managed') throw Error('Expected managed Forma.')
  return {port:Number(new URL(origin).port),revision:job.revision,name:job.draft.name,
    example:job.draft.scenes[1].steps[2].input,style:presentation(job.draft),
    kit:job.draft.brand?accepted.brand:undefined}
}

async function runManaged(image,request,signal,update,complete,control,owner,scratch) {
  const dir=await mkdtemp(join(scratch??tmpdir(),'itsademo-record-'))
  try {
    const deadline=AbortSignal.any([signal,AbortSignal.timeout(request.controller?310000:120000)])
    deadline.throwIfAborted()
    // An authenticated remote stream is already isolated and ready before
    // the claim. Only trusted process configuration chooses the transport.
    const container=typeof image==='string'?await createRecorder(image,owner):image
    const report=await container.run(dir,request,deadline,scene=>update('recording',scene),request.live,control)
    if (report.scenario?.sha256!==request.revision || report.settings?.profile!==false ||
        report.siteCopy?.sha256!==request.snapshot || report.siteCopy?.captured!==request.copy?.captured ||
        report.live?.policy!==request.live?.id)
      throw Error('Unexpected recording evidence.')
    await complete(report,join(dir,'movie.mp4'))
  } finally {await rm(dir,{recursive:true,force:true})}
}

export async function listen({origin,token,agent,recorder,site,policies,publicSites=false,liveMicrosoft=false,projectResources=false,log=()=>{},approveTake,
  owner,scratch,singleJob=false,trialWorkspace,folder=join(homedir(),'.itsademo','recordings')},shutdown) {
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
    const custom=job.project==='studio'
    const paired=custom && job.target==='device'
    let state=paired?'awaiting':'preparing',scene,cancelling=false,heartbeat,pending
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
      if (singleJob && (!job.live || job.project!=='studio' || job.target!=='managed'))
        throw Error('Expected a live cloud recording.')
      let approved=recorder?policies:undefined
      if (recorder && job.live && agent.previewPool && projectResources && publicSites) {
        const origins=await call(path+'resources',{},job.lease,{},signal)
        approved=projectPolicies(policies,customRevision(job.draft).plan.site,origins)
      }
      const draft=accept(job,origin,agent,recorder?site:undefined,approved,!!recorder && publicSites,liveMicrosoft)
      await beat()
      signal.throwIfAborted()
      let missed=0
      function renew() {
        if (pending) return
        pending=beat().then(()=>{missed=0}).catch(error=>{
          if (state!=='uploading' || !transient(error) || ++missed>=3) controller.abort()
        }).finally(()=>{pending=null})
      }
      heartbeat=setInterval(renew,650)
      if (paired) {
        const approved=await approveTake?.(job,signal)
        clearInterval(heartbeat)
        await pending
        signal.throwIfAborted()
        if (approved!==true) {
          const result=await progress('declined')
          if (result.state==='cancelling') await progress('cancelled')
          log('Recording declined. No browser opened.')
          return
        }
        state='preparing'
        await beat()
        signal.throwIfAborted()
        heartbeat=setInterval(renew,650)
      }
      log(custom?'Recording the approved Workspace project.':'Recording the Forma walkthrough in a fresh browser.')
      const complete=async(report,file)=>{
        clearInterval(heartbeat)
        await pending
        signal.throwIfAborted()
        if (job.storage==='local') {
          state='rendering'
          await beat()
          signal.throwIfAborted()
          heartbeat=setInterval(renew,2500)
          const dir=await saveLocal(folder,job,report,file,signal)
          log('Saved on this computer in '+dir)
          clearInterval(heartbeat)
          await pending
          signal.throwIfAborted()
          const result=await progress('saved')
          if (result.state==='cancelling') await progress('cancelled')
          return
        }
        state='uploading'
        await beat()
        log('Uploading the MP4 and report to the paired workspace.')
        heartbeat=setInterval(renew,2500)
        await uploadRecording((action,body,headers)=>call(path+action,body,job.lease,headers,signal),report,file,signal)
        log('Recording ready for review.')
      }
      if (recorder) {
        if (!agent.previewPool) throw Error('Expected a managed job.')
        const request=custom?{revision:job.revision,draft:job.draft,controller:job.controller,kit:job.draft.brand?draft.brand:undefined,
          ...(job.live?{live:jobPolicy(livePolicy(approved,customRevision(job.draft),publicSites),liveMicrosoft,job)}:
            {copy:site.copy,snapshot:job.snapshot})}
          :sampleRequest(origin,job,draft)
        const suggest=!!(request.live && projectResources && publicSites &&
          !policies.some(p=>p.origins[0]===request.live.origins[0]))
        if (suggest) request.suggest=true
        let privateStart=!!job.controller,reported=false
        const control=privateStart || suggest?async packet=>{
          if (privateStart) {
            const reply=await call(path+'control',packet,job.lease,{},signal)
            if (packet.done===true) privateStart=false
            return reply
          }
          if (!suggest || reported || !Array.isArray(packet.suggestions)) throw Error('Unexpected recorder message.')
          reported=true
          // A missed tip must never discard a good recording.
          await call(path+'suggestions',{sites:packet.suggestions},job.lease,{},signal).catch(()=>{})
          return {}
        }:undefined
        await runManaged(recorder,request,signal,update,complete,control,owner,scratch)
      } else await runScriptedTake(draft,signal,update,complete,custom?(job.profile?'device-profile':'device'):'start')
    } catch (error) {
      clearInterval(heartbeat)
      await pending
      log(cancelling?'Recording cancelled.':paired?
        'Recording stopped on this computer. Check the browser, FFmpeg, available disk space and access to the site.':
        'Recording stopped. Check the workspace for its status.')
      if (shutdown.aborted || (controller.signal.aborted && !cancelling)) return
      // If a cancellation raced the upload, acknowledge it after work stops.
      const blocked=!cancelling && (job.snapshot || job.live) && error.code==='SITE_BLOCKED'
      const result=await (blocked?call(path+'progress',{state:'failed',blocked:true},job.lease)
        :progress(cancelling?'cancelled':'failed')).catch(()=>null)
      if (result?.state==='cancelling') await progress('cancelled').catch(()=>{})
    } finally {clearInterval(heartbeat)}
  }
  if (singleJob) {
    if (!recorder || !agent.previewPool || agent.target!=='managed') throw Error('An isolated recorder is required.')
    const job=trialWorkspace?await call('trial/claim',{},undefined,{'X-Recording-Workspace':trialWorkspace}):await call('claim')
    if (trialWorkspace && job && job.workspace!==trialWorkspace) throw Error('Unexpected trial workspace.')
    if (job) await perform(job)
    return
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
  process.once('message',config=>listen(config,stop.signal).catch(()=>{process.exitCode=1})
    .finally(()=>{if (process.connected) process.disconnect()}))
}
