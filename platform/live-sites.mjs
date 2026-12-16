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

// A separate policy ID pins the exact temporary destinations. No origin
// from a job, redirect or page is ever added to the supervisor's list.
const microsoft=['https://login.microsoftonline.com','https://aadcdn.msauth.net',
  'https://aadcdn.msftauth.net','https://logincdn.msauth.net','https://logincdn.msftauth.net']

export function microsoftPolicy(base) {
  if (!base || base.origins.some(origin=>microsoft.includes(origin))) return null
  const id=createHash('sha256').update(JSON.stringify([base.id,'microsoft',microsoft])).digest('hex')
  return {id,origins:base.origins,signin:microsoft}
}

export function jobPolicy(base,enabled,job) {
  if (!base || job.live===base.id) return base
  const extra=enabled && job.controller && microsoftPolicy(base)
  return extra && extra.id===job.live?extra:null
}

// Check documents independently from the network boundary, including
// navigations to a host otherwise approved just for scripts or APIs.
export async function livePage(context,page,policy,onBlocked,stats) {
  let stopped=false,popup=null,epoch=0,visited=false
  let signin=policy.signin
  const stop=()=>{
    if (stopped) return
    stopped=true
    onBlocked()
    void context.close().catch(()=>{})
  }
  const allowed=(value,document)=>{
    const url=URL.parse(value)
    return url && !url.username && !url.password && url.protocol==='https:' &&
      (document?policy.origins[0]===url.origin || signin?.[0]===url.origin:
        policy.origins.includes(url.origin) || signin?.includes(url.origin))
  }
  function watch(tab) {
    tab.on('download',stop)
    const navigate=frame=>{
      if (frame!==tab.mainFrame()) return
      epoch++
      if (tab!==page && frame.url()==='about:blank') return
      if (!allowed(frame.url(),true)) return stop()
      if (signin && new URL(frame.url()).origin===signin[0]) visited=true
    }
    tab.on('framenavigated',navigate)
    if (tab!==page) navigate(tab.mainFrame())
  }
  watch(page)
  context.on('page',tab=>{
    if (!signin || popup) return stop()
    popup=tab
    watch(tab)
    tab.once('close',()=>{epoch++;popup=null})
    void tab.opener().then(opener=>{if (!tab.isClosed() && opener!==page) stop()},stop)
  })
  // A popup's initial request can precede its frame. Reject an unknown
  // document destination even then, including on a redirect.
  function main(request) {
    try {return !request.frame().parentFrame()} catch {return true}
  }
  context.on('request',request=>{
    if (request.isNavigationRequest() && !allowed(request.url(),true) && main(request)) stop()
  })
  await context.route('**/*',async route=>{
    const request=route.request()
    const doc=request.isNavigationRequest()
    if (!allowed(request.url(),doc) ||
        (doc && signin && new URL(request.url()).origin===signin[0] && !main(request))) {
      if (doc && main(request)) stop()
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
  const check=()=>{
    if (stopped || !stats.documents) throw Error('Live page could not be verified.')
  }
  check.current=()=>({tab:popup??page,epoch,visited})
  check.finishSignIn=()=>{
    if (popup || (signin && !visited)) throw Error('Finish private sign-in first.')
    signin=null
    check()
  }
  return check
}
