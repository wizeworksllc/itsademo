import { createServer } from 'node:http'
import { randomBytes,timingSafeEqual } from 'node:crypto'
import { fork } from 'node:child_process'
import { once } from 'node:events'
import { mkdir,mkdtemp,writeFile,readFile,rm } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadScenario } from '../src/scenario.js'
import { queue,fixtureRevision,requireThat,blockSize,cloudStartLimit,storageLimit,sha } from './jobs.mjs'
import { sendVideo } from './video.mjs'
import { sharing } from './sharing.mjs'
import { accounts } from './auth.mjs'
import { providers } from './mail.mjs'
import { workspaces } from './workspaces.mjs'
import { databaseConfig,migrate,pool } from './database.mjs'
import { devices } from './devices.mjs'
import { recordingOptions } from './custom.mjs'
import { assemblyService } from './assembly-service.mjs'
import { mediaStore } from './media.mjs'
import { recordingStorage } from './recording-storage.mjs'
import { brandService } from './brands.mjs'
import { prepare } from '../web/local-takes.mjs'
import { renderImage,recordImage } from './docker-render.mjs'
import { eligible,verifyCopy } from './site-copy.mjs'
import { sitePolicies,livePolicy,jobPolicy,microsoftPolicy,projectPolicies } from './live-sites.mjs'
import { controlRelay } from './control-relay.mjs'
import { connectionHints } from './connection-hints.mjs'
import { cacheConfig,openCache } from './session-cache.mjs'
import { recordingSlots,recordingPool } from './recording-supervisor.mjs'
import { notices } from './notices.mjs'
import { catalog } from './catalog.mjs'
import { browserUploads } from './browser-upload.mjs'
import { manageMcp,workspaceMcp } from './workspace-mcp.mjs'
import { cleanGrants,forgetAssistants,OAUTH_SCOPES } from './oauth.mjs'
import { browserDevices,browserPulse,cliBrowsers } from './browser-devices.mjs'
import { previews,previewPath,previewLink,sendPreview } from './previews.mjs'
import { storeProofs } from './store-proofs.mjs'

const local=fileURLToPath(new URL('./.local/',import.meta.url))
// OAuth routes for MCP clients. The consent page's own routes stay same-origin.
const wellKnown=/^\/\.well-known\/oauth-(?:protected-resource(?:\/mcp)?|authorization-server(?:\/api\/auth)?)$/
const assistantPath=/^\/(?:mcp(?:\/videos\/[^/]+)?)?$/
const authorizePath='/api/auth/oauth2/authorize'
const openOAuth=new Set([authorizePath,'/api/auth/oauth2/token','/api/auth/oauth2/register','/api/auth/oauth2/revoke'])
const assets=new Map([
  ['/recorder-status.mjs','recorder-status.mjs'],
  ['/workspace/tools','desk.html'],['/desk-tools.mjs','desk-tools.mjs'],['/desk-tools.css','desk-tools.css'],
  ['/workspace','desk.html'],...['desk.css','desk.mjs','desk-devices.mjs','desk-setup.mjs','desk-handoff.mjs','desk-screen.mjs','desk-website.mjs','desk-review.mjs','desk-oauth.mjs','scenario-videos.mjs','scenario-videos.css','review-markers.mjs','scenario-editor.mjs','editor-browser.mjs','tab-authoring.mjs','desk-ui.mjs'].map(file=>['/'+file,file]),
  ['/watch','watch.html'],['/watch.mjs','watch.mjs'],
  ['/watch-access.mjs','watch-access.mjs'],
  ['/site-connections','../web/public/site-connections.html'],
  ['/recording-storage','../web/public/recording-storage.html'],
  ['/connections.mjs','connections.mjs'],
  ['/storage-panel.mjs','storage-panel.mjs'],
  ['/private-channel.mjs','private-channel.mjs'],['/private-panel.mjs','private-panel.mjs'],
  ['/','index.html'],['/app.mjs','app.mjs'],['/access.mjs','access.mjs'],['/style.css','style.css'],
  ['/logo.png','../images/logo-full.png'],['/favicon.png','../images/favicon-128.png'],
  ['/record.mjs','workspace-media.mjs'],['/workspace-cuts.mjs','workspace-cuts.mjs'],
  ['/mark.png','../images/logo-mark.png'],
  ...['base.css','ui.mjs','site-connections.css','site-connections.mjs','forma.html','frame-1.png','frame-6.png','frame-11.png','showcase.mp4',
    'assembly.mjs','mix-plan.mjs','captions.mjs','caption-plan.mjs','cut-plan.mjs','annotation-plan.mjs',
    'camera-plan.mjs','mixer.mjs','annotations.mjs','camera.mjs','evidence.mjs','masks.mjs','mask-plan.mjs','brand-kit.mjs',
    'title-card.mjs','join-preview.mjs','sequence.mjs','feedback.mjs','replacement.mjs','replacement-timing.mjs',
    'cut-preview.mjs','follow-edits.mjs','saved-cuts.mjs','cut-playback.mjs','chapter-reuse.mjs','chapter-selection.mjs',
    'model.mjs','download.mjs','brands.mjs','brands.css',
    'masks.css','assembly.css','saved-cuts.css','replacement.css','sequence.css',
    'mixer.css','annotations.css','camera.css','captions.css'].map(name=>['/'+name,'../web/public/'+name])
])
for (const name of ['inter-400','inter-500','inter-700','montserrat-700','montserrat-800']) {
  const [family,weight]=name.split('-')
  assets.set('/'+name+'.woff2','../node_modules/@fontsource/'+family+'/files/'+family+'-latin-'+weight+'-normal.woff2')
}
const types={html:'text/html; charset=utf-8',mjs:'text/javascript',css:'text/css',png:'image/png',woff2:'font/woff2',mp4:'video/mp4'}
const token=()=>randomBytes(32).toString('hex')

