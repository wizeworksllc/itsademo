import { createHash,randomBytes } from 'node:crypto'
import { createReadStream,createWriteStream } from 'node:fs'
import { mkdir,readFile,rm,stat,writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { projectPlan,verifyIndex,decodeIndex,indexSize,magic,maxIndex,prefixSize } from './public/backup-plan.mjs'

const token=()=>randomBytes(32).toString('hex')
const mediaName=mode=>mode==='audio-import'?'track.pcm':'movie.mp4'
const hash=()=>createHash('sha256')
const limit=8*1024**3
const cleanup=dirs=>Promise.all(dirs.map(dir=>rm(dir,{recursive:true,force:true,maxRetries:3})))

async function sendBackup(req,res,root) {
  const chunks=[]
  let length=0
  for await (const chunk of req) {
    length+=chunk.length
    if (length>maxIndex) throw Error('The project index exceeds 64 MiB.')
    chunks.push(chunk)
  }
  const input=JSON.parse(Buffer.concat(chunks))
  const plan=projectPlan(input)
  const assets=[],files=[]
  let total=0
  for (const key of plan.media.keys()) {
    if (res.destroyed) return
    const dir=join(root,key)
    const {mode,movie,track}=JSON.parse(await readFile(join(dir,'status.json'),'utf8'))
    const report=JSON.parse(await readFile(join(dir,'report.json'),'utf8'))
    const file=join(dir,mediaName(mode))
    const size=movie || track?(await stat(file)).size:0
    total+=size
    if (total>limit) throw Error('The project exceeds the 8 GiB backup limit.')
    if (size) {
      const digest=hash()
      for await (const part of createReadStream(file)) {
        if (res.destroyed) return
        digest.update(part)
      }
      if (digest.digest('hex')!==(track?report.sha256:report.output?.sha256))
        throw Error('A recording or audio file has changed. Restore the original before making a backup.')
      files.push(file)
    }
    assets.push({id:token(),mode,report,size})
  }
  // Do not embed the local recorder's live IDs in the archive.
  plan.remap(assets.map(a=>a.id))
  const data={project:plan.project,entry:plan.entry,kits:input.kits,assets}
  await verifyIndex(data)
  const bytes=Buffer.from(JSON.stringify(data))
  if (bytes.length>maxIndex || total+prefixSize+bytes.length>limit) throw Error('This project is too large for one backup.')
  const prefix=Buffer.alloc(prefixSize)
  prefix.write(magic)
  prefix.writeUInt32BE(bytes.length,magic.length)
  prefix.write(hash().update(bytes).digest('hex'),magic.length+4)
  res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Length':total+prefixSize+bytes.length,
    'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'})
  await pipeline((async function* () {
    yield prefix
    yield bytes
    for (const file of files) yield* createReadStream(file)
  })(),res)
}

// Read exactly one segment at a time. An archive never chooses a disk path.
function reader(req) {
  const stream=req[Symbol.asyncIterator]()
  let rest=Buffer.alloc(0)
  async function* parts(n) {
    while (n) {
      if (!rest.length) {
        const next=await stream.next()
        if (next.done) throw Error('The backup ended unexpectedly.')
        rest=next.value
      }
      const piece=rest.subarray(0,n)
      rest=rest.subarray(piece.length)
      n-=piece.length
      yield piece
    }
  }
  async function read(n) {
    const chunks=[]
    for await (const piece of parts(n)) chunks.push(piece)
    return Buffer.concat(chunks)
  }
  return {read,parts}
}

async function restore(req,res,root,reply,receipts) {
  const total=Number(req.headers['content-length'])
  if (!Number.isSafeInteger(total) || total<prefixSize || total>limit) throw Error('Choose a complete backup up to 8 GiB.')
  const {read,parts}=reader(req)
  const prefix=await read(prefixSize)
  const {data,digest}=await decodeIndex(prefix,await read(indexSize(prefix)),total)
  if (req.headers['x-itsademo-index']!==digest) throw Error('The selected file changed. Choose it again.')
  const dirs=[],ids=[]
  await mkdir(root,{recursive:true})
  try {
    for (const {mode,report,size} of data.assets) {
      if (res.destroyed) throw Error('Restore cancelled.')
      const id=token(),dir=join(root,id)
      await mkdir(dir,{mode:0o700})
      dirs.push(dir)
      ids.push(id)
      const audio=mode==='audio-import'
      if (size) {
        const digest=hash()
        let header=Buffer.alloc(0)
        await pipeline((async function* () {
          for await (const chunk of parts(size)) {
            if (!audio && header.length<8) header=Buffer.concat([header,chunk.subarray(0,8-header.length)])
            digest.update(chunk)
            yield chunk
          }
        })(),createWriteStream(join(dir,mediaName(mode)),{flags:'wx',mode:0o600}))
        if (!audio && header.toString('latin1',4,8)!=='ftyp') throw Error('Invalid MP4 in backup.')
        if (digest.digest('hex')!==(audio?report.sha256:report.output.sha256))
          throw Error('A media file is damaged. Choose another backup.')
      }
      const status={mode,phase:report.status,report:true,movie:!audio && !!size,track:audio}
      await writeFile(join(dir,'report.json'),JSON.stringify(report),{flag:'wx'})
      await writeFile(join(dir,'status.json'),JSON.stringify(status),{flag:'wx'})
    }
    if (res.destroyed) throw Error('Restore cancelled.')
    // Only the browser that received this one-time receipt can roll back its
    // new copies on a quota/conflict failure. Never take cleanup paths as input.
    const receipt=token()
    receipts.set(receipt,dirs)
    setTimeout(()=>receipts.delete(receipt),120000).unref()
    reply(201,{ids,receipt})
  } catch (e) {
    await cleanup(dirs)
    throw e
  }
}

export function backupService(root) {
  const receipts=new Map()
  return async (req,res,reply,action,id)=>{
    try {
      if (action==='backup') return await sendBackup(req,res,root)
      if (action==='restore') return await restore(req,res,root,reply,receipts)
      const dirs=receipts.get(id)
      if (!dirs) return reply(404,{error:'Restore receipt expired.'})
      receipts.delete(id)
      if (action==='restore-discard') await cleanup(dirs)
      reply(200,{ok:true})
    } catch (e) {
      if (res.headersSent) return res.destroy()
      const message=e.code==='ENOENT'?'A local recording, report or audio file is missing. Recover it and try again.':
        e.code?'Check local disk space and access to the take folder.':
        e instanceof SyntaxError || e instanceof TypeError?'Invalid backup or project data.':e.message
      if (!res.destroyed) reply(422,{error:message})
    }
  }
}
