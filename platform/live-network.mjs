import { connect } from 'node:net'
import { channels,frames,OPEN,READY,END,CLOSE,CONTROL,STATUS,check } from './live-pipe.mjs'
import { publicAddress } from './snapshot.mjs'

// Host-side enforcement. An untrusted recorder can select only an index into
// the supervisor's list. Resolve once per origin per take. No system proxy,
// arbitrary DNS requests, HTTP destination parsing, or credentials in the relay.
export async function* liveNetwork(input,output,policy,signal,resolve,dial=connect,control,onScene) {
  const addresses=new Map()
  const temporary=new Set()
  let signing=!!policy.signin
  const link=channels(output,()=>input.destroy(Error('Live transfer limit exceeded.')))
  let last=0,finished=false,nextScene=0,listening=false
  try {
    for await (const packet of frames(input)) {
      signal.throwIfAborted()
      if (finished) {yield packet;continue}
      const {type,id,data}=packet
      if (type===END) {
        check(!listening)
        finished=true
        link.close()
        output.end()
      } else if (type===STATUS) {
        check(typeof onScene==='function')
        if (data[0]===255) throw Object.assign(Error('Blocked request.'),{code:'SITE_BLOCKED'})
        check(data[0]===nextScene && nextScene<10)
        onScene(nextScene++)
      } else if (type===CONTROL) {
        check(typeof control==='function' && !listening)
        const message=JSON.parse(data.toString('utf8'))
        if (message.done===true && signing) {
          signing=false
          for (const stream of temporary) link.sockets.get(stream)?.destroy()
          temporary.clear()
        }
        const respond=reply=>link.send(CONTROL,1,Buffer.from(JSON.stringify(reply)))
        if(message.hold){
          // Do not stall the site's TLS streams while waiting for input.
          // The browser's proxy allows only one outstanding exchange.
          listening=true
          Promise.resolve(control(message)).then(reply=>{
            listening=false
            if(!signal.aborted)respond(reply)
          }).catch(()=>input.destroy(Error('Private preview disconnected.')))
        }else respond(await control(message))
      } else if (type===OPEN) {
        check(id===++last)
        const index=data[0],extra=index>=policy.origins.length
        const origin=extra?policy.signin?.[index-policy.origins.length]:policy.origins[index]
        check(origin && link.sockets.size<32)
        if (extra && !signing) {link.send(CLOSE,id);continue}
        if (extra) temporary.add(id)
        const host=new URL(origin).hostname
        if (!addresses.has(host)) addresses.set(host,publicAddress(host,resolve))
        let address
        try {address=await addresses.get(host)}
        catch {link.send(CLOSE,id);continue}
        signal.throwIfAborted()
        const socket=dial({host:address,family:4,port:443,signal})
        socket.once('connect',()=>link.send(READY,id))
        link.attach(id,socket)
      } else link.deliver(packet)
    }
  } finally {link.close(false)}
}