async function read(req,binary,bodyLimit=4096,binaryLimit=blockSize) {
  const limit=binary?binaryLimit:bodyLimit
  requireThat(req.headers['content-type']===(binary?'application/octet-stream':'application/json'),415)
  const chunks=[]
  let length=0
  for await (const chunk of req) {
    length+=chunk.length
    requireThat(length<=limit,413)
    chunks.push(chunk)
  }
  const bytes=Buffer.concat(chunks)
  if (!binary) {
    const data=JSON.parse(bytes)
    requireThat(data && typeof data==='object' && !Array.isArray(data))
    return data
  }
  return bytes
}

// Short-lived production verification uses a random worker key. Only its
// fingerprint, workspace UUID and absolute expiry go into the deployment.
export function recordingTrial(value,now=Date.now()) {
  if (value===undefined) return
  const match=typeof value==='string' && /^([a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}):(\d{13}):([a-f0-9]{64})$/.exec(value)
  if (!match || Number(match[2])>now+3600000) throw Error('Invalid recording trial. Use a workspace and a deadline within one hour.')
  return {workspace:match[1],expires:Number(match[2]),fingerprint:match[3]}
}

// Hosted settings come from serve.mjs. Keep loopback defaults for the preview.
export async function start({port=4175,host='127.0.0.1',publicOrigin,mcpOrigin,internalHost,clientIpHeader,folder=local,workers=true,renderWorkers=workers?2:0,renderToken,
  dockerRender=false,dockerRecord=false,recordWorkers=1,runnerToken,runnerTrial,site,liveSites,publicSites=false,liveMicrosoft=false,
  projectResources=false,authOptions,storage={},database,sessionCache,launchRecorder,cloudStarts,mediaBytes,storeProofs:proofFiles}={}) {
  const proofs=storeProofs(proofFiles)
  const trial=recordingTrial(runnerTrial)
  const external=runnerToken!==undefined || !!trial
  const fingerprint=trial?.fingerprint ?? (typeof runnerToken==='string'?sha(runnerToken):null)
  const trialActive=()=>!trial || Date.now()<trial.expires
  if (external) {
    if (trial && runnerToken!==undefined) throw Error('Choose a recording trial or a full pool.')
    if ((!trial && (typeof runnerToken!=='string' || !/^[a-f0-9]{64}$/.test(runnerToken))) ||
        (typeof renderToken==='string' && fingerprint===sha(renderToken)))
      throw Error('Use a separate 32-byte hex recording credential.')
    if (workers || dockerRecord || site || liveSites || !publicSites || !projectResources)
      throw Error('External recording requires public sites and project connections without local workers or site overrides.')
  }
  const slots=recordingSlots(dockerRecord,recordWorkers)
  cloudStartLimit(cloudStarts)
  storageLimit(mediaBytes)
  if (projectResources && !publicSites) throw Error('Project connections require public live recording.')
  if (renderToken!==undefined && !/^[a-f0-9]{64}$/.test(renderToken)) throw Error('Expected a 32-byte hex render credential.')
  if (renderToken && dockerRender) throw Error('For an external renderer, select Docker on the worker itself.')
  const image=dockerRender?await renderImage():undefined
  const recorder=dockerRecord?await recordImage():undefined
  if (site && (!recorder || !workers || !/^[a-f0-9-]{36}$/.test(site.workspace)))
    throw Error('An approved site copy requires a workspace and Docker recording.')
  const snapshot=site?verifyCopy(site.copy):null
  const policies=sitePolicies(liveSites)
  if (!external && (publicSites || policies.length) && (!recorder || !workers)) throw Error('Live sites require Docker recording.')
  await mkdir(folder,{recursive:true})
  const media=await mediaStore(folder,storage)
  if (!database) throw Error('A PostgreSQL database is required.')
  const db=pool(database)
  const links=devices(db)
  const jobs=queue(db,Date.now,media,cloudStarts,mediaBytes)
  const browserUpload=browserUploads(db,jobs,media)
  const pictures=previews(db,jobs)
  const files=recordingStorage(db,jobs)
  let cache,controls,hints,shares
  // A scale-to-zero pool has no idle browser heartbeat. Accept new work
  // only while its scheduler has recently asked for demand.
  const pollWindow=90000
  let lastPoll=0
  async function scalerActive() {
    if (!external) return false
    if (Date.now()-lastPoll<pollWindow) return true
    if (!cache) return false
    // Cache keys are HMACs scoped to this pool. A cache outage should
    // disable new starts without preventing review of existing videos.
    return await cache.run(client=>client.get(cache.name('scaler',fingerprint))).catch(()=>null)==='1'
  }
  const brands=brandService(db,media)
  const assembly=assemblyService(db,jobs,brands,media)
  const renderers=new Map(),renderChildren=new Set()
  let closing=false
  function renderer(id,key) {
    const worker={id,target:'managed',render:true,previewPool:true}
    renderers.set(key,worker)
    if (renderToken) return
    const env=Object.fromEntries(Object.entries(process.env).filter(([name])=>
      /^(PATH|SYSTEMROOT|WINDIR|TEMP|TMP|HOME|USERPROFILE|ITSADEMO_FFMPEG|ITSADEMO_FFPROBE)$/i.test(name)))
    const child=fork(new URL('./render-worker.mjs',import.meta.url),[],{env,windowsHide:true,execArgv:[]})
    renderChildren.add(child)
    child.once('exit',()=>{
      renderers.delete(key)
      renderChildren.delete(child)
      if (!closing) setTimeout(()=>{if (!closing) renderer(id,token())},1000).unref()
    })
    child.send({origin,token:key,image})
  }
  let supervisor
  async function interrupt(agent,claim) {
    const stopped=await jobs.interrupt(agent,claim)
    if (!stopped) return
    await Promise.all([hints.drop(stopped.id),stopped.interactive && controls.drop(stopped.id)])
  }
  let origin,identity,library,mcp,cleanupTimer,cleaning,noticeTimer,noticing
  async function validate(revision,workspace) {
    const temp=await mkdtemp(join(folder,'validate-'))
    try {
      const script=join(temp,'demo.json')
      const {brand,...project}=revision.draft
      if (brand) {
        const kit=await brands.get(workspace,brand.id)
        const {files}=prepare({format:'itsademo.project.v2',project,brand:kit},'start')
        await mkdir(join(temp,'brand-'+brand.id))
        for (const [name,bytes] of files) await writeFile(join(temp,name),bytes)
        requireThat(await readFile(script,'utf8')===revision.script,422)
      } else await writeFile(script,revision.script)
      await loadScenario(script)
    } finally {await rm(temp,{recursive:true,force:true})}
  }
  const server=createServer(async(req,res)=>{
    const path=req.url
    function reply(data,status=200,type='application/json') {
      res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',
        'Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'self'; media-src 'self' blob:; frame-ancestors 'none'; object-src 'none'; base-uri 'none'"+
          (path==='/workspace'||path==='/workspace/tools'?"; img-src 'self' data: blob:":'')+
          (path==='/forma.html'?"; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'":'')})
      res.end(Buffer.isBuffer(data)?data:JSON.stringify(data))
    }
    try {
      if (req.method==='GET' && path==='/healthz') {
        res.writeHead(library?204:503,{'Cache-Control':'no-store'})
        return res.end()
      }
      // In-cluster workers reach the API by its Service name. That host only serves worker routes.
      const internal=!!internalHost && req.headers.host===internalHost
      // Assistants have their own host in production. It serves the MCP endpoint and
      // its metadata, never Studio, and Studio then has no MCP endpoint.
      const assistant=!!mcpOrigin && req.headers.host===new URL(mcpOrigin).host
      requireThat(origin && library && (internal?/^\/v1\/(render|runner)\//.test(path):assistant || req.headers.host===new URL(origin).host),403)
      const pathname=path.split('?')[0]
      if (assistant && proofs(req,res)) return
      if (assistant) requireThat(assistantPath.test(path) || wellKnown.test(pathname),404)
      else if (mcpOrigin) requireThat(!/^\/(mcp|\.well-known\/oauth-protected-resource)(\/|$)/.test(pathname),404)
      if (wellKnown.test(pathname) || openOAuth.has(pathname)) {
        // MCP clients call these from servers or other origins, never with our cookies.
        const authorize=pathname===authorizePath
        if (!authorize) res.setHeader('Access-Control-Allow-Origin','*')
        if (!authorize && req.method==='OPTIONS') {
          res.writeHead(204,{'Access-Control-Allow-Methods':'GET, POST','Access-Control-Max-Age':'600',
            'Access-Control-Allow-Headers':'Authorization, Content-Type, MCP-Protocol-Version'})
          return res.end()
        }
        requireThat(req.method===(authorize || wellKnown.test(pathname)?'GET':'POST'),405)
        if (wellKnown.test(pathname)) {
          const data=await identity.metadata(pathname)
          res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'public, max-age=300','X-Content-Type-Options':'nosniff'})
          return res.end(JSON.stringify(data))
        }
        if (!authorize) {
          delete req.headers.cookie
          // Better Auth takes a body that was already read. Some clients send no length.
          const chunks=[]
          let size=0
          for await (const chunk of req) {
            size+=chunk.length
            requireThat(size<=65536,413)
            chunks.push(chunk)
          }
          req.body=Buffer.concat(chunks).toString('utf8')
        }
        req.headers['x-itsademo-peer']=(clientIpHeader && req.headers[clientIpHeader]) || req.socket.remoteAddress
        res.setHeader('Cache-Control','no-store')
        res.setHeader('Referrer-Policy','no-referrer')
        return await identity.handle(req,res)
      }
      if (assistant || path==='/mcp' || path.startsWith('/mcp/videos/')) return await mcp(req,res)
      if(req.method==='GET'&&path==='/recorder-version.json'){
        const {version}=JSON.parse(await readFile(new URL('../extension/manifest.json',import.meta.url),'utf8'))
        // The downloadable recorder ships independently of store review.
        return reply({version,storeVersion:'0.7.1'})
      }
      if(req.method==='GET'&&path==='/recorder.zip'){
        const zip=await readFile(join(local,'recorder.zip')).catch(()=>null)
        requireThat(zip,404,'For a local checkout, load the extension folder directly.')
        res.setHeader('Content-Disposition','attachment; filename="ItsaDemo-Scenario-Recorder.zip"')
        return reply(zip,200,'application/zip')
      }
      if (path==='/watch' || path.startsWith('/v1/watch')) res.setHeader('X-Robots-Tag','noindex, nofollow')
      if (path==='/v1/watch' && req.method==='POST') {
        requireThat(req.headers.origin===origin,403)
        const {path:video,cookie}=await shares.open((await read(req,false)).token)
        res.setHeader('Set-Cookie',cookie)
        return reply({video})
      }
      const watch=/^\/v1\/watch\/([0-9a-f-]{36})$/.exec(path)
      if (watch && ['GET','HEAD'].includes(req.method)) {
        const job=await shares.resolve(watch[1],req.headers.cookie)
        return await sendVideo(req,res,await jobs.movie(job.workspace,job.id))
      }
      const preview=['GET','HEAD'].includes(req.method) && previewPath.exec(path)
      if (preview) return sendPreview(req,res,await pictures.image(preview[1]))
      if (req.method==='GET' && (path.split('?')[0]==='/studio'||path==='/workspace/')) {
        // Browsers carry the original fragment through both this and the login redirect.
        res.writeHead(302,{Location:'/workspace','Cache-Control':'no-store'})
        return res.end()
      }
      if (req.method==='GET' && path==='/auth-session') return reply({signedIn:!!await identity.user(req)})
      if (req.method==='GET' && path==='/?workspace')
        return reply(await readFile(new URL('index.html',import.meta.url)),200,types.html)
      if (req.method==='GET' && assets.has(path)) {
        if ((path==='/workspace' || path==='/workspace/tools') && !await identity.user(req)) {
          res.writeHead(303,{Location:'/?workspace','Cache-Control':'no-store'})
          return res.end()
        }
        const file=assets.get(path)
        if(path==='/workspace/tools'){
          res.writeHead(302,{Location:'/workspace','Cache-Control':'no-store'})
          return res.end()
        }
        if(path==='/workspace'){
          // Reuse just the editing dialogs shared with standalone projects.
          const dialogs=await readFile(new URL('../web/public/production-dialogs.html',import.meta.url),'utf8')
          const shell=await readFile(new URL(file,import.meta.url),'utf8')
          return reply(Buffer.from(shell.replace('<!-- dialogs -->',()=>dialogs)),200,types.html)
        }
        return reply(await readFile(new URL(file,import.meta.url)),200,types[file.split('.').at(-1)])
      }
      if (req.method==='GET' && path==='/auth-settings') return reply(identity.settings)
      if (req.method==='GET' && path.split('?')[0]==='/auth-error') {
        res.writeHead(303,{Location:'/#google-error','Cache-Control':'no-store','Referrer-Policy':'no-referrer'})
        return res.end()
      }
      if (['GET','HEAD'].includes(req.method) && path.startsWith('/v1/media/')) {
        const route=/^\/v1\/media\/([a-f0-9-]{36})\/([a-f0-9-]{36})\/([a-f0-9-]{36})\/(movie|download)$/.exec(path)
        requireThat(route,404)
        requireThat([undefined,'none','same-origin'].includes(req.headers['sec-fetch-site']) &&
          (!req.headers.origin || req.headers.origin===origin),403)
        const [,workspace,project,id,action]=route
        const account=await identity.user(req)
        requireThat(account,401,'Sign in to continue.')
        await library.resolve(account,workspace,project)
        requireThat(await jobs.inProject(workspace,project,id),404)
        return await sendVideo(req,res,await jobs.movie(workspace,id),
          action==='download'?'recording-'+id.slice(0,8)+'.mp4':null)
      }
      const auth=req.headers.authorization?.match(/^Bearer ([0-9a-f]{64})$/)?.[1]
      if(path==='/v1/browser-pulse'){
        // Unpacked extension IDs vary. Only the presence endpoint accepts
        // cross-origin requests, without cookies, and returns a single flag.
        const sender=req.headers.origin
        requireThat(/^chrome-extension:\/\/[a-p]{32}$/.test(sender)&&!req.headers.cookie,403)
        res.setHeader('Access-Control-Allow-Origin',sender)
        if(req.method==='OPTIONS'){
          res.setHeader('Access-Control-Allow-Headers','Authorization')
          res.setHeader('Access-Control-Allow-Methods','POST')
          res.setHeader('Access-Control-Max-Age','600')
          res.writeHead(204);return res.end()
        }
        requireThat(req.method==='POST',405)
        return reply(await browserPulse(db,auth))
      }
      const remote=external && trialActive() && !!auth && timingSafeEqual(Buffer.from(sha(auth)),Buffer.from(fingerprint))
      // A trial orchestrator must fail closed against a full pool, the wrong
      // workspace, or an older API that does not understand these routes.
      const scoped=path==='/v1/runner/trial/backlog' || path==='/v1/runner/trial/claim'
      if (scoped) requireThat(remote && trial && trial.workspace===req.headers['x-recording-workspace'],403)
      if (req.method==='GET' && (path==='/v1/runner/backlog' || path==='/v1/runner/trial/backlog')) {
        requireThat(remote && !req.headers.origin && !req.headers.cookie,403)
        const demand=await jobs.backlog(trial?.workspace)
        if (cache) await cache.run(client=>client.set(cache.name('scaler',fingerprint),'1',
          {expiration:{type:'PX',value:pollWindow}}))
        lastPoll=Date.now()
        return reply(demand)
      }
      const callback=req.method==='GET' && identity.settings.google && path.split('?')[0]==='/api/auth/callback/google'
      requireThat(callback || req.method==='POST',405)
      if (path.startsWith('/api/auth/')) {
        if (!callback) {
          requireThat(req.headers.origin===origin && req.headers['content-type']==='application/json',403)
          requireThat(identity.paths.has(path.slice('/api/auth/'.length)),404)
          requireThat(Number(req.headers['content-length'])<=16384,413)
        }
        // Behind the ingress the socket peer is the proxy, so rate limits use its client IP header.
        req.headers['x-itsademo-peer']=(clientIpHeader && req.headers[clientIpHeader]) || req.socket.remoteAddress
        res.setHeader('Cache-Control','no-store')
        res.setHeader('Referrer-Policy','no-referrer')
        return await identity.handle(req,res)
      }
      async function upload(agent,id,lease,action) {
        const body=await read(req,action==='part',256*1024+1024)
        if (action==='begin') return jobs.begin(agent,id,lease,body.report)
        if (action==='part') {
          const index=req.headers['x-block-index']
          requireThat(/^\d{1,3}$/.test(index))
          return jobs.part(agent,id,lease,req.headers['x-upload-id'],Number(index),req.headers['x-block-sha256'],body)
        }
        requireThat(action==='finish')
        return jobs.finish(agent,id,lease,body.id,body.report)
      }
      if (path.startsWith('/v1/render/')) {
        const worker=renderers.get(auth)
        requireThat(worker && !req.headers.origin && !req.headers.cookie,403)
        return await assembly.worker(worker,path,req,res,read,reply,upload)
      }
      if (path.startsWith('/v1/pair/')) {
        requireThat(!req.headers.origin && !req.headers.cookie,403)
        const body=await read(req,false)
        if (path==='/v1/pair/start') return reply(await links.start(body.name,
          (clientIpHeader && req.headers[clientIpHeader]) || req.socket.remoteAddress))
        if (path==='/v1/pair/poll') return reply(await links.poll(auth))
        if (path==='/v1/pair/activate') return reply(await links.activate(auth,body.workspace,body.hash))
        if (path==='/v1/pair/browsers' || path==='/v1/pair/request')
          return reply(await cliBrowsers(db,auth,path.slice('/v1/pair/'.length),body))
        if (path==='/v1/pair/status' || path==='/v1/pair/unpair') {
          const link=await links.authenticate(auth)
          return reply(path.endsWith('/unpair')?await links.revoke(link.workspace,link.id):link)
        }
        requireThat(false,404)
      }
      if (path.startsWith('/v1/runner/')) {
        requireThat(!req.headers.origin && !req.headers.cookie,403)
        let agent
        if (!remote) {
          agent=supervisor?.authenticate(auth)??await links.authenticate(auth,path==='/v1/runner/claim' || path.endsWith('/progress'))
          agent.lastSeen=Date.now()
        }
        if (path==='/v1/runner/claim' || path==='/v1/runner/trial/claim') {
          await read(req,false)
          let claimed
          if (remote) {
            // Each slot is exclusive across API replicas through the database claim lock.
            for (const id of scoped?['managed-external-1']:['managed-external-1','managed-external-2']) {
              agent={id,target:'managed',previewPool:true,external:true,scope:trial?.workspace}
              claimed=await jobs.claim(agent)
              if (claimed) break
            }
          } else claimed=await jobs.claim(agent)
          if (claimed && agent.previewPool && !remote) {
            const {id,workspace,lease}=claimed
            agent.claim={id,workspace,lease}
            // The child can exit while PostgreSQL is committing its claim.
            if (agent.retired) {
              await interrupt(agent,agent.claim)
              return reply(null)
            }
          }
          if (claimed) agent.workspace=claimed.workspace
          if (claimed?.draft.brand) {
            try {claimed.kit=await brands.get(claimed.workspace,claimed.draft.brand.id)}
            catch {
              await jobs.progress({...agent,workspace:claimed.workspace},claimed.id,claimed.lease,{state:'failed'})
              return reply(null)
            }
          }
          return reply(claimed)
        }
        const route=/^\/v1\/runner\/([a-f0-9-]{36})\/(progress|begin|part|finish|control|resources|suggestions)$/.exec(path)
        requireThat(route,404)
        const [,id,action]=route,lease=req.headers['x-job-lease']
        if (remote) agent=await jobs.externalAgent(id,lease,trial?.workspace)
        requireThat(agent.workspace,409)
        if (action==='suggestions') {
          requireThat(projectResources,403)
          const {sites}=await read(req,false,16384)
          const source=await jobs.suggestionSource(agent,id,lease)
          requireThat(!policies.some(p=>p.origins[0]===source.site),403)
          await hints.save(id,source,sites)
          return reply({})
        }
        if (action==='resources') {
          requireThat(projectResources,403)
          await read(req,false)
          return reply(await jobs.resources(agent,id,lease))
        }
        if (action==='control') return reply(await controls.publish(agent,id,lease,await read(req,false,1024**2)))
        if (action==='progress') {
          const result=await jobs.progress(agent,id,lease,await read(req,false))
          if (result.interactive && ['failed','cancelled','cancelling'].includes(result.state))
            await Promise.resolve(controls.drop(id)).catch(()=>{})
          return reply(result)
        }
        return reply(await upload(agent,id,lease,action))
      }
      requireThat(req.headers.origin===origin && req.headers['x-itsademo']==='preview' &&
        (!req.headers['sec-fetch-site'] || req.headers['sec-fetch-site']==='same-origin'),403)
      const account=await identity.user(req)
      requireThat(account,401,'Sign in to continue.')
      const writing=path==='/v1/projects/create' || path==='/v1/projects/update'
      const limit=path==='/v1/projects/create'?11_010_000:path==='/v1/brands/save'?9_010_000:
        writing || path.startsWith('/v1/assembly/')?2_010_000:path.endsWith('/control') || path==='/v1/projects/resources'?16384:4096
      const tabUpload=/^\/v1\/tab-video\/(begin|part|finish|cancel)$/.exec(path)
      const assetUpload=/^\/v1\/assembly\/import-(audio|image)$/.exec(path)
      const body=assetUpload?{}:await read(req,tabUpload?.[1]==='part',tabUpload?256*1024:limit)
      const workspace=req.headers['x-workspace'],project=req.headers['x-project']
      if (path!=='/v1/workspace') requireThat(workspace && project,400,'Choose a workspace and project.')
      const scope=await library.resolve(account,workspace,project)
      const {spaces,projects,active,selected,revision}=scope
      const user={id:account.id,workspace:active.id,project:selected.id,version:selected.version}
      if(path.startsWith('/v1/mcp/')){
        requireThat(active.role==='owner',403)
        return reply(await manageMcp(db,user,path.slice('/v1/mcp/'.length),body))
      }
      if(path.startsWith('/v1/browsers/')){
        requireThat(active.role==='owner',403)
        return reply(await browserDevices(db,user,path.slice('/v1/browsers/'.length),body))
      }
      if(tabUpload){
        requireThat(active.role==='owner',403)
        return reply(await browserUpload(user,scope.draft,tabUpload[1],body,req.headers))
      }
      if (path.startsWith('/v1/catalog/')) return reply(await catalog(db,scope,path.slice('/v1/catalog/'.length),body))
      if (path.startsWith('/v1/storage/')) {
        requireThat(active.role==='owner',403)
        const action=path.slice('/v1/storage/'.length)
        return reply(action==='list'?await files.list(user,body):await files.change(user,action,body))
      }
      if (path.startsWith('/v1/brands/')) {
        requireThat(active.role==='owner',403)
        if (path==='/v1/brands/library') return reply(await brands.library(user.workspace))
        if (path==='/v1/brands/open') return reply(await brands.get(user.workspace,body.id))
        if (path==='/v1/brands/save' || path==='/v1/brands/remove')
          return reply(await brands.change(user.workspace,body,path.endsWith('/remove')))
        requireThat(false,404)
      }
      if (path.startsWith('/v1/assembly/')) {
        requireThat(active.role==='owner',403)
        if(assetUpload)return reply(await assembly.assets.put(user,assetUpload[1],
          await read(req,true,0,(assetUpload[1]==='audio'?32:4)*1024**2)))
        if(path==='/v1/assembly/image')return reply(await assembly.assets.get(user,'image',body.digest),200,'image/png')
        const controller=new AbortController()
        res.once('close',()=>{if (!res.writableFinished) controller.abort()})
        if (path==='/v1/assembly/library') return reply(await assembly.library(user,body))
        if (path==='/v1/assembly/info') return reply(await assembly.info(user,body,controller.signal))
        if (path==='/v1/assembly/save') return reply(await assembly.save(user,body))
        if (path==='/v1/assembly/create') return reply(await assembly.create(user,body),202)
        if (path==='/v1/assembly/preview') return await assembly.preview(user,body,res,controller.signal)
        if (path==='/v1/assembly/mask-info') return reply(await assembly.maskInfo(user,body,controller.signal))
        if (path==='/v1/assembly/mask') return await assembly.mask(user,body,res,controller.signal)
        requireThat(false,404)
      }
      if (path.startsWith('/v1/devices/')) {
        requireThat(active.role==='owner',403)
        if (path==='/v1/devices/review') return reply(await links.review(user,body.code))
        if (path==='/v1/devices/decide') return reply(await links.decide(user,body.id,body.approve,body.dispatch))
        if (path==='/v1/devices/revoke') return reply(await links.revoke(user.workspace,body.id))
        requireThat(false,404)
      }
      if (path==='/v1/workspaces/create') return reply(await library.create(user.id,body.name),201)
      if (writing) {
        const edit=path.endsWith('/update')
        const result=await library.write(scope,body,edit)
        if (edit) hints.changed(user.workspace,user.project)
        return reply(result)
      }
      if (path==='/v1/projects/open') return reply({workspace:active.name,version:selected.version,
        recordable:!!revision,custom:selected.custom,draft:scope.draft})
      if (path==='/v1/projects/version') return reply({version:selected.version})
      const copy=site?.workspace===user.workspace && eligible(site.copy,revision)?snapshot:null
      const originSite=revision?.plan?.site
      const enabled=!trial || (trialActive() && trial.workspace===user.workspace)
      const editable=enabled && projectResources && originSite && !policies.some(p=>p.origins[0]===originSite)
      const approvedSites=editable?projectPolicies(policies,originSite,scope.resources):policies
      const live=copy || !enabled?null:livePolicy(approvedSites,revision,publicSites)
      const manageResources=!!(live && editable && active.role==='owner')
      const microsoft=liveMicrosoft?microsoftPolicy(live):null
      const suggestions=items=>manageResources?hints.lookup(items,user,revision.id,live,microsoft):new Map()
      if (path==='/v1/projects/resources') {
        requireThat(manageResources,403,'Connections are managed by the runner for this site.')
        const result=await library.saveResources(scope,body)
        hints.changed(user.workspace,user.project)
        return reply(result)
      }
      if (path==='/v1/workspace') {
        const runners=[supervisor?.status()??{id:'managed-1',target:'managed',online:!!live && await scalerActive(),onDemand:external && enabled}]
        runners.push(...await links.list(user.workspace))
        const recent=await jobs.list(user.workspace,user.project)
        const lists=await suggestions(recent)
        for (const job of recent) {
          const count=lists.get(job.id)?.length
          if (count) job.blockedSites=count
        }
        return reply({account,spaces,projects,active,selected,revision:revision?.id??null,
          requiresTab:scope.draft.scenes.some(s=>s.steps.some(step=>step.action==='signIn'))||undefined,
          siteCopy:copy?{sha256:copy,captured:site.copy.captured}:null,live,manageResources,
          microsoft,
          brand:scope.draft.brand?.name,plan:revision?.plan,issue:scope.issue,scenes:scope.draft.scenes.map(s=>s.name),
          runners,jobs:recent,recordingQueue:await jobs.recordingQueue(user.workspace),
          cloudUsage:await jobs.cloudUsage(user.id),storageFull:await jobs.storageFull(user.workspace)})
      }
      if (path==='/v1/jobs') {
        if (body.target==='managed' && (external || (publicOrigin && !workers)))
          requireThat(external && live,409,'Cloud recording is unavailable for this project.')
        const approved={snapshot:copy,live:jobPolicy(live,liveMicrosoft,body)?.id}
        if (external && body.target==='managed') approved.available=await scalerActive()
        requireThat(revision,409,scope.issue??'Finish the draft in Workspace first.')
        requireThat(Object.keys(body).every(k=>['target','device','revision','request','profile','storage','snapshot','live','controller','visibility'].includes(k)))
        requireThat(recordingOptions(revision.plan,body,approved),400,
          'Review the available runners and recording settings for this project.')
        requireThat(body.revision===revision.id,409,'This project changed. Review the new version first.')
        try {await validate(revision,user.workspace)} catch {requireThat(false,422,'The CLI could not validate this draft. Check the steps and brand in Workspace.')}
        await jobs.publish(user.workspace,revision)
        return reply(await jobs.submit(user,body,revision.plan,approved),202)
      }
      const route=/^\/v1\/jobs\/([a-f0-9-]{36})\/(status|cancel|movie|report|control|suggestions|visibility)$/.exec(path)
      requireThat(route,404)
      const [,id,action]=route
      requireThat(await jobs.inProject(user.workspace,user.project,id),404,'Recording unavailable.')
      if (action==='visibility') return reply(await shares.settings(user,id,body.visibility))
      if (action==='suggestions') {
        const sites=(await suggestions([await jobs.get(user.workspace,id)])).get(id)
        requireThat(sites?.length,404,'This list is no longer available. Choose Manage site connections, then Check site.')
        return reply({sites})
      }
      if (action==='control') return reply(await controls.poll(user,id,body))
      if (action==='cancel') {
        const cancelled=await jobs.cancel(user,id)
        if (['cancelled','cancelling'].includes(cancelled.state) && cancelled.live)
          await Promise.allSettled([hints.drop(id),cancelled.interactive && controls.drop(id)])
        return reply(cancelled)
      }
      if (action==='status') return reply(await jobs.get(user.workspace,id))
      if (action==='movie') return await sendVideo(req,res,await jobs.movie(user.workspace,id))
      return reply(await jobs.report(user.workspace,id))
    } catch (error) {
      const status=error.status || (error instanceof SyntaxError?400:500)
      if (!res.destroyed && !res.headersSent) reply({error:error.status?error.message:'Unable to process this request.'},status)
    }
  })
  async function close() {
    closing=true
    controls?.close()
    hints?.close()
    clearInterval(cleanupTimer)
    clearInterval(noticeTimer)
    await assembly.close()
    const stopping=Array.from(renderChildren,child=>{
      const ended=once(child,'exit')
      if (child.connected) child.disconnect()
      return ended
    })
    if (supervisor) stopping.push(supervisor.close())
    await new Promise(resolve=>server.close(resolve))
    await Promise.allSettled(stopping)
    await cleaning
    await noticing
    cache?.close()
    await db.end()
  }
  try {
    if (sessionCache) cache=await openCache(sessionCache)
    controls=controlRelay(jobs,Date.now,cache)
    hints=connectionHints(Date.now,cache)
    await migrate(db)
    const cleanup=()=>Promise.all([jobs.cleanup(),links.clean(),pictures.clean(),cleanGrants(db)])
    await cleanup()
    // A lease held by a previous process may still be valid at startup.
    cleanupTimer=setInterval(()=>{
      if (cleaning) return
      cleaning=cleanup().catch(()=>console.error('Preview cleanup failed. Will retry.'))
        .finally(()=>{cleaning=null})
    },60000)
    cleanupTimer.unref()
    server.listen(port,host)
    await once(server,'listening')
    origin=publicOrigin ?? 'http://127.0.0.1:'+server.address().port
    await validate(fixtureRevision(origin))
    identity=await accounts(db,origin,folder,{...authOptions,mcpOrigin,onPasswordReset:user=>forgetAssistants(db,user.id)})
    shares=sharing(db,identity.watchKey,origin)
    library=workspaces(db,origin,brands)
    mcp=workspaceMcp({db,origin,mcpOrigin,library,jobs,validate,changed:(w,p)=>hints.changed(w,p),oauthGrant:identity.grant,
      oauthScope:OAUTH_SCOPES.join(' ')})
    const notify=notices(db,identity.deliver,origin,{inline:pictures.inline,picture:async(workspace,id)=>{
      const token=await pictures.create(workspace,id)
      return token && previewLink(origin,token)
    }})
    noticeTimer=setInterval(()=>{
      if (noticing) return
      noticing=notify().catch(()=>console.error('Job emails failed. Will retry.')).finally(()=>{noticing=null})
    },15000)
    noticeTimer.unref()
    if (renderToken) renderer('render-external',renderToken)
    else for (let i=0;i<renderWorkers;i++) renderer((image?'render-docker-':'render-')+(i+1),token())
    if (workers) supervisor=recordingPool(slots,{origin,recorder,site,policies,publicSites,
      liveMicrosoft,projectResources},interrupt,launchRecorder)
    return {origin,close}
  } catch (error) {await close();throw error}
}

