import { execFile,spawn } from 'node:child_process'
import { once } from 'node:events'
import { pipeline } from 'node:stream/promises'
import { promisify } from 'node:util'
import { inputs,receive } from './render-io.mjs'

const exec=promisify(execFile)
const digest=/^sha256:[a-f0-9]{64}$/
const name='itsademo-render:preview'
const options={windowsHide:true,timeout:30000}

// Resolve the local tag once at startup. Neither the job nor the browser can
// choose an image, command, Docker argument, host path or environment variable.
export async function renderImage() {
  try {
    const {stdout}=await exec('docker',['image','inspect','--format','{{.Id}}',name],options)
    if (digest.test(stdout.trim())) return stdout.trim()
  } catch {}
  throw Error('Start Docker Desktop and run npm run build:render --prefix platform first.')
}

export async function createContainer(image) {
  if (!digest.test(image)) throw Error('Expected a local render image ID.')
  const {stdout}=await exec('docker',['create','--pull=never','--rm','--interactive','--init',
    '--label','app.itsademo.role=render','--network=none','--read-only','--user=1000:1000',
    '--cap-drop=ALL','--security-opt=no-new-privileges','--log-driver=none',
    '--cpus=2','--memory=3g','--memory-swap=3g','--pids-limit=256',
    '--tmpfs','/tmp:rw,noexec,nosuid,nodev,size=2g,mode=1777',image],options)
  const id=stdout.trim()
  if (!/^[a-f0-9]{64}$/.test(id)) throw Error('Docker did not return a render container ID.')
  return {id,run:(dir,kind,signal)=>runContainer(id,dir,kind,signal),remove:()=>removeContainer(id)}
}

async function removeContainer(id) {
  try {await exec('docker',['container','rm','--force',id],options)}
  catch (error) {
    // --rm can win the race when cancellation overlaps normal exit.
    if (!/No such container|removal .* already in progress/i.test(error.stderr??'')) throw error
  }
}

async function runContainer(id,dir,kind,signal) {
  let child,completed=false,transfers=[]
  try {
    signal.throwIfAborted()
    child=spawn('docker',['start','--attach','--interactive',id],{windowsHide:true,stdio:'pipe'})
    child.stderr.resume()
    transfers=[
      once(child,'close',{signal}),
      pipeline(inputs(dir,kind),child.stdin,{signal}),
      receive(child.stdout,dir,kind)
    ]
    const [[code],,report]=await Promise.all(transfers)
    signal.throwIfAborted()
    if (code!==0) throw Error('Container render failed.')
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
