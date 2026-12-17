import { createServer } from 'node:http'
import { once } from 'node:events'
import { channels,frames,OPEN,READY,END,CONTROL,STATUS,check } from './live-pipe.mjs'

// Only Chromium connects here. It performs TLS itself, including verification
// of the site's certificate. The proxy never decrypts application traffic.
export async function liveProxy(origins,input,output) {
  const hosts=origins.map(origin=>new URL(origin).hostname+':443')
  const server=createServer((_,response)=>response.writeHead(403).end())
  const link=channels(output,()=>process.exit(1))
  let last=0,pending
  server.on('connect',(req,socket,head)=>{
    const index=hosts.indexOf(req.url)
    if (index<0 || head.length || last>=256 || link.sockets.size>=32) {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
      return
    }
    const id=++last
    link.attach(id,socket)
    link.send(OPEN,id,Buffer.from([index]))
  })
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const read=async()=>{
    for await (const packet of frames(input)) {
      if (packet.type===END) return
      if (packet.type===CONTROL) {
        check(pending)
        pending.resolve(JSON.parse(packet.data.toString('utf8')))
        pending=null
      } else if (packet.type===READY) {
        link.sockets.get(packet.id)?.write('HTTP/1.1 200 Connection Established\r\n\r\n')
      } else link.deliver(packet)
    }
  }
  const reading=read().catch(()=>process.exit(1))
  function exchange(packet) {
    check(!pending)
    pending=Promise.withResolvers()
    link.send(CONTROL,1,Buffer.from(JSON.stringify(packet)))
    return pending.promise
  }
  return {server:'http://127.0.0.1:'+server.address().port,exchange,
    status:value=>link.send(STATUS,1,Buffer.from([value])),async close(){
    server.close()
    link.close()
    await reading
  }}
}
