import { readEditable } from './model.mjs'
import { cuts } from './cut-plan.mjs'
import { mixPlan,tracks } from './mix-plan.mjs'
import { captionPlan } from './caption-plan.mjs'
import { validatePlan } from './mask-plan.mjs'
import { matchesTake,fingerprint } from './evidence.mjs'
import { validate } from './brand-kit.mjs'

export const magic='ITSADEMO1\n',prefixSize=magic.length+4+64,maxIndex=64*1024*1024
const id=value=>typeof value==='string' && /^[a-f0-9]{64}$/.test(value)
const number=n=>Number.isSafeInteger(n) && n>=0
const text=(s,n)=>typeof s==='string' && s.length<=n
function check(ok,reason='Invalid project backup.') {
  if (!ok) throw Error(reason)
}
const fields=(obj,keys)=>Object.fromEntries(keys.filter(k=>obj[k]!==undefined).map(k=>[k,obj[k]]))
const runKeys=['at','status','seconds','take','video','source','masked','manual','assembled','imported',
  'profile','maskPlan','clips','mix','captions','cutName','approvedAt']

// A backup contains editable data, never authority to poll a job or manage a link.
// Walk typed references only. Free text can legitimately contain a 64-digit string.
export function projectPlan(input) {
  const media=new Map(),brands=new Set(),refs=[]
  function brand(key) {
    check(id(key),'Invalid brand reference.')
    brands.add(key)
  }
  function draft(value) {
    const {brand:ref,...body}=value
    const result=readEditable(body)
    if (ref) {
      brand(ref.id)
      check(text(ref.name,64))
      result.brand={id:ref.id,name:ref.name}
    }
    return result
  }
  function reference(obj,key) {
    check(id(obj[key]))
    refs.push([obj,key])
  }
  const project=draft(input.project)
  const raw=structuredClone(input.entry)
  check(Array.isArray(raw.versions))
  const entry={versions:raw.versions.map(v=>{
    check(!v.pending,'Finish the current recording or render before backing up.')
    check(number(v.at) && Array.isArray(v.runs) && (v.label===undefined || text(v.label,120)))
    const version={...fields(v,['at','label']),draft:draft(v.draft),runs:[]}
    for (const item of v.runs) {
      const run=fields(item,runKeys)
      check(number(run.at) && text(run.status,30) && Number.isFinite(run.seconds) &&
        (run.cutName===undefined || text(run.cutName,80)) && (!run.video || id(run.video)))
      if (run.maskPlan) run.maskPlan=validatePlan(run.maskPlan)
      if (run.take!==undefined) {
        reference(run,'take')
        check(!media.has(run.take))
        media.set(run.take,{run,version})
      }
      version.runs.push(run)
    }
    return version
  })}
  function audio(mix) {
    const sound=mixPlan(mix)
    for (const key of tracks) {
      const track=sound?.[key]
      if (!track) continue
      reference(track,'id')
      const old=media.get(track.id)
      check(!old || old.track?.sha256===track.sha256 && old.track.samples===track.samples)
      media.set(track.id,{track})
    }
    return sound
  }
  function timeline(clips) {
    check(Array.isArray(clips))
    if (!clips.length) return []
    // Validate geometry and ranges without forcing the author to finish labels first.
    const test=structuredClone(clips)
    for (const clip of test) {
      check(text(clip.title,80))
      if (!clip.title.trim()) clip.title='Untitled'
      for (const m of clip.annotations || []) if (text(m.text,100) && !m.text.trim()) m.text='Label'
    }
    cuts(test,true,{allowCardsOnly:true})
    for (const c of clips) {
      if (c.brand!==undefined) brand(c.brand)
      if (c.reviewIndex!==undefined) check(number(c.reviewIndex))
      if (c.card) {check(c.take===undefined);continue}
      reference(c,'take')
      const source=media.get(c.take)
      check(source?.run?.status==='complete' && !source.run.assembled && source.run.at===Date.parse(c.finishedAt) &&
        (!source.run.video || source.run.video===c.sha256),'A chapter is missing its original take.')
      source.clips??=[]
      source.clips.push(c)
    }
    return clips
  }
  function captions(track) {
    if (track===undefined) return
    const test=structuredClone(track)
    for (const cue of test.cues) {
      check(text(cue.text,240))
      if (!cue.text.trim()) cue.text='Caption'
    }
    captionPlan(test)
    return track
  }
  function review(ref) {
    if (!ref) return
    check(media.get(ref.take)?.run?.assembled && id(ref.sha256))
    const result=fields(ref,['take','sha256'])
    reference(result,'take')
    return result
  }
  for (const v of entry.versions) for (const r of v.runs) {
    if (r.clips!==undefined) r.clips=timeline(r.clips)
    if (r.mix!==undefined) r.mix=audio(r.mix)
    if (r.captions!==undefined) r.captions=captionPlan(r.captions)
  }
  if (raw.assembly!==undefined) entry.assembly=timeline(raw.assembly)
  if (raw.mix!==undefined) entry.mix=audio(raw.mix)
  if (raw.subtitles!==undefined) entry.subtitles=captions(raw.subtitles)
  if (raw.assemblyReview) entry.assemblyReview=review(raw.assemblyReview)
  if (raw.follow) {
    entry.follow=fields(raw.follow,['captions','voice','music'])
    check(Object.values(entry.follow).every(v=>typeof v==='boolean'))
  }
  if (raw.savedCuts!==undefined) entry.savedCuts=raw.savedCuts.map(c=>{
    check(text(c.name,80) && c.name.trim() && number(c.at) && Number.isInteger(c.index) &&
      c.index>=-1 && c.index<Math.max(1,c.clips.length) && number(c.offset))
    check(c.selection===undefined || Number.isInteger(c.selection))
    return {...fields(c,['name','at','index','offset','selection']),clips:timeline(c.clips),
      mix:audio(c.mix),subtitles:captions(c.subtitles),review:review(c.review)}
  })
  check(media.size<=1000,'A backup can contain up to 1,000 media files.')
  return {project,entry,media,brands,remap(ids) {
    check(ids.length===media.size && ids.every(id) && new Set(ids).size===ids.length)
    const replacements=new Map([...media.keys()].map((old,i)=>[old,ids[i]]))
    for (const [obj,key] of refs) obj[key]=replacements.get(obj[key])
  }}
}

