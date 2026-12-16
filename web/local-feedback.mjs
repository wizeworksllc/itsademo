import { createHash } from 'node:crypto'
import { readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('./.local/takes/',import.meta.url))
const token = value=>typeof value==='string' && /^[a-f0-9]{64}$/.test(value)
const identifier = value=>typeof value==='string' && /^[a-f0-9]{32}$/.test(value)
const fail = message=>{ throw Object.assign(Error(message),{invalid:true}) }
const digest = value=>createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0,32)
const file = (take,name='feedback.json')=>{
  if (!token(take)) fail('Invalid take.')
  return join(root,take,name)
}
async function read(take) {
  try { return JSON.parse(await readFile(file(take),'utf8')) }
  catch (error) {
    if (error.code==='ENOENT') return {notes:[],revisions:[]}
    throw error
  }
}
async function save(take,data) {
  const path = file(take)
  await writeFile(path+'.new',JSON.stringify(data),{mode:0o600})
  await rename(path+'.new',path)
}

// All mutations, including revocation, use the local share queue. Retain the
// opaque revision to recognize exported review files after a link expires.
export async function registerReview({take,revision,sha256}) {
  const data = await read(take)
  if (data.videoSha256 && data.videoSha256!==sha256) fail('The recording changed.')
  if (data.revisions.includes(revision)) return
  data.revisions.push(revision)
  data.videoSha256 = sha256
  await save(take,data)
}

async function recording(take,sha256) {
  const report = JSON.parse(await readFile(file(take,'report.json'),'utf8'))
  if (!token(sha256) || report.status!=='complete' || report.output?.sha256!==sha256 ||
      !Number.isFinite(report.output.seconds)) fail('The recording could not be matched.')
  const data = await read(take)
  if (data.videoSha256 && data.videoSha256!==sha256) fail('The recording changed.')
  data.videoSha256 = sha256
  return {data,seconds:report.output.seconds}
}

function append(data,seconds,items,source) {
  if (!Array.isArray(items) || !items.length || items.length>250) fail('Choose between 1 and 250 notes.')
  const existing = new Map(data.notes.map(note=>[note.id,note]))
  for (const [index,item] of items.entries()) {
    if (!Number.isFinite(item?.at) || item.at<0 || item.at>seconds+0.25 ||
        typeof item.text!=='string' || !item.text.trim() || item.text.length>500 ||
        (item.author!=null && (typeof item.author!=='string' || item.author.length>60)))
      fail('Check note times, names and text lengths.')
    const at = Math.round(item.at*1000)/1000
    const text = item.text.trim(), author = item.author?.trim() || ''
    const id = item.id ?? digest([source,index,at,text,author])
    if (!identifier(id)) fail('Invalid note identifier.')
    const prior = existing.get(id)
    if (prior) {
      if (prior.at!==at || prior.text!==text || prior.author!==author) fail('A submitted note already has this ID.')
      continue
    }
    if (data.notes.length>=250) fail('This recording already has 250 notes. Export the remaining notes separately.')
    const note = {id,at,text,author,received:Date.now(),resolved:false}
    data.notes.push(note)
    existing.set(id,note)
  }
  data.notes.sort((a,b)=>a.at-b.at || a.received-b.received)
}

export async function receiveFeedback(grant,input) {
  const {take,sha256,revision} = grant
  const {data,seconds} = await recording(take,sha256)
  if (!Array.isArray(input.notes) || input.notes.length>50 || input.notes.some(item=>!identifier(item?.id)))
    fail('Send up to 50 notes at a time.')
  append(data,seconds,input.notes,revision)
  if (!data.revisions.includes(revision)) data.revisions.push(revision)
  if (grant.expires && grant.expires<=Date.now()) fail('This review link expired.')
  await save(take,data)
}

export async function authorFeedback(take,input) {
  if (input?.action==='counts') {
    if (!Array.isArray(input.takes) || input.takes.length>60 || !input.takes.every(token)) fail('Invalid recording list.')
    const counts = await Promise.all(input.takes.map(async id=>{
      const {notes} = await read(id)
      return {take:id,total:notes.length,open:notes.filter(n=>!n.resolved).length}
    }))
    return {counts}
  }
  const {data,seconds} = await recording(take,input?.sha256)
  const before = data.notes.length
  switch (input.action) {
    case 'list': break
    case 'import': {
      const payload = input.payload
      if (!payload || (!payload.videoSha256 && !payload.revision) ||
          (payload.videoSha256!=null && payload.videoSha256!==data.videoSha256) ||
          (payload.revision!=null && !data.revisions.includes(payload.revision)))
        fail('These notes do not match this recording. Open the original take.')
      append(data,seconds,payload.notes,payload.revision || data.videoSha256)
      break
    }
    case 'resolve':
    case 'reopen':
    case 'remove': {
      const index = data.notes.findIndex(note=>note.id===input.id)
      if (index<0) fail('Note no longer available. Refresh feedback.')
      if (input.action==='remove') data.notes.splice(index,1)
      else data.notes[index].resolved = input.action==='resolve'
      break
    }
    default: fail('Unknown feedback action.')
  }
  if (input.action!=='list') await save(take,data)
  return {notes:data.notes,added:Math.max(0,data.notes.length-before)}
}
