import { createHash } from 'node:crypto'
import { isIP } from 'node:net'

const allowed=new Set(['text/css','application/javascript','text/javascript','image/png','image/jpeg',
  'image/webp','image/svg+xml','image/avif','image/gif','font/woff2','font/woff'])
export const maxSiteBytes=6*1024**2
export function checkSite(ok) {
  if (!ok) throw Error('The site copy does not match the approved public page.')
}

export function publicPages(urls) {
  checkSite(Array.isArray(urls) && urls.length>0 && urls.length<=40 && new Set(urls).size===urls.length)
  const pages=urls.map(text=>{
    const url=new URL(text)
    checkSite(text===url.href && text.length<=2048 && url.protocol==='https:' && !url.port &&
      !url.username && !url.password && !text.includes('?') && !text.includes('#') &&
      !isIP(url.hostname) && /^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(url.hostname) &&
      !/\.(?:internal|localhost|local|home|lan|arpa|onion)$/.test(url.hostname))
    return url
  })
  checkSite(pages.every(url=>url.origin===pages[0].origin))
  return pages
}

export function verifyCopy({revision,captured,files}) {
  checkSite(/^[a-f0-9]{64}$/.test(revision) && new Date(captured).toISOString()===captured)
  publicPages(files.map(file=>file.url))
  let total=0
  for (const [i,{type,data}] of files.entries()) {
    checkSite(i===0?type==='text/html':allowed.has(type))
    checkSite(typeof data==='string' && data.length>0 && data.length<=maxSiteBytes*4/3)
    const bytes=Buffer.from(data,'base64')
    total+=bytes.length
    checkSite(total<=maxSiteBytes && bytes.toString('base64')===data)
  }
  return createHash('sha256').update(JSON.stringify({revision,captured,files})).digest('hex')
}

export function eligible(copy,revision) {
  if (!copy || !revision?.plan || revision.id!==copy.revision || revision.draft.voice) return false
  const {scenes}=revision.draft
  return new URL(revision.draft.url).href===copy.files[0].url && scenes.length<=10 && revision.plan.steps<=100 &&
    scenes.every(scene=>scene.steps.every(step=>!['type','select'].includes(step.action)))
}

// The browser has no network interface beyond loopback. Fulfill only these
// in-memory GETs. A missing resource or extra document invalidates the take.
export async function replaySite(context,page,copy,onBlocked) {
  const files=new Map(copy.files.map(file=>[file.url,file]))
  let navigated=false,blocked=false
  function stop() {
    if (blocked) return
    blocked=true
    onBlocked()
    void context.close().catch(()=>{})
  }
  context.on('page',stop)
  page.on('download',stop)
  page.on('framenavigated',frame=>{
    if (frame!==page.mainFrame() || frame.url().split('#')[0]!==copy.files[0].url) stop()
  })
  await context.routeWebSocket('**/*',stop)
  await context.route('**/*',async route=>{
    const request=route.request()
    const file=files.get(request.url())
    const document=request.isNavigationRequest()
    if (!file || request.method()!=='GET' || (document?(navigated || file!==copy.files[0]):file===copy.files[0])) {
      stop()
      return route.abort().catch(()=>{})
    }
    if (document) navigated=true
    await route.fulfill({status:200,contentType:file.type,body:Buffer.from(file.data,'base64'),
      headers:{'x-content-type-options':'nosniff','cache-control':'no-store'}}).catch(stop)
  })
  return ()=>checkSite(navigated && !blocked)
}
