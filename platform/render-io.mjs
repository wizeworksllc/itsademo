import { createReadStream,createWriteStream } from 'node:fs'
import { readdir,stat } from 'node:fs/promises'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { hashFile } from '../src/evidence.js'

// One message per pipe. A 4-byte header size precedes UTF-8 JSON and the
// exact file bytes in header order. Only the host chooses output paths.
const maxHeader=256*1024,maxFile=1024**3
const input=/^(?:[a-f0-9]{64}\.(?:mp4|pcm|png)|(?:assembly|mix|captions|style)\.json|(?:logo|mark)\.png)$/
function check(ok) {
  if (!ok) throw Error('Invalid render stream.')
}
function header(value) {
  const json=Buffer.from(JSON.stringify(value))
  check(json.length<=maxHeader)
  const length=Buffer.alloc(4)
  length.writeUInt32BE(json.length)
  return Buffer.concat([length,json])
}

async function reader(stream) {
  const iterator=stream[Symbol.asyncIterator]()
  let buffer=Buffer.alloc(0)
  async function* bytes(left) {
    while (left>0) {
      if (!buffer.length) {
        const chunk=await iterator.next()
        check(!chunk.done)
        buffer=chunk.value
      }
      const n=Math.min(left,buffer.length)
      yield buffer.subarray(0,n)
      buffer=buffer.subarray(n)
      left-=n
    }
  }
  const read=async n=>Buffer.concat(await Array.fromAsync(bytes(n)))
  const size=(await read(4)).readUInt32BE()
  check(size>0 && size<=maxHeader)
  const data=JSON.parse((await read(size)).toString('utf8'))
  return {data,
    async save(path,length) {
      check(Number.isSafeInteger(length) && length>0 && length<=maxFile)
      await pipeline(bytes(length),createWriteStream(path,{flags:'wx',mode:0o600}))
    },
    async end() {check(!buffer.length && (await iterator.next()).done)}
  }
}

function validate({kind,files}) {
  check(['probe','preview','export','mask','browser'].includes(kind) && Array.isArray(files) && files.length<=46)
  const names=new Set()
  let total=0
  for (const [name,size] of files) {
    check(typeof name==='string' && (kind==='mask'?['source.mp4','masks.json'].includes(name):
      kind==='probe'?name==='source.mp4':kind==='browser'?['browser.json','source.mp4','style.json','logo.png','mark.png'].includes(name):input.test(name)))
    check(!names.has(name) && Number.isSafeInteger(size) && size>0 && size<=maxFile)
    names.add(name)
    total+=size
  }
  if (kind==='mask') check(names.size===2 && files.find(([name])=>name==='masks.json')[1]<=maxHeader)
  if(kind==='browser')check(names.has('browser.json')&&files.find(([name])=>name==='browser.json')[1]<=maxHeader)
  check(names.has(['probe','mask','browser'].includes(kind)?'source.mp4':'assembly.json') && total<2*maxFile)
}

export async function* inputs(dir,kind) {
  const files=[]
  for (const name of await readdir(dir)) {
    const info=await stat(join(dir,name))
    check(info.isFile())
    files.push([name,info.size])
  }
  validate({kind,files})
  yield header({kind,files})
  for (const [name] of files) yield* createReadStream(join(dir,name))
}
export async function unpack(stream,dir) {
  const message=await reader(stream)
  validate(message.data)
  for (const [name,size] of message.data.files) await message.save(join(dir,name),size)
  await message.end()
  return message.data.kind
}
export async function* result(report,dir) {
  yield header(report)
  if (report.output) yield* createReadStream(join(dir,'movie.mp4'))
}
export async function receive(stream,dir,kind) {
  const message=await reader(stream)
  const report=message.data
  if (kind==='probe') check(!report.output)
  else {
    check(report.kind===(kind==='record'?'run':kind==='mask'?'masked':kind==='browser'?'imported':'assembly') && report.status==='complete' && report.output)
    const path=join(dir,'movie.mp4')
    await message.save(path,report.output.bytes)
    check(await hashFile(path)===report.output.sha256)
  }
  await message.end()
  return report
}
