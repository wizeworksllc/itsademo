// Operator-only acquisition. No HTTP endpoint accepts destinations or fetches
// content for a browser job. One explicit URL per file, no link discovery.
import { lookup } from 'node:dns/promises'
import { get } from 'node:https'
import { BlockList,isIPv4 } from 'node:net'
import { fileURLToPath } from 'node:url'
import { mkdir,writeFile } from 'node:fs/promises'
import { checkSite,maxSiteBytes,publicPages,verifyCopy } from './site-copy.mjs'

const denied=new BlockList()
for (const range of ['0.0.0.0/8','10.0.0.0/8','100.64.0.0/10','127.0.0.0/8','169.254.0.0/16',
  '172.16.0.0/12','192.0.0.0/24','192.0.2.0/24','192.31.196.0/24','192.52.193.0/24',
  '192.88.99.0/24','192.168.0.0/16','192.175.48.0/24','198.18.0.0/15','198.51.100.0/24',
  '203.0.113.0/24','224.0.0.0/3','168.63.129.16/32']) {
  const [ip,bits]=range.split('/')
  denied.addSubnet(ip,Number(bits))
}

function download(options) {
  return new Promise((resolve,reject)=>get(options,resolve).on('error',reject))
}

async function addresses(host) {
  return (await lookup(host,{family:4,all:true})).map(entry=>entry.address)
}

export async function publicAddress(hostname,resolve=addresses) {
  const answers=await resolve(hostname+'.')
  checkSite(answers.length && answers.every(ip=>isIPv4(ip) && !denied.check(ip)))
  return answers[0]
}

export async function capture(revision,urls,resolve=addresses,read=download) {
  checkSite(/^[a-f0-9]{64}$/.test(revision))
  const pages=publicPages(urls)
  const hostname=pages[0].hostname
  const address=await publicAddress(hostname,resolve)
  const files=[],signal=AbortSignal.timeout(30000)
  let remaining=maxSiteBytes
  for (const page of pages) {
    // Pin the vetted address across all GETs and verify TLS against the name.
    const response=await read({hostname:address,servername:hostname,port:443,agent:false,
      rejectUnauthorized:true,path:page.pathname,headers:{Host:hostname,'Accept-Encoding':'identity'},signal})
    try {
      const h=response.headers
      checkSite(response.statusCode===200 && !h.location && !h['set-cookie'] && !h.refresh &&
        !h['content-disposition'] && (!h['content-encoding'] || h['content-encoding']==='identity'))
      const type=h['content-type']?.split(';')[0].trim().toLowerCase()
      const chunks=[]
      for await (const bytes of response) {
        remaining-=bytes.length
        checkSite(remaining>=0)
        chunks.push(bytes)
      }
      files.push({url:page.href,type,data:Buffer.concat(chunks).toString('base64')})
    } finally {response.destroy()}
  }
  const copy={revision,captured:new Date().toISOString(),files}
  verifyCopy(copy)
  return copy
}

async function listDrafts() {
  const {localConfig,pool}=await import('./database.mjs')
  const {customRevision}=await import('./custom.mjs')
  const db=pool(await localConfig())
  try {
    const projects=await db.query('SELECT workspace, name, draft FROM projects WHERE draft IS NOT NULL')
    for (const {workspace,name,draft} of projects.rows) {
      try {
        const {id,plan}=customRevision(draft)
        publicPages([new URL(draft.url).href])
        console.log(JSON.stringify({name,workspace,revision:id,origin:plan.site}))
      } catch {}
    }
  } finally {await db.end()}
}

if (process.argv[1]===fileURLToPath(import.meta.url) && process.argv[2]==='--list') await listDrafts()
else if (process.argv[1]===fileURLToPath(import.meta.url)) {
  const [workspace,revision,...urls]=process.argv.slice(2)
  if (!/^[a-f0-9-]{36}$/.test(workspace)) throw Error('Expected workspace ID, revision, page URL and optional asset URLs.')
  const copy=await capture(revision,urls)
  const folder=new URL('./.local/',import.meta.url)
  await mkdir(folder,{recursive:true})
  const path=fileURLToPath(new URL('site-'+verifyCopy(copy)+'.json',folder))
  await writeFile(path,JSON.stringify({workspace,copy}),{flag:'wx',mode:0o600})
  console.log('Approved site copy saved to '+path)
}
