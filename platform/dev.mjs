import { createServer } from 'node:http'
import { randomBytes } from 'node:crypto'
import { fork } from 'node:child_process'
import { once } from 'node:events'
import { mkdir,mkdtemp,writeFile,readFile,rm } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadScenario } from '../src/scenario.js'
import { queue,fixtureRevision,requireThat,maxMovie } from './jobs.mjs'

const local=fileURLToPath(new URL('./.local/',import.meta.url))
const assets=new Map([
  ['/','index.html'],['/app.mjs','app.mjs'],['/style.css','style.css'],
  ['/logo.png','../images/logo-full.png'],['/favicon.png','../images/favicon-128.png'],
  ...['base.css','ui.mjs','forma.html','frame-1.png'].map(name=>['/'+name,'../web/public/'+name])
])
for (const name of ['inter-400','inter-500','inter-700','montserrat-700','montserrat-800']) {
  const [family,weight]=name.split('-')
  assets.set('/'+name+'.woff2','../node_modules/@fontsource/'+family+'/files/'+family+'-latin-'+weight+'-normal.woff2')
}
const types={html:'text/html; charset=utf-8',mjs:'text/javascript',css:'text/css',png:'image/png',woff2:'font/woff2'}
const devUser={id:'preview-author',workspace:'sandbox',devices:['studio-pc']}
const agents=[
  {id:'managed-1',target:'managed',workspace:'sandbox'},
  {id:'studio-pc',target:'device',workspace:'sandbox'}
]
const token=()=>randomBytes(32).toString('hex')

async function read(req,binary) {
  const limit=binary?maxMovie+256*1024+4:4096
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
  requireThat(bytes.length>4)
  const size=bytes.readUInt32BE(0)
  requireThat(size>0 && size<=256*1024 && size+4<bytes.length)
  return {report:JSON.parse(bytes.subarray(4,4+size)),movie:bytes.subarray(4+size)}
}

export async function start({port=4175,folder=local,workers=true}={}) {
  await mkdir(folder,{recursive:true})
  const jobs=queue(join(folder,'preview.sqlite'))
  const authorToken=token()
  const credentials=new Map(agents.map(agent=>[token(),{...agent,lastSeen:0}]))
  const children=[]
  let origin,revision
  const server=createServer(async(req,res)=>{
    const path=req.url
    function reply(data,status=200,type='application/json') {
      res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',
        'Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'self'; media-src 'self' blob:; frame-ancestors 'none'; object-src 'none'; base-uri 'none'"+
          (path==='/forma.html'?"; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'":'')})
      res.end(Buffer.isBuffer(data)?data:JSON.stringify(data))
    }
    try {
      requireThat(origin && revision && 'http://'+req.headers.host===origin,403)
      if (req.method==='GET' && assets.has(path)) {
        const file=assets.get(path)
        return reply(await readFile(new URL(file,import.meta.url)),200,types[file.split('.').at(-1)])
      }
      requireThat(req.method==='POST',405)
      const auth=req.headers.authorization?.match(/^Bearer ([0-9a-f]{64})$/)?.[1]
      if (path.startsWith('/v1/runner/')) {
        const agent=credentials.get(auth)
        requireThat(agent && !req.headers.origin,403)
        agent.lastSeen=Date.now()
        if (path==='/v1/runner/claim') {
          await read(req,false)
          return reply(jobs.claim(agent))
        }
        const route=/^\/v1\/runner\/([a-f0-9-]{36})\/(progress|finish)$/.exec(path)
        requireThat(route,404)
        const [,id,action]=route,lease=req.headers['x-job-lease']
        const body=await read(req,action==='finish')
        if (action==='finish') return reply(await jobs.finish(agent,id,lease,body.report,body.movie))
        return reply(jobs.progress(agent,id,lease,body))
      }
      // Loopback preview only. Never enable the dev session issuer in a hosted service.
      requireThat(req.headers.origin===origin && req.headers['x-itsademo']==='preview' &&
        (!req.headers['sec-fetch-site'] || req.headers['sec-fetch-site']==='same-origin'),403)
      const body=await read(req,false)
      if (path==='/v1/dev-session') return reply({token:authorToken})
      requireThat(auth===authorToken,401)
      const user=devUser
      if (path==='/v1/workspace') {
        const runners=Array.from(credentials.values(),a=>({id:a.id,target:a.target,online:Date.now()-a.lastSeen<6000}))
        return reply({name:'Preview workspace',project:revision.draft.name,revision:revision.id,
          scenes:revision.draft.scenes.map(s=>s.name),runners,jobs:jobs.list(user.workspace)})
      }
      if (path==='/v1/jobs') {
        requireThat(body.revision===revision.id && Object.keys(body).every(k=>['target','device','revision','request'].includes(k)))
        return reply(jobs.submit(user,body),202)
      }
      const route=/^\/v1\/jobs\/([a-f0-9-]{36})\/(status|cancel|movie|report)$/.exec(path)
      requireThat(route,404)
      const [,id,action]=route
      if (action==='cancel') return reply(jobs.cancel(user,id))
      if (action==='status') return reply(jobs.get(user.workspace,id))
      return reply(jobs.artifact(user.workspace,id,action),200,action==='movie'?'video/mp4':'application/json')
    } catch (error) {
      const status=error.status || (error instanceof SyntaxError?400:500)
      if (!res.destroyed) reply({error:error.status?error.message:'Unable to process this request.'},status)
    }
  })
  async function close() {
    for (const child of children) if (child.connected) child.disconnect()
    await new Promise(resolve=>server.close(resolve))
    jobs.close()
  }
  try {
    server.listen(port,'127.0.0.1')
    await once(server,'listening')
    origin='http://127.0.0.1:'+server.address().port
    const candidate=fixtureRevision(origin)
    const temp=await mkdtemp(join(folder,'validate-'))
    try {
      const script=join(temp,'demo.json')
      await writeFile(script,candidate.script)
      await loadScenario(script)
    } finally {await rm(temp,{recursive:true,force:true})}
    jobs.publish(devUser.workspace,candidate)
    revision=candidate
    if (workers) for (const [key,agent] of credentials) {
      const child=fork(new URL('./runner.mjs',import.meta.url),[],{windowsHide:true,execArgv:[]})
      children.push(child)
      child.send({origin,token:key,agent})
    }
    return {origin,close}
  } catch (error) {await close();throw error}
}

if (process.argv[1]===fileURLToPath(import.meta.url)) {
  const app=await start()
  console.log('ItsaDemo! runner preview   '+app.origin)
  for (const signal of ['SIGINT','SIGTERM']) process.once(signal,app.close)
}
