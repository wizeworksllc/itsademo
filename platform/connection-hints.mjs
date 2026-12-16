import { resourcePolicy } from './live-sites.mjs'
import { requireThat } from './jobs.mjs'

const types=new Set(['API','script','stylesheet','image','font','media','other'])
const lifetime=30*60*1000

// Best-effort diagnostics, never permissions. Limit how much a recorder
// can leave in memory and serve names only when the author asks for them.
export function connectionHints(now=Date.now) {
  const entries=new Map()
  function drop(id) {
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
    if (entries.size>=256) drop(entries.keys().next().value)
    const timer=setTimeout(()=>drop(id),lifetime)
    timer.unref()
    entries.set(id,{...source,sites:clean,timer,expires:now()+lifetime})
  }
  function available(job,user,revision,live,microsoft) {
    const entry=entries.get(job.id)
    if (!entry || !live || !job.live || entry.expires<=now() || entry.author!==user.id ||
        entry.project!==user.project || entry.workspace!==user.workspace ||
        job.revision!==revision || !['completed','failed'].includes(job.state) ||
        (job.live!==live.id && job.live!==microsoft?.id) || entry.site!==live.origins[0]) return []
    return entry.sites.filter(item=>!live.origins.includes(item.origin))
  }
  return {save,available,drop,changed,close(){for (const id of entries.keys()) drop(id)}}
}
