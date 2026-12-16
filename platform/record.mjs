import { once } from 'node:events'
import { mkdir,readFile,writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { createServer } from 'node:http'
import { pipeline } from 'node:stream/promises'
import { chromium } from 'playwright'
import { prepareScript } from '../web/scripted-take.mjs'
import { recordScript } from '../web/record-script.mjs'
import { forma } from './forma.mjs'
import { result } from './render-io.mjs'

// Reconstruct the pinned script, including its original port, entirely on
// container loopback. There is no input for a URL, selector, step or profile.
export function sampleFiles({port,name,example,style,revision,kit}) {
  if (!Number.isInteger(port) || port<1024 || port>65535) throw Error('Invalid sample port.')
  const {id,draft,script}=forma('http://127.0.0.1:'+port,name,example,style)
  const {brand,...project}=draft
  if (revision!==id || !!kit!==!!brand) throw Error('Unexpected sample revision.')
  const input=brand?{format:'itsademo.project.v2',project,brand:kit}:project
  const prepared=prepareScript(input)
  if (prepared.project.brand?.name!==brand?.name || prepared.files.at(-1)[1]!==script)
    throw Error('Sample script changed.')
  return prepared.files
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

async function main() {
  const chunks=[]
  let size=0
  for await (const chunk of process.stdin) {
    size+=chunk.length
    if (size>12_000_000) throw Error('Sample too large.')
    chunks.push(chunk)
  }
  const request=JSON.parse(Buffer.concat(chunks).toString('utf8'))
  for (const [path,data] of sampleFiles(request)) {
    await mkdir(dirname(path),{recursive:true})
    await writeFile(path,data,{flag:'wx',mode:0o600})
  }
  const server=await sampleServer(request.port)
  let report
  try {
    const timing=await recordScript('start',(_file,manifest)=>{
      const {name,sha256}=manifest.scenario
      report={...manifest,scenario:{name,sha256}}
    },step=>process.stderr.write(String(step.index)),()=>{
      // Docker restricts user namespaces. Only the offline, bundled sample
      // uses Playwright's default launch without Chromium's inner sandbox.
      return chromium.launch({headless:true})
    })
    report.sceneTiming=timing
  } finally {server.close()}
  await pipeline(result(report,'.'),process.stdout)
}

if (process.argv[2]==='--stdio') {
  // Stdout contains only framed evidence and video. Stderr carries scene numbers.
  console.log=()=>{}
  setTimeout(()=>process.exit(1),120000).unref()
  try {await main()} catch {process.exitCode=1}
}
