import { resourcePolicy } from './live-sites.mjs'
import { requireThat } from './jobs.mjs'

const types=new Set(['API','script','stylesheet','image','font','media','other'])
const lifetime=30*60*1000

// Best-effort diagnostics, never permissions. Limit how much a recorder
// can leave in memory and serve names only when the author asks for them.
export function connectionHints(now=Date.now,cache) {
  const entries=new Map()
  const name=id=>cache.name('hints',id)
  function drop(id) {
    if (cache) return cache.run(client=>client.del(name(id))).catch(()=>{})
    clearTimeout(entries.get(id)?.timer)
    entries.delete(id)
  }
  function changed(workspace,project) {
    for (const [id,item] of entries)
      if (item.workspace===workspace && item.project===project) drop(id)
  }
  function save(id,source,sites) {
    requireThat(!entries.has(id) && Array.isArray(sites) && sites.length>0 && sites.length<=15)
    const clean=sites.map(item=>{
      const {origin,kinds}=item??{}
      requireThat(Array.isArray(kinds) && kinds.length && kinds.length<=types.size &&
        kinds.every(kind=>types.has(kind)) && new Set(kinds).size===kinds.length)
      return {origin,kinds:[...kinds]}
    })
    try {resourcePolicy(source.site,clean.map(item=>item.origin))}
    catch {requireThat(false,400)}
    const entry={...source,sites:clean,expires:now()+lifetime}
    if (cache) {
      const box=cache.seal(id,entry)
      return cache.run(client=>client.set(name(id),box,{condition:'NX',expiration:{type:'PX',value:lifetime}}))
        .then(result=>requireThat(result==='OK',409))
    }
    if (entries.size>=256) drop(entries.keys().next().value)
    const timer=setTimeout(()=>drop(id),lifetime)
    timer.unref()
    entries.set(id,{...entry,timer})
  }
  function available(job,user,revision,live,microsoft,entry=entries.get(job.id)) {
    if (!entry || !live || !job.live || entry.expires<=now() || entry.author!==user.id ||
        entry.version!==user.version ||
        entry.project!==user.project || entry.workspace!==user.workspace ||
        job.revision!==revision || !['completed','failed'].includes(job.state) ||
        (job.live!==live.id && job.live!==microsoft?.id) || entry.site!==live.origins[0]) return []
    return entry.sites.filter(item=>!live.origins.includes(item.origin))
  }
  // Batch one workspace page into a single read. Missing diagnostics
  // must not prevent playback, cancellation or opening the workspace.
  async function lookup(jobs,user,revision,live,microsoft) {
    const result=new Map()
    const cutoff=now()-lifetime
    const pending=jobs.filter(job=>job.live && job.revision===revision && (job.updated??Infinity)>cutoff &&
      ['completed','failed'].includes(job.state) && (job.live===live.id || job.live===microsoft?.id))
    if (!pending.length) return result
    const boxes=cache?await cache.run(client=>client.mGet(pending.map(job=>name(job.id)))).catch(()=>[]):[]
    for (const [i,job] of pending.entries()) {
      const sites=available(job,user,revision,live,microsoft,cache?.open(job.id,boxes[i]))
      if (sites.length) result.set(job.id,sites)
    }
    return result
  }
  return {save,available,lookup,drop,changed,close(){for (const id of entries.keys()) drop(id)}}
}
