import { fork, execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream,createWriteStream } from 'node:fs'
import { createInterface } from 'node:readline'
import { once } from 'node:events'
import { mkdir, mkdtemp, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { pipeline } from 'node:stream/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readDraft, toScenario, externalInputs } from './public/model.mjs'
import { profile, starter, validate } from './public/brand-kit.mjs'
import { openChrome, profilePath } from '../src/profile.js'
import { controllerEvent } from '../src/supervise.js'
import { manageShare } from './local-shares.mjs'
import { backupService } from './local-backup.mjs'
import { maskSource,prepareMasks } from './local-masks.mjs'
import { brandOf,cuts,totalFrames } from './public/cut-plan.mjs'
import { captionPlan,captionRange } from './public/caption-plan.mjs'
import { mixPlan,maxAudioBytes } from './public/mix-plan.mjs'

const worker = fileURLToPath(new URL('./record-worker.mjs',import.meta.url))
const root = fileURLToPath(new URL('./.local/takes/',import.meta.url))
const maxBody = 12_000_000
const json = value => JSON.stringify(value,null,2)+'\n'

function destination(value) {
  if (typeof value !== 'string' || value.length > 2048) throw Error('Invalid address.')
  const site = new URL(value)
  profilePath(site)
  return site
}

async function profileExists(site) {
  try { return (await stat(profilePath(site))).isDirectory() }
  catch { return false }
}

export function artwork(input) {
  validate(input)
  const kit = Object.fromEntries(Object.keys(starter).map(k=>[k,input[k]]))
  const id = createHash('sha256').update(JSON.stringify(kit)).digest('hex')
  const images=[]
  for (const item of ['logo','mark']) {
    if (!kit[item]) continue
    const bytes = Buffer.from(kit[item].slice('data:image/png;base64,'.length),'base64')
    if (bytes.length < 33 || bytes.subarray(0,8).toString('hex') !== '89504e470d0a1a0a')
      throw Error('Invalid PNG brand artwork.')
    const w = bytes.readUInt32BE(16), h = bytes.readUInt32BE(20)
    if (!w || !h || w*h > 16000000 || Math.max(w,h)>8192) throw Error('Invalid artwork size.')
    images.push([item+'.png',bytes])
  }
  return {kit,id,images}
}

export function prepare(input, mode) {
  if (mode === 'supervise') {
    const site = destination(input.url)
    return {site,files:[['site.json',json({url:site.href})]]}
  }
  const branded = input?.format === 'itsademo.project.v2'
  const project = readDraft(branded ? input.project : input)
  const files = []
  if (branded) {
    const {kit,id,images} = artwork(input.brand)
    project.brand = {name:kit.name,id}
    const dir = 'brand-'+id
    files.push([dir+'/brand.json',json(profile(kit,project.name))])
    for (const [name,bytes] of images) files.push([dir+'/'+name,bytes])
  }
  const script = toScenario(project)
  files.push(['demo.json',json(script)])
  return {files,project,site:mode.includes('profile') ? destination(project.url) : null}
}

function stop(child) {
  if (!child?.pid || child.exitCode !== null || child.signalCode !== null) return
  // Kill only the dedicated worker tree, including its own browser and FFmpeg.
  if (process.platform === 'win32') {
    execFile('taskkill.exe',['/PID',String(child.pid),'/T','/F'],{windowsHide:true},err => {
      if (err && child.exitCode === null) child.kill()
    })
  } else {
    try { process.kill(-child.pid,'SIGKILL') } catch { child.kill() }
  }
}

function followController(child,state) {
  createInterface({input:child.stdout}).on('line',line=>{
    if (line.startsWith('Capture off.') && ['starting','preparing'].includes(state.phase)) state.phase = 'paused'
  })
  createInterface({input:child.stderr}).on('line',line=>{
    const cue = controllerEvent(line,0)
    if (cue?.event === 'record') state.phase = 'manual'
    if (cue?.event === 'waiting') state.phase = 'waiting'
    if (cue?.event === 'pause') {
      state.phase = 'paused'
      state.recorded = cue.recorded
      state.reason = cue.reason
    }
  })
}

async function run(job,dir,files,entry,upload) {
  const work = join(dir,'work')
  const state = job.state
  try {
    await mkdir(work)
    const audio=state.mode==='audio-import'
    if (upload) await pipeline(upload,createWriteStream(join(work,audio?'source.audio':'source.mp4'),{flags:'wx',mode:0o600}))
    for (const [name,body] of files) {
      if (name.includes('/')) await mkdir(join(work,name.split('/')[0]),{recursive:true})
      await writeFile(join(work,name),body,{flag:'wx'})
    }
    if (job.cancelled) return
    const child = job.child = fork(entry,[state.mode],{
      cwd:work, silent:true, windowsHide:true, detached:process.platform !== 'win32', execArgv:[]
    })
    let error
    child.on('message', msg => {
      if (msg.error) error = msg.error
      if (msg.phase && !job.cancelled && (msg.phase !== 'preparing' || state.phase === 'starting')) Object.assign(state,msg)
    })
    if (state.mode === 'supervise') followController(child,state)
    else {
      child.stdout.on('data', chunk => {
        if (!job.cancelled && chunk.toString().includes('Rendering camera moves')) state.phase='rendering'
      })
      child.stderr.resume()
    }
    const code = await new Promise((resolve,reject) => {
      child.once('error',reject)
      child.once('close',resolve)
    })
    if (job.cancelled) return
    state.phase = 'finishing'
    let report
    try { report = JSON.parse(await readFile(join(work,'report.json'),'utf8')) }
    catch { throw Error(error || 'The recorder stopped before producing a report.') }
    if (code === 0 && report.status === 'complete') {
      const output=audio?'track.pcm':'movie.mp4'
      await rename(join(work,output),join(dir,output))
      if (audio) state.track=true
      else state.movie=true
    } else if (code === 0 && report.status === 'discarded') {
      state.phase = 'discarded'
      return
    } else {
      state.error = report.error?.slice(0,600) || error || 'Recording failed.'
    }
    await rename(join(work,'report.json'),join(dir,'report.json'))
    state.report = true
    state.phase = state.movie || state.track ? 'complete' : 'failed'
  } catch (err) {
    state.phase = 'failed'
    state.error = err.code ? 'The local recorder could not read or write its files.' : err.message
  } finally {
    if (job.cancelled) {
      state.phase = 'cancelled'
      delete state.error
    }
    // Private working directory created inside this take. Retain only the result,
    // report and status, never the submitted script, raw capture or brand files.
    await rm(work,{recursive:true,force:true,maxRetries:3}).catch(() => {
      state.warning = 'Temporary files could not be cleared. Check the take folder.'
    })
    state.finished = Date.now()
    await writeFile(join(dir,'status.json'),json(state),{flag:'wx'})
  }
}

// A runner can use Studio's existing worker without sharing its take database.
// A dedicated site profile requires explicit approval on the paired device.
export async function runScriptedTake(draft,signal,onProgress,onComplete,mode='start') {
  if (!['start','device','device-profile'].includes(mode)) throw Error('Unknown runner mode.')
  const {files}=prepare(draft,mode)
  const job={state:{phase:'starting',mode}}
  const cancel=()=>{job.cancelled=true;stop(job.child)}
  await mkdir(root,{recursive:true})
  const dir=await mkdtemp(join(root,'runner-'))
  signal.addEventListener('abort',cancel)
  const timer=setInterval(()=>onProgress(job.state.phase,job.state.scene),150)
  try {
    signal.throwIfAborted()
    await run(job,dir,files,worker)
    signal.throwIfAborted()
    if (job.state.phase!=='complete') throw Error(job.state.error || 'Recording failed.')
    clearInterval(timer)
    return await onComplete(JSON.parse(await readFile(join(dir,'report.json'),'utf8')),join(dir,'movie.mp4'))
  } finally {
    clearInterval(timer)
    signal.removeEventListener('abort',cancel)
    await rm(dir,{recursive:true,force:true,maxRetries:3})
  }
}

export function localTakes(server,{launch=openChrome,entry=worker}={}) {
  const backup=backupService(root)
  let current, login
  const native = process.platform === 'win32'
  const unpersisted = new Map()
  const cancel = job => {
    // Only the operator can save or discard a supervised take in the native panel.
    if (!job || job.state.mode === 'supervise' || job.cancelled || !['starting','preparing','recording','rendering'].includes(job.state.phase)) return
    job.cancelled = true
    job.state.phase='stopping'
    stop(job.child)
  }
  server.on('close',()=>cancel(current))
  return async (req,res) => {
    const reply = (code, value) => {
      res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store'})
      res.end(JSON.stringify(value))
    }
    const port = server.address()?.port
    const host = req.headers.host
    const isAudio=req.url.endsWith('/audio-import')
    if (req.method !== 'POST') return reply(405,{error:'POST required.'})
    if (![`127.0.0.1:${port}`,`localhost:${port}`].includes(host) ||
        req.headers.origin !== 'http://'+host || req.headers['x-itsademo'] !== 'studio' ||
        req.headers['content-type'] !== (isAudio || req.url.endsWith('/restore')?'application/octet-stream':req.url.endsWith('/import')?'video/mp4':'application/json') ||
        (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin'))
      return reply(403,{error:'Open Studio on the local recording server.'})
    const archive=/^\/studio-api\/([a-f0-9]{64})\/(backup|restore|restore-discard|restore-commit)$/.exec(req.url)
    if (archive) return backup(req,res,reply,archive[2],archive[1])
    const path = /^\/studio-api\/([a-f0-9]{64})\/(profile|login|start|start-profile|start-window|start-profile-window|supervise|status|cancel|movie|report|link-create|link-status|link-change|link-captions|link-revoke|feedback|mask-info|mask|clip-info|assemble|preview|import|audio-import)$/.exec(req.url)
    if (!path) return reply(404,{error:'Invalid take request.'})
    const [,id,action] = path
    const dir = join(root,id)
    try {
      if (action.startsWith('link-') || action==='feedback') return await manageShare(req,reply,id,action)
      if (action==='import' || isAudio) {
        const bytes=Number(req.headers['content-length'])
        if (!Number.isSafeInteger(bytes) || bytes<12 || bytes>(isAudio?maxAudioBytes:256*1024*1024))
          return reply(413,{error:isAudio?'Choose audio up to 128 MiB.':'Choose a nonempty MP4 up to 256 MiB.'})
        if (current || login) return reply(409,{error:'Finish the current recording, render or sign-in first.'})
        const job=current={id,state:{phase:'starting',started:Date.now(),mode:action}}
        const abort=()=>cancel(job)
        res.once('close',abort)
        let created=false,keep=false
        try {
          await mkdir(root,{recursive:true})
          await mkdir(dir,{mode:0o700})
          created=true
          if (res.destroyed) return
          await run(job,dir,[],entry,req)
          if (res.destroyed) return
          if (job.state.phase!=='complete' || job.state.warning)
            return reply(422,{error:job.state.error || 'The file could not be saved.'})
          const report=JSON.parse(await readFile(join(dir,'report.json'),'utf8'))
          keep=true
          return reply(201,report)
        } catch (err) {
          if (!res.destroyed) reply(err.code==='EEXIST'?409:500,{error:'Unable to save the file. Check local disk space and retry.'})
        } finally {
          res.off('close',abort)
          current=null
          if (created && !keep) await rm(dir,{recursive:true,force:true,maxRetries:3})
        }
        return
      }
      const assembly = action==='clip-info' || action==='assemble' || action==='preview'
      if (assembly || ['profile','login','supervise','mask-info','mask'].includes(action) || action.startsWith('start')) {
        if (!native && (action === 'supervise' || action.endsWith('-window')))
          return reply(400,{error:'Window capture requires Windows.'})
        let size=0
        const chunks=[]
        for await (const chunk of req) {
          size += chunk.length
          if ((action.startsWith('mask') || action==='clip-info') && size>32000) return reply(413,{error:'The edit plan is too large.'})
          if (size > maxBody) return reply(413,{error:'Project exceeds 12 MB.'})
          chunks.push(chunk)
        }
        let files,site,found,project
        try {
          const input = JSON.parse(Buffer.concat(chunks).toString('utf8'))
          if (action === 'profile' && input.url === undefined)
            return reply(200,{native,open:!!login})
          if (action === 'mask-info') return reply(200,await maskSource(id,input.sha256))
          if (action === 'clip-info') return reply(200,await maskSource(id,input.sha256,true))
          if (action === 'assemble' || action==='preview') {
            const clips=cuts(input.clips)
            files=[['assembly.json',json(clips)]]
            const captions=captionRange(captionPlan(input.captions),0,totalFrames(clips))
            if (captions) files.push(['captions.json',json(captions)])
            const mix=mixPlan(input.mix)
            if (mix) files.push(['mix.json',json(mix)])
            if (brandOf(clips)) {
              const {kit,id,images}=artwork(input.brand)
              if (id!==brandOf(clips)) throw Error('Assembly brand changed.')
              const {font,accent,ink,background,mark}=kit
              files.push(['style.json',json({font,accent,ink,background,mark:!!mark})],...images)
            }
          } else if (action === 'mask') files = await prepareMasks(input)
          else if (action === 'profile' || action === 'login') site = destination(input.url)
          else ({files,site,project} = prepare(input,action))
          if (site) found = await profileExists(site)
        } catch { return reply(400,{error:assembly?'Check the chapter names, brand artwork, frame ranges and recordings.':action.startsWith('mask')
          ? 'Check the mask ranges, FFprobe installation and original 30 fps Studio recording.' : action === 'start' || action === 'start-window'
          ? 'Check the Studio draft, URL and brand artwork.' : 'Check the project and use an HTTPS address without credentials.'}) }
        if (action === 'profile') return reply(200,{native,found,open:!!login,origin:site.origin})
        if (project && externalInputs(project,req.headers.origin) && req.headers['x-itsademo-actions'] !== 'approved')
          return reply(400,{error:'Review and approve the external actions for this take.'})
        // Reserve the recorder synchronously after all asynchronous validation.
        if (current) return reply(409,{error:'Another recording is already running on this server.'})
        if (login) return reply(409,{error:'Finish signing in and close the dedicated Chrome window first.'})
        if (action === 'login') {
          const session = login = {}
          const done = () => { if (login === session) login = null }
          try {
            const chrome = await launch(site.origin,['--new-window'])
            chrome.once('close',done)
            await once(chrome,'spawn')
            chrome.unref()
            return reply(202,{native,open:!!login,origin:site.origin,found:true})
          } catch {
            done()
            return reply(503,{error:'Could not open the dedicated browser. Check the Chrome installation and close existing profile windows.'})
          }
        }
        if (action.includes('profile') && !found) return reply(409,{error:'Open Chrome to set up this site’s profile first.'})
        if (action==='preview') {
          // A disposable preview has no addressable take ID or sharing endpoint.
          const job=current={state:{phase:'starting',started:Date.now(),mode:'preview'}}
          const abort=()=>cancel(job)
          res.once('close',abort)
          let temp
          try {
            await mkdir(root,{recursive:true})
            if (res.destroyed) return
            temp=await mkdtemp(join(root,'preview-'))
            await run(job,temp,files,entry)
            current=null
            if (res.destroyed) return
            if (!job.state.movie) return reply(422,{error:job.state.error || 'Could not prepare the preview.'})
            const file=join(temp,'movie.mp4')
            const {size}=await stat(file)
            if (size>256*1024*1024) return reply(413,{error:'Preview exceeds 256 MiB. Shorten the sequence or create the full video.'})
            res.writeHead(200,{'Content-Type':'video/mp4','Content-Length':size,'Cache-Control':'private, no-store'})
            await pipeline(createReadStream(file),res)
          } finally {
            if (current===job) current=null
            res.off('close',abort)
            if (temp) await rm(temp,{recursive:true,force:true,maxRetries:3})
          }
          return
        }
        const job = current = {id,state:{phase:'starting',started:Date.now(),mode:action}}
        try {
          await mkdir(root,{recursive:true})
          await mkdir(dir,{mode:0o700})
        } catch (err) {
          current = null
          if (err.code === 'EEXIST') return reply(409,{error:'This take was already submitted.'})
          throw err
        }
        run(job,dir,files,entry).catch(()=>{
          job.state.warning = 'Could not save recording status. Download any available files before restarting the local server.'
          unpersisted.set(id,job.state)
        }).finally(()=>{ current=null })
        return reply(202,job.state)
      }
      const live = current?.id === id ? current : null
      if (action === 'cancel') cancel(live)
      const state = live?.state || unpersisted.get(id) || JSON.parse(await readFile(join(dir,'status.json'),'utf8'))
      // Keep polling until the worker's files are closed and the job slot is free.
      if (live && ['complete','discarded','failed','cancelled'].includes(state.phase) &&
          (action==='status' || action==='cancel'))
        return reply(200,{mode:state.mode,phase:'finishing',started:state.started})
      if (action === 'status' || action === 'cancel') return reply(200,state)
      if (!state[action]) return reply(404,{error:'This take has no such file.'})
      if (action === 'report') return reply(200,JSON.parse(await readFile(join(dir,'report.json'),'utf8')))
      const pathToMovie = join(dir,'movie.mp4')
      const {size} = await stat(pathToMovie)
      res.writeHead(200,{'Content-Type':'video/mp4','Content-Length':size,'Cache-Control':'no-store'})
      const stream = createReadStream(pathToMovie)
      stream.on('error',()=>res.destroy()).pipe(res)
      res.on('close',()=>stream.destroy())
    } catch {
      if (!res.headersSent) reply(404,{error:'Local take unavailable. Check the server and take folder.'})
    }
  }
}
