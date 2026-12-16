import { createHash, randomBytes } from 'node:crypto'
import { mkdir, readFile, rename, writeFile, open, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { registerReview, receiveFeedback, authorFeedback } from './local-feedback.mjs'
import { chapterList } from './local-assembly.mjs'
import { captionPlan,captionWindow,defaultCaptions } from './public/caption-plan.mjs'

const root = fileURLToPath(new URL('./.local/shares/',import.meta.url))
const takes = fileURLToPath(new URL('./.local/takes/',import.meta.url))
const hash = value=>createHash('sha256').update(value).digest('hex')
const valid = value=>typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)
const pathFor = token=>join(root,hash(token)+'.json')
const random = ()=>randomBytes(16).toString('hex')
const active = grant=>grant && !grant.revoked && (!grant.expires || grant.expires>Date.now())
async function read(path) {
  try { return JSON.parse(await readFile(path,'utf8')) }
  catch (err) { if (err.code !== 'ENOENT') throw err }
}

// Only a finished take with a matching report, digest and actual MP4 is eligible.
// Keep the verified handle open for the range response.
async function movie({take,sha256}) {
  if (!valid(take) || !valid(sha256)) throw Error()
  const dir = join(takes,take)
  const [state,report] = await Promise.all(['status.json','report.json'].map(name=>read(join(dir,name))))
  if (state?.phase !== 'complete' || !state.movie || !state.report ||
      report?.status !== 'complete' || report.output?.sha256 !== sha256) throw Error()
  const handle = await open(join(dir,'movie.mp4'),'r')
  try {
    const {size} = await handle.stat()
    if (!size || size !== report.output.bytes || size > 256*1024*1024) throw Error()
    const digest = createHash('sha256')
    for await (const bytes of handle.createReadStream({start:0,autoClose:false})) digest.update(bytes)
    if (digest.digest('hex') !== sha256) throw Error()
    return {handle,size,report,assembled:report.kind==='assembly' && state.mode==='assemble'}
  } catch (err) { await handle.close(); throw err }
}

async function store(path,grant) {
  await mkdir(root,{recursive:true,mode:0o700})
  const tmp = path+'.'+random()
  await writeFile(tmp,JSON.stringify(grant),{flag:'wx',mode:0o600})
  try { await rename(tmp,path) }
  catch (err) { await unlink(tmp).catch(()=>{}); throw err }
}

// Serialize changes on this loopback server. The browser stores an independent
// random management key. Knowing its derived viewer token gives no edit access.
let mutations = Promise.resolve()
async function processRequest(req,reply,limit,handler) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size>limit) return reply(413,{error:'Request too large.'})
    chunks.push(chunk)
  }
  let input
  try { input = JSON.parse(Buffer.concat(chunks).toString('utf8')) }
  catch { return reply(400,{error:'Invalid JSON.'}) }
  mutations = mutations.then(()=>handler(input)).catch(error=>reply(error.invalid ? 400 : 503,
    {error:error.invalid ? error.message : 'Could not access local storage. Please try again.'}))
  return mutations
}

export function manageShare(req,reply,owner,action) {
  if (action==='feedback') return processRequest(req,reply,1_000_000,async input=>
    reply(200,await authorFeedback(owner,input)))
  const token = hash('viewer/'+owner)
  const path = pathFor(token)
  const result = grant=>active(grant) ? {token,kind:grant.kind,take:grant.take,title:grant.title,expires:grant.expires,
    revision:grant.revision,track:grant.track?.id,lines:grant.track?.cues.length} : null
  return processRequest(req,reply,['link-create','link-captions'].includes(action)?512000:4096,async input=>{
    const old = await read(path)
    if (action === 'link-status') return reply(200,{link:result(old)})
    if (action === 'link-revoke') {
      // A tombstone also covers a create request whose response was lost.
      await store(path,{revoked:true})
      return reply(200,{link:null})
    }
    // Text changes have their own revision so review notes stay linked to the same video.
    const editing=action==='link-captions'
    let next
    if (action === 'link-create') {
      if (old) return reply(409,{error:'Link key already used. Reopen Share.'})
      const {kind,title,days} = input || {}
      if (!['review','approved'].includes(kind) || typeof title !== 'string' || !title.trim() || title.length>90 ||
          ![0,1,7,30].includes(days) || (!days && kind==='review'))
        return reply(400,{error:'Check the link title and expiration.'})
      next = {kind,title:title.trim(),expires:days ? Date.now()+days*86400000 : null}
    } else if (editing) {
      if (!active(old) || old.take!==input?.take || old.revision!==input.revision || old.track?.id!==input.track)
        return reply(409,{error:'The video or transcript changed. Reopen Share.'})
      next=old
    } else {
      if (!active(old)) return reply(200,{link:null})
      if (old.kind!=='approved' || old.take!==input?.from)
        return reply(409,{error:'The link changed. Reopen Share before replacing this recording.'})
      next = old
    }
    const grant = editing ? {...old} : {...next,take:input.take,sha256:input.sha256,revision:random()}
    // Never carry a prior transcript to a newly approved take.
    delete grant.track
    if (editing && input.cues===null) {
      await store(path,grant)
      return reply(200,{link:result(grant)})
    }
    try {
      const {handle,assembled,report} = await movie(grant)
      await handle.close()
      if (editing || (action==='link-create' && input.cues!==undefined)) {
        try {
          if (!assembled || !Number.isSafeInteger(report.frames) || report.frames<=0) throw Error()
          const plan=captionPlan({...defaultCaptions(),cues:input.cues})
          const {cues}=captionWindow(plan,0,report.frames)
          if (report.captions && JSON.stringify(report.captions.cues)!==JSON.stringify(cues)) throw Error()
          grant.track={id:random(),burned:!!report.captions,cues}
        } catch { return reply(400,{error:'Check the saved captions and their timing for this video.'}) }
      }
      // Only publish chapter labels and offsets already embedded in the shared video.
      grant.chapters = assembled ? await chapterList(join(takes,grant.take,'movie.mp4')) : undefined
    }
    catch { return reply(409,{error:'Could not verify this completed take. Open it in Review and check the MP4.'}) }
    if (!editing && grant.kind==='review') await registerReview(grant)
    await store(path,grant)
    return reply(200,{link:result(grant)})
  })
}