export async function verifyIndex(data) {
  const plan=projectPlan(data)
  const {assets,kits}=data
  check(Array.isArray(assets) && assets.length===plan.media.size && Array.isArray(kits) && kits.length===plan.brands.size)
  const missing=new Set(plan.brands)
  for (const kit of kits) {
    validate(kit)
    check(missing.delete(await fingerprint(new TextEncoder().encode(JSON.stringify(kit)))),'Brand artwork does not match this project.')
  }
  let i=0
  for (const [key,{track,run,version,clips}] of plan.media) {
    const {id:ref,report,mode,size}=assets[i++]
    check(key===ref && number(size))
    if (track) {
      check(mode==='audio-import' && report.kind==='audio' && report.status==='complete' &&
        report.sha256===track.sha256 && report.samples===track.samples && size===track.samples*4,'Invalid audio in backup.')
      continue
    }
    const expected=run.manual?'supervise':run.masked?'mask':run.imported?'import':run.assembled?'assemble':'start'
    check((mode===expected || (expected==='start' && ['start-window','start-profile','start-profile-window'].includes(mode))) &&
      Date.parse(report.finishedAt)===run.at && run.status===report.status &&
      await matchesTake(report,version,mode,run.clips,run.mix,run.captions),'A report differs from its saved version.')
    if (run.status==='complete') {
      const hash=report.output?.sha256
      check(id(hash) && size>0 && size===report.output.bytes && (!run.video || run.video===hash) &&
        (!run.maskPlan || run.maskPlan.sha256===hash) && (!clips || clips.every(c=>c.sha256===hash)),
        'Recording identity or size differs from its report.')
    } else check(size===0)
  }
  return plan
}

export function indexSize(prefix) {
  check(new TextDecoder().decode(prefix.slice(0,magic.length))===magic,'Choose an ItsaDemo! backup file.')
  const size=new DataView(prefix.buffer,prefix.byteOffset).getUint32(magic.length)
  check(size>0 && size<=maxIndex,'Invalid backup index size.')
  return size
}
export async function decodeIndex(prefix,bytes,total) {
  const digest=await fingerprint(bytes)
  check(digest===new TextDecoder().decode(prefix.slice(-64)),'The backup index is damaged.')
  const data=JSON.parse(new TextDecoder().decode(bytes))
  const plan=await verifyIndex(data)
  check(prefixSize+bytes.length+data.assets.reduce((n,a)=>n+a.size,0)===total,'Backup size mismatch. Choose the complete file.')
  return {plan,data,digest}
}
