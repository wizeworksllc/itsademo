import { createHash } from 'node:crypto'
import { publicPages } from './site-copy.mjs'

// Keys are top-level destinations. Values are resource origins for that
// destination only. Never take the list from a submitted project or job.
export function sitePolicies(config={}) {
  if (!config || typeof config!=='object' || Array.isArray(config)) throw Error('Expected a live site map.')
  return Object.entries(config).map(([origin,resources])=>{
    if (!Array.isArray(resources) || resources.length>15) throw Error('Expected up to 15 resource origins.')
    const origins=[origin,...resources]
    if (new Set(origins).size!==origins.length) throw Error('Duplicate live site origin.')
    for (const name of origins) {
      const [url]=publicPages([name+'/'])
      if (url.origin!==name) throw Error('Expected an exact HTTPS origin.')
    }
    return {origins,id:createHash('sha256').update(JSON.stringify(origins)).digest('hex')}
  })
}

export function livePolicy(policies,revision,publicSites=false) {
  if (!revision?.plan) return null
  const {draft,plan}=revision
  if (draft.voice || draft.scenes.length>10 || plan.steps>100) return null
  const configured=policies?.find(p=>p.origins[0]===plan.site)
  if (configured) return configured
  if (publicSites!==true) return null
  // The reviewed starting origin is the only automatic permission. A page
  // cannot add dependencies to the list. DNS is checked at connection time.
  try {return sitePolicies({[plan.site]:[]})[0]} catch {return null}
}

// Check documents independently from the network boundary, including
// navigations to a host otherwise approved just for scripts or APIs.
export async function livePage(context,page,policy,onBlocked,stats) {
  let stopped=false
  const stop=()=>{
    if (stopped) return
    stopped=true
    onBlocked()
    void context.close().catch(()=>{})
  }
  const allowed=(value,document)=>{
    const url=URL.parse(value)
    return url && !url.username && !url.password && url.protocol==='https:' &&
      (document?policy.origins[0]===url.origin:policy.origins.includes(url.origin))
  }
  context.on('page',stop)
  page.on('download',stop)
  // Chromium can follow a redirect without calling the route handler again.
  // The proxy still denies unlisted hosts. Stop on the request event too.
  page.on('request',request=>{
    if (request.isNavigationRequest() && !allowed(request.url(),true) && request.frame()===page.mainFrame()) stop()
  })
  page.on('framenavigated',frame=>{
    if (frame===page.mainFrame() && !allowed(frame.url(),true)) stop()
  })
  await context.route('**/*',async route=>{
    const request=route.request()
    const doc=request.isNavigationRequest()
    if (!allowed(request.url(),doc)) {
      if (doc && request.frame()===page.mainFrame()) stop()
      else stats.blockedResources++
      return route.abort().catch(()=>{})
    }
    await route.continue().catch(()=>{})
  })
  page.on('response',response=>{
    if (!response.ok()) return
    const request=response.request()
    if (request.isNavigationRequest() && request.frame()===page.mainFrame()) stats.documents++
    if (allowed(request.url(),false) && ['xhr','fetch'].includes(request.resourceType())) stats.apiResponses++
  })
  return ()=>{
    if (stopped || !stats.documents) throw Error('Live page could not be verified.')
  }
}