if (process.argv[1]===fileURLToPath(import.meta.url)) {
  const sitePath=process.env.ITSADEMO_SITE_COPY
  const site=sitePath?JSON.parse(await readFile(sitePath,'utf8')):undefined
  const app=await start({authOptions:providers(process.env),storage:{ITSADEMO_MEDIA_BACKEND:'azurite',...process.env},
    sessionCache:await cacheConfig(process.env,process.argv.includes('--local-cache')),
    database:await databaseConfig(process.env),renderToken:process.env.ITSADEMO_RENDER_TOKEN,
    liveSites:JSON.parse(process.env.ITSADEMO_LIVE_SITES??'{}'),
    recordWorkers:process.env.ITSADEMO_RECORD_WORKERS,
    cloudStarts:process.env.ITSADEMO_CLOUD_STARTS_24H,
    mediaBytes:process.env.ITSADEMO_WORKSPACE_MEDIA_BYTES,
    publicSites:process.argv.includes('--live-public'),
    projectResources:process.argv.includes('--project-resources'),
    liveMicrosoft:process.argv.includes('--live-microsoft'),
    dockerRender:process.argv.includes('--docker-render'),dockerRecord:process.argv.includes('--docker-record'),site})
  console.log('ItsaDemo! runner preview   '+app.origin)
  for (const signal of ['SIGINT','SIGTERM']) process.once(signal,app.close)
}
