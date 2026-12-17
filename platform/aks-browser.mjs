import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { connect,sensitiveHeaders } from 'node:http2'
import { isIPv4 } from 'node:net'
import { fileURLToPath } from 'node:url'

export async function take({address,port=8443,ca,token},record) {
  if (!isIPv4(address)) throw Error('Expected a relay service IP.')
  // The pod has no DNS egress. Dial the Service IP and verify its DNS SAN.
  const session=connect('https://'+address+':'+port,{ca,minVersion:'TLSv1.3',
    servername:'relay.itsademo-recording.svc',rejectUnauthorized:true})
  session.on('error',()=>session.destroy())
  try {
    const stream=session.request({':method':'POST',':path':'/take',authorization:'Bearer '+token,
      [sensitiveHeaders]:['authorization']},{endStream:false})
    stream.on('error',()=>{})
    const [headers]=await once(stream,'response',{signal:AbortSignal.timeout(20000)})
    if (headers[':status']===204) {stream.end();return false}
    if (headers[':status']!==200) throw Error('Browser admission failed.')
    await record(stream)
    return true
  } catch (error) {
    session.destroy()
    throw error
  } finally {session.close()}
}

async function main() {
  console.log=()=>{}
  const {chromium}=await import('playwright')
  const {recordStream}=await import('./record.mjs')
  let timer
  function deadline(ms) {
    clearTimeout(timer)
    timer=setTimeout(()=>process.exit(1),ms).unref()
  }
  deadline(60000)
  // Fail before claiming if the node cannot start a sandboxed browser.
  const browser=await chromium.launch({headless:true,chromiumSandbox:true})
  await browser.close()
  const address=process.env.ITSADEMO_RELAY_IP
  const ca=await readFile('/relay/ca.crt'),token=await readFile('/identity/token','utf8')
  await take({address,ca,token},async stream=>{
    deadline(120000)
    stream.once('aborted',()=>process.exit(1))
    await recordStream(deadline,stream)
  })
}

if (process.argv[1]===fileURLToPath(import.meta.url)) main().catch(()=>process.exit(1))
