// Executed in a disposable pod with an empty workspace and no credentials.
// No HTTP requests, scripts, sign-in or recording. Test TCP connectivity only.
import { connect } from 'node:net'
import { chromium } from 'playwright'
import { verifySandbox } from './platform/aks-sandbox.mjs'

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
  await verifySandbox(chromium)
  console.log('Verified Chromium renderer PID namespace and seccomp.')
}
await check()
