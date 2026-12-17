// Executed in a disposable pod with an empty workspace and no credentials.
// No HTTP requests, scripts, sign-in or recording. Test TCP connectivity only.
import { connect } from 'node:net'
import { chromium } from 'playwright'
import { readFile,readdir } from 'node:fs/promises'

function reachable(host,port) {
  if (!host) throw Error('Missing test destination.')
  return new Promise(resolve=>{
    const socket=connect({host,port,timeout:4000})
    const finish=ok=>{socket.destroy();resolve(ok)}
    socket.once('connect',()=>finish(true))
    socket.once('timeout',()=>finish(false))
    socket.once('error',()=>finish(false))
  })
}

async function check() {
  const {RELAY,API,STUDIO,NODE,PUBLIC}=process.env
  if (!await reachable(RELAY,8443)) throw Error('Relay port unavailable.')
  const unexpected=[]
  await Promise.all([
    ['metric',RELAY,8080],['Kubernetes',API,443],['Studio',STUDIO,80],
    ['metadata','169.254.169.254',80],['node',NODE,10250],['public',PUBLIC,443]
  ].map(async([name,address,port])=>{
    if (await reachable(address,port)) unexpected.push(name)
  }))
  if (unexpected.length) throw Error('Unexpected connectivity to '+unexpected.join(', '))
  console.log('Relay reachable. Direct connections to restricted destinations blocked.')
  const browser=await chromium.launch({headless:true,chromiumSandbox:true})
  try {
    const page=await browser.newPage()
    await page.setContent('<h1>Blank sandbox check</h1>')
    const renderers=[]
    for (const id of await readdir('/proc')) {
      if (!/^\d+$/.test(id) || id===String(process.pid)) continue
      // Chromium can rewrite argv into one space-delimited process title.
      // Exclude the launcher, whose inline program mentions the same flag.
      const command=await readFile('/proc/'+id+'/cmdline','utf8').catch(()=>'')
      const args=command.split(/[\0\s]+/)
      if (!/chrom(e|ium)/i.test(args[0])) continue
      if (!args.includes('--type=renderer')) continue
      const status=await readFile('/proc/'+id+'/status','utf8')
      renderers.push(!args.includes('--no-sandbox') && /^Seccomp:\s+2$/m.test(status) &&
        Number(status.match(/^Seccomp_filters:\s+(\d+)/m)?.[1])>=2 &&
        /^NSpid:\s+\d+\s+\d+/m.test(status))
    }
    if (!renderers.length || !renderers.every(Boolean)) throw Error('Renderer sandbox could not be verified.')
    console.log('Verified Chromium renderer PID namespace and seccomp.')
  } finally {await browser.close()}
}
await check()
