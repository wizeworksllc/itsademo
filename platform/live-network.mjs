import { connect } from 'node:net'
import { channels,frames,OPEN,READY,END,CLOSE,CONTROL,check } from './live-pipe.mjs'
import { publicAddress } from './snapshot.mjs'

// Host-side enforcement. An untrusted recorder can select only an index into
// the supervisor's list. Resolve once per origin per take. No system proxy,
// arbitrary DNS requests, HTTP destination parsing, or credentials in the relay.
export async function* liveNetwork(input,output,policy,signal,resolve,dial=connect,control) {
  const addresses=new Map()
  const link=channels(output,()=>input.destroy(Error('Live transfer limit exceeded.')))
  let last=0,finished=false
  try {
    for await (const packet of frames(input)) {
      signal.throwIfAborted()
      if (finished) {yield packet;continue}
      const {type,id,data}=packet
      if (type===END) {
        finished=true
        link.close()
        output.end()
      } else if (type===CONTROL) {
        check(typeof control==='function')
        const reply=await control(JSON.parse(data.toString('utf8')))
        link.send(CONTROL,1,Buffer.from(JSON.stringify(reply)))
      } else if (type===OPEN) {
        check(id===++last)
        const origin=policy.origins[data[0]]
        check(origin && link.sockets.size<32)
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
