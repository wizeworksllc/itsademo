import { once } from 'node:events'
import { mkdir,readFile,writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { createServer } from 'node:http'
import { pipeline } from 'node:stream/promises'
import { chromium } from 'playwright'
import { prepareScript } from '../web/scripted-take.mjs'
import { recordScript } from '../web/record-script.mjs'
import { forma } from './forma.mjs'
import { customRevision } from './custom.mjs'
import { eligible,verifyCopy,checkSite,replaySite } from './site-copy.mjs'
import { result } from './render-io.mjs'
import { sitePolicies,livePolicy,livePage,jobPolicy } from './live-sites.mjs'
import { liveProxy } from './live-proxy.mjs'
import { privateStart } from './private-start.mjs'
import { openTrainingCatalog,storeFixture } from './store-trial.mjs'

// Reconstruct the pinned script, including its original port, entirely on
// container loopback. There is no input for a URL, selector, step or profile.
export function sampleFiles({port,name,example,style,revision,kit}) {
  if (!Number.isInteger(port) || port<1024 || port>65535) throw Error('Invalid sample port.')
  const {id,draft,script}=forma('http://127.0.0.1:'+port,name,example,style)
  checkSite(revision===id)
  return scriptFiles(draft,script,kit)
}

function scriptFiles(draft,script,kit) {
  const {brand,...project}=draft
  checkSite(!!kit===!!brand)
  const input=brand?{format:'itsademo.project.v2',project,brand:kit}:project
  const prepared=prepareScript(input)
  if (prepared.project.brand?.name!==brand?.name || prepared.files.at(-1)[1]!==script)
    throw Error('Sample script changed.')
  return prepared.files
}

export function siteFiles({draft,revision,copy,snapshot,kit}) {
  const plan=customRevision(draft)
  checkSite(verifyCopy(copy)===snapshot && plan.id===revision && eligible(copy,plan))
  return scriptFiles(plan.draft,plan.script,kit)
}

async function sampleServer(port) {
  const files=new Map([['/forma.html',['text/html; charset=utf-8',await readFile(new URL('../web/public/forma.html',import.meta.url))]]])
  for (const weight of [500,700]) {
    const path='../node_modules/@fontsource/inter/files/inter-latin-'+weight+'-normal.woff2'
    files.set('/inter-'+weight+'.woff2',['font/woff2',await readFile(new URL(path,import.meta.url))])
  }
  const server=createServer((request,response)=>{
    const file=request.method==='GET' && files.get(request.url)
    if (!file) return response.writeHead(404).end()
    response.writeHead(200,{'Content-Type':file[0],'X-Content-Type-Options':'nosniff',
      'Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; font-src 'self'"})
    response.end(file[1])
  })
  server.listen(port,'127.0.0.1')
  await once(server,'listening')
  return server
}

function liveFiles(request) {
  const {draft,revision,kit,live}=request
  const plan=customRevision(draft)
  const [origin,...resources]=live.origins
  const base=livePolicy(sitePolicies({[origin]:resources}),plan)
  const policy=jobPolicy(base,true,{live:live.id,controller:request.controller})
  checkSite(policy && policy.id===live.id && revision===plan.id && !request.copy &&
    JSON.stringify(policy.signin)===JSON.stringify(live.signin))
  return scriptFiles(plan.draft,plan.script,kit)
}

export async function recordStream(deadline,stream) {
  const input=stream??process.stdin,output=stream??process.stdout
  const chunks=[]
  let size=0
  for await (const chunk of input.iterator({destroyOnReturn:false})) {
    size+=chunk.length
    if (size>21_000_000) throw Error('Recording request too large.')
    chunks.push(chunk)
    if (chunk.at(-1)===10) break
  }
  const request=JSON.parse(Buffer.concat(chunks).toString('utf8'))
  const {copy,live}=request
  checkSite(!stream || !!live)
  checkSite(!request.controller || live)
  if (request.controller) deadline(300000)
  const files=live?liveFiles(request):copy?siteFiles(request):sampleFiles(request)
  for (const [path,data] of files) {
    await mkdir(dirname(path),{recursive:true})
    await writeFile(path,data,{flag:'wx',mode:0o600})
  }
  const server=copy || live?null:await sampleServer(request.port)
  // Returning from the proxy reader at END must leave the HTTP/2 upload open.
  const proxy=live?await liveProxy(live.origins.concat(live.signin??[]),input.iterator({destroyOnReturn:false}),output):null
  const status=value=>stream?proxy.status(value):process.stderr.write(value===255?'!':String(value))
  const stats={documents:0,apiResponses:0,blockedResources:0}
  let report,verifyStart,recordingGuard,blocked=false
  const stop=()=>{
    blocked=true
    status(255)
  }
  try {
    const timing=await recordScript('start',(_file,manifest)=>{
      const {name,sha256}=manifest.scenario
      report={...manifest,scenario:{name,sha256}}
    },step=>status(step.index),{
      launchBrowser:()=>chromium.launch({headless:true,chromiumSandbox:true,
        ...(proxy?{proxy:{server:proxy.server},args:['--disable-quic']}: {})}),
      restrictPage:live?async(context,page)=>{
        const check=await livePage(context,page,live,stop,stats)
        if (request.controller) {
          const training=stream && process.env.ITSADEMO_PUBLIC_STORE_TRIAL==='1' && storeFixture(request)
          const verify=await privateStart(page,request,proxy.exchange,check,training?openTrainingCatalog:undefined)
          verifyStart=async (page,url)=>{
            await verify(page,url)
            check.beginCapture()
            recordingGuard=check
          }
          check()
          Object.assign(stats,{documents:1,apiResponses:0,blockedResources:0,privateStart:true})
          deadline(120000)
        }
        if (!request.controller) recordingGuard=check
        return check
      }:copy?(context,page)=>replaySite(context,page,copy,stop):undefined,
      preparedStart:request.controller?(page,url)=>verifyStart(page,url):undefined
    })
    report.sceneTiming=timing
    if (copy) report.siteCopy={sha256:request.snapshot,captured:copy.captured}
    if (live) report.live={policy:live.id,...stats}
  } finally {
    server?.close()
    // Only recording-time requests can leave the private preview. This
    // separate message never becomes part of the downloaded report.
    if (request.suggest && recordingGuard) {
      const suggestions=recordingGuard.blocked()
      if (suggestions.length) await proxy.exchange({suggestions})
    }
    await proxy?.close()
  }
  checkSite(!blocked)
  await pipeline(result(report,'.'),output)
}

if (process.argv[2]==='--stdio') {
  // Stdout is reserved for live traffic followed by framed evidence and video.
  console.log=()=>{}
  let timer
  function deadline(ms) {
    clearTimeout(timer)
    timer=setTimeout(()=>process.exit(1),ms).unref()
  }
  deadline(120000)
  try {await recordStream(deadline)} catch {process.exitCode=1}
}