function range(value,size) {
  if (!value) return [0,size-1]
  const match = /^bytes=(\d*)-(\d*)$/.exec(value)
  if (!match || !(match[1] || match[2])) return
  const start = match[1] ? Number(match[1]) : Math.max(0,size-Number(match[2]))
  const end = match[1] && match[2] ? Math.min(Number(match[2]),size-1) : size-1
  if (start<=end && start<size) return [start,end]
}

export async function sharedVideo(req,res,port) {
  res.setHeader('Cache-Control','private, no-store')
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('Referrer-Policy','no-referrer')
  res.setHeader('Cross-Origin-Resource-Policy','same-origin')
  res.setHeader('X-Robots-Tag','noindex, nofollow')
  const end = status=>{res.writeHead(status);res.end()}
  if (!['127.0.0.1:'+port,'localhost:'+port].includes(req.headers.host)) return end(404)
  const inbox = /^\/view\/([a-f0-9]{64})\/feedback$/.exec(req.url)
  if (inbox) {
    if (req.method!=='POST') return end(405)
    if (req.headers.origin!=='http://'+req.headers.host || req.headers['content-type']!=='application/json' ||
        req.headers['x-itsademo']!=='review' || (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site']!=='same-origin'))
      return end(403)
    const reply = (code,value)=>{
      res.writeHead(code,{'Content-Type':'application/json'})
      res.end(JSON.stringify(value))
    }
    try {
      return await processRequest(req,reply,200000,async input=>{
        const grant = await read(pathFor(inbox[1]))
        if (!active(grant) || grant.kind!=='review' || grant.revision!==input?.revision)
          return reply(404,{error:'This link is unavailable for feedback. Export your notes to keep a copy.'})
        await receiveFeedback(grant,input)
        return reply(200,{accepted:true})
      })
    } catch { return end(400) }
  }
  const match = /^\/view\/([a-f0-9]{64})(?:\/([a-f0-9]{32})\.(mp4|json))?$/.exec(req.url)
  if (!match) return end(404)
  if (!['HEAD','GET'].includes(req.method)) return end(405)
  const path = pathFor(match[1])
  let handle
  try {
    const grant = await read(path)
    if (!active(grant)) return end(404)
    const {title,revision,kind,expires} = grant
    if (!match[2]) {
      res.setHeader('Content-Type','application/json')
      return res.end(JSON.stringify({title,revision,kind,expires,chapters:grant.chapters,track:grant.track?.id}))
    }
    if (match[3]==='json') {
      if (grant.track?.id!==match[2]) return end(404)
      res.setHeader('Content-Type','application/json')
      return res.end(JSON.stringify({burned:grant.track.burned,cues:grant.track.cues}))
    }
    if (revision!==match[2]) return end(404)
    const movieFile = await movie(grant)
    handle = movieFile.handle
    const {size} = movieFile
    const latest = await read(path)
    if (!active(latest) || latest.revision!==revision) return end(404)
    res.setHeader('Accept-Ranges','bytes')
    const span = range(req.headers.range,size)
    if (!span) {
      res.setHeader('Content-Range','bytes */'+size)
      return end(416)
    }
    const [start,endByte] = span
    if (req.headers.range) res.setHeader('Content-Range','bytes '+start+'-'+endByte+'/'+size)
    res.writeHead(req.headers.range?206:200,{'Content-Type':'video/mp4','Content-Length':endByte-start+1})
    if (req.method==='HEAD' || res.destroyed) return res.end()
    const stream = handle.createReadStream({start,end:endByte})
    handle = null
    stream.on('error',()=>res.destroy()).pipe(res)
    res.on('close',()=>stream.destroy())
  } catch {
    if (!res.headersSent) end(404)
    else res.destroy()
  } finally { await handle?.close().catch(()=>{}) }
}
