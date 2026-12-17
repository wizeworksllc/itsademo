// A recorder has no Docker network. During a live take only, multiplex
// bounded TLS streams over its existing pipes. END switches stdout back
// to the normal evidence + MP4 format. No message contains a host address.
export const OPEN=1,READY=2,DATA=3,CLOSE=4,END=5,CONTROL=6,STATUS=7
const maxChunk=65536,maxBytes=96*1024*1024
const empty=Buffer.alloc(0)
export function check(ok) {
  if (!ok) throw Error('Invalid live recording stream.')
}

export async function* frames(input) {
  let buffer=empty,total=0,done=false,count=0
  for await (const chunk of input) {
    if (done) {yield chunk;continue}
    buffer=buffer.length?Buffer.concat([buffer,chunk]):chunk
    while (buffer.length>=7) {
      const type=buffer[0],id=buffer.readUInt16BE(1),length=buffer.readUInt32BE(3)
      check(length<=(type===CONTROL?1024**2:maxChunk))
      if (buffer.length<7+length) break
      total+=length+7
      check(total<=maxBytes && ++count<=50000)
      const data=buffer.subarray(7,7+length)
      buffer=buffer.subarray(7+length)
      if (type===END) {
        check(id===0 && !length)
        yield {type}
        done=true
        if (buffer.length) yield buffer
        break
      }
      check(id>0 && id<=256 && (type===STATUS?id===1 && length===1:type===CONTROL?id===1 && length>0:type===OPEN?length===1:type===DATA?length>0:
        (type===CLOSE || type===READY) && !length))
      yield {type,id,data}
    }
  }
  check(done)
}

export function channels(output,abort) {
  let closed=false,written=0
  const sockets=new Map()
  function send(type,id=0,data=empty) {
    if (closed) return
    written+=7+data.length
    if (written>maxBytes || output.writableLength>8*1024**2) return abort()
    const header=Buffer.alloc(7)
    header[0]=type
    header.writeUInt16BE(id,1)
    header.writeUInt32BE(data.length,3)
    output.write(Buffer.concat([header,data]))
  }
  function attach(id,socket) {
    sockets.set(id,socket)
    socket.on('error',()=>socket.destroy())
    socket.on('close',()=>{if (sockets.delete(id)) send(CLOSE,id)})
    socket.on('data',bytes=>{
      for (let i=0;i<bytes.length;i+=maxChunk) send(DATA,id,bytes.subarray(i,i+maxChunk))
      if (output.writableNeedDrain) socket.pause()
    })
    socket.setTimeout(30000,()=>socket.destroy())
  }
  const resume=()=>{for (const socket of sockets.values()) if (socket.readableFlowing===false) socket.resume()}
  output.on('drain',resume)
  function deliver({type,id,data}) {
    check(type===CLOSE || type===DATA)
    const socket=sockets.get(id)
    if (!socket) return // the two close events can cross in flight
    if (type===CLOSE) {
      sockets.delete(id)
      socket.end()
      socket.destroySoon()
    } else {
      if (socket.writableLength>2*1024**2) return abort()
      socket.write(data)
    }
  }
  function close(notify=true) {
    if (closed) return
    if (notify) send(END)
    closed=true
    output.off('drain',resume)
    for (const socket of sockets.values()) socket.destroy()
    sockets.clear()
  }
  return {sockets,attach,send,deliver,close}
}
