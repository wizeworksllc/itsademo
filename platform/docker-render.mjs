import { execFile,spawn } from 'node:child_process'
import { once } from 'node:events'
import { pipeline } from 'node:stream/promises'
import { promisify } from 'node:util'
import { inputs,receive } from './render-io.mjs'
import { sandboxPath } from './browser-sandbox.mjs'
import { liveNetwork } from './live-network.mjs'

const exec=promisify(execFile)
const digest=/^sha256:[a-f0-9]{64}$/
const options={windowsHide:true,timeout:30000}

// Resolve the local tag once at startup. Neither the job nor the browser can
// choose an image, command, Docker argument, host path or environment variable.
export const renderImage=()=>localImage('render')
export async function recordImage() {
  await sandboxPath()
  return localImage('record')
}
async function localImage(role) {
  const name=role==='record'?'itsademo-record:sandbox-v3':'itsademo-render:preview'
  try {
    const {stdout}=await exec('docker',['image','inspect','--format','{{.Id}}',name],options)
    if (digest.test(stdout.trim())) return stdout.trim()
  } catch {}
  throw Error('Start Docker Desktop and run npm run build:'+role+' --prefix platform first.')
}

export const createContainer=image=>create(image,'render')
const ownerLabel=owner=>{
  if (!/^[a-f0-9-]{36}$/.test(owner)) throw Error('Invalid recording worker identity.')
  return 'app.itsademo.worker='+owner
}
export const createRecorder=(image,owner)=>create(image,'record',owner)
async function create(image,role,owner) {
  if (!digest.test(image)) throw Error('Expected a local worker image ID.')
  const sandbox=role==='record'?['--security-opt=seccomp='+await sandboxPath()]:[]
  const {stdout}=await exec('docker',['create','--pull=never','--rm','--interactive','--init',
    ...(owner?['--label',ownerLabel(owner)]:[]),
    '--label','app.itsademo.role='+role,'--network=none','--read-only','--user=1000:1000',
    '--cap-drop=ALL','--security-opt=no-new-privileges',...sandbox,'--log-driver=none',
    '--cpus=2','--memory=3g','--memory-swap=3g','--pids-limit=256',
    '--tmpfs','/tmp:rw,noexec,nosuid,nodev,size=2g,mode=1777',image],options)
  const id=stdout.trim()
  if (!/^[a-f0-9]{64}$/.test(id)) throw Error('Docker did not return a container ID.')
  const run=role==='record'
    ? (dir,request,signal,onScene,policy,control)=>runContainer(id,dir,'record',signal,[Buffer.from(JSON.stringify(request)+'\n')],onScene,policy,control)
    : (dir,kind,signal)=>runContainer(id,dir,kind,signal,inputs(dir,kind))
  return {id,run,remove:()=>removeContainer(id)}
}

// Only remove recorders created by this particular child process, even
// when multiple API instances use the same Docker host and slot name.
export async function removeRecorders(owner) {
  const {stdout}=await exec('docker',['ps','--all','--quiet','--no-trunc',
    '--filter','label='+ownerLabel(owner)],options)
  for (const id of stdout.trim().split(/\s+/).filter(Boolean)) {
    if (!/^[a-f0-9]{64}$/.test(id)) throw Error('Invalid container ID.')
    await removeContainer(id)
  }
}

async function removeContainer(id) {
  try {await exec('docker',['container','rm','--force',id],options)}
  catch (error) {
    // --rm can win the race when cancellation overlaps normal exit.
    if (!/No such container|removal .* already in progress/i.test(error.stderr??'')) throw error
  }
}

async function runContainer(id,dir,kind,signal,source,onScene,policy,control) {
  let child,completed=false,blocked=false,transfers=[]
  try {
    signal.throwIfAborted()
    child=spawn('docker',['start','--attach','--interactive',id],{windowsHide:true,stdio:'pipe'})
    // A single marker identifies an out-of-copy request. Never forward URLs.
    let next=0
    child.stderr.on('data',chunk=>{
      if (kind==='record' && chunk.includes(33)) blocked=true
      if (onScene) for (const byte of chunk) if (next<10 && byte===48+next) onScene(next++)
    })
    const response=policy?liveNetwork(child.stdout,child.stdin,policy,signal,undefined,undefined,control):child.stdout
    if (policy) child.stdin.on('error',()=>child.stdout.destroy())
    transfers=[
      once(child,'close',{signal}),
      pipeline(source,child.stdin,{signal,end:!policy}),
      receive(response,dir,kind)
    ]
    const [[code],,report]=await Promise.all(transfers)
    signal.throwIfAborted()
    if (code!==0 || blocked) throw Error('Worker container failed.')
    completed=true
    return report
  } catch (error) {
    if (blocked && !signal.aborted) throw Object.assign(Error('Blocked request.'),{code:'SITE_BLOCKED'})
    throw error
  } finally {
    if (!completed) {
      child?.stdout.destroy()
      child?.stdin.destroy()
      await removeContainer(id)
      await Promise.allSettled(transfers)
    }
  }
}
