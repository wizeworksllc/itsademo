import { execFile,spawn } from 'node:child_process'
import { once } from 'node:events'
import { pipeline } from 'node:stream/promises'
import { promisify } from 'node:util'
import { inputs,receive } from './render-io.mjs'

const exec=promisify(execFile)
const digest=/^sha256:[a-f0-9]{64}$/
const options={windowsHide:true,timeout:30000}

// Resolve the local tag once at startup. Neither the job nor the browser can
// choose an image, command, Docker argument, host path or environment variable.
export const renderImage=()=>localImage('render')
export const recordImage=()=>localImage('record')
async function localImage(role) {
  const name='itsademo-'+role+':preview'
  try {
    const {stdout}=await exec('docker',['image','inspect','--format','{{.Id}}',name],options)
    if (digest.test(stdout.trim())) return stdout.trim()
  } catch {}
  throw Error('Start Docker Desktop and run npm run build:'+role+' --prefix platform first.')
}

export const createContainer=image=>create(image,'render')
export const createRecorder=image=>create(image,'record')
async function create(image,role) {
  if (!digest.test(image)) throw Error('Expected a local worker image ID.')
  const {stdout}=await exec('docker',['create','--pull=never','--rm','--interactive','--init',
    '--label','app.itsademo.role='+role,'--network=none','--read-only','--user=1000:1000',
    '--cap-drop=ALL','--security-opt=no-new-privileges','--log-driver=none',
    '--cpus=2','--memory=3g','--memory-swap=3g','--pids-limit=256',
    '--tmpfs','/tmp:rw,noexec,nosuid,nodev,size=2g,mode=1777',image],options)
  const id=stdout.trim()
  if (!/^[a-f0-9]{64}$/.test(id)) throw Error('Docker did not return a container ID.')
  const run=role==='record'
    ? (dir,request,signal,onScene)=>runContainer(id,dir,'record',signal,[Buffer.from(JSON.stringify(request))],onScene)
    : (dir,kind,signal)=>runContainer(id,dir,kind,signal,inputs(dir,kind))
  return {id,run,remove:()=>removeContainer(id)}
}

async function removeContainer(id) {
  try {await exec('docker',['container','rm','--force',id],options)}
  catch (error) {
    // --rm can win the race when cancellation overlaps normal exit.
    if (!/No such container|removal .* already in progress/i.test(error.stderr??'')) throw error
  }
}

async function runContainer(id,dir,kind,signal,source,onScene) {
  let child,completed=false,transfers=[]
  try {
    signal.throwIfAborted()
    child=spawn('docker',['start','--attach','--interactive',id],{windowsHide:true,stdio:'pipe'})
    // Only forward the three expected progress bytes, never browser diagnostics.
    let next=0
    child.stderr.on('data',chunk=>{
      if (onScene) for (const byte of chunk) if (next<3 && byte===48+next) onScene(next++)
    })
    transfers=[
      once(child,'close',{signal}),
      pipeline(source,child.stdin,{signal}),
      receive(child.stdout,dir,kind)
    ]
    const [[code],,report]=await Promise.all(transfers)
    signal.throwIfAborted()
    if (code!==0) throw Error('Worker container failed.')
    completed=true
    return report
  } finally {
    if (!completed) {
      child?.stdout.destroy()
      child?.stdin.destroy()
      await removeContainer(id)
      await Promise.allSettled(transfers)
    }
  }
}
