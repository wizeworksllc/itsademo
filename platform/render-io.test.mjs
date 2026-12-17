import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { Readable } from 'node:stream'
import { mkdtemp,readFile,rm,writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { inputs,unpack,result,receive } from './render-io.mjs'

async function folder(t) {
  const path=await mkdtemp(join(tmpdir(),'itsademo-io-'))
  t.after(()=>rm(path,{force:true,recursive:true}))
  return path
}
function message(header,body='') {
  const text=Buffer.from(JSON.stringify(header))
  const size=Buffer.alloc(4)
  size.writeUInt32BE(text.length)
  return Readable.from([size,text,Buffer.from(body)])
}
async function* fragmented(chunks) {
  for await (const chunk of chunks) for (const byte of chunk) yield Buffer.from([byte])
}

test('render files and results survive arbitrary pipe boundaries',async t=>{
  const source=await folder(t),inside=await folder(t)
  const video=Buffer.from([0,240,255,4,120,0,0])
  const name='a'.repeat(64)+'.mp4'
  await writeFile(join(source,name),video)
  await writeFile(join(source,'assembly.json'),'[]')
  assert.equal(await unpack(fragmented(inputs(source,'export')),inside),'export')
  assert.deepEqual(await readFile(join(inside,name)),video)
  await writeFile(join(inside,'movie.mp4'),video)
  const report={kind:'assembly',status:'complete',output:{
    bytes:video.length,sha256:createHash('sha256').update(video).digest('hex')}}
  assert.deepEqual(await receive(fragmented(result(report,inside)),source,'export'),report)
  assert.deepEqual(await readFile(join(source,'movie.mp4')),video)
  const recording=await folder(t)
  await assert.rejects(receive(result(report,inside),recording,'record'),/Invalid render stream/)
  const run={...report,kind:'run'}
  assert.deepEqual(await receive(fragmented(result(run,inside)),recording,'record'),run)
  assert.deepEqual(await readFile(join(recording,'movie.mp4')),video)
})

test('mask workers accept just a source and a bounded plan and cannot return an assembly',async t=>{
  const source=await folder(t),inside=await folder(t)
  const bytes=Buffer.from('test movie')
  await writeFile(join(source,'source.mp4'),bytes)
  await assert.rejects(unpack(inputs(source,'mask'),inside),/Invalid render stream/)
  await writeFile(join(source,'masks.json'),'{}')
  assert.equal(await unpack(fragmented(inputs(source,'mask')),inside),'mask')
  assert.deepEqual(await readFile(join(inside,'source.mp4')),bytes)
  for (const extra of [['assembly.json',2],['masks.json',262145],['../masks.json',2]]) {
    const files=[['source.mp4',bytes.length],extra]
    await assert.rejects(unpack(message({kind:'mask',files}),inside),/Invalid render stream/)
  }
  await writeFile(join(inside,'movie.mp4'),bytes)
  const report={kind:'masked',status:'complete',audio:false,output:{
    bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')}}
  await assert.rejects(receive(result({...report,kind:'assembly'},inside),source,'mask'),/Invalid render stream/)
  assert.deepEqual(await receive(result(report,inside),source,'mask'),report)
})

test('reject unexpected paths, duplicate names, oversized files and broken streams',async t=>{
  const dir=await folder(t)
  for (const files of [[['../source.mp4',1]],[['source.mp4',1],['source.mp4',1]],[['source.mp4',1024**3+1]]])
    await assert.rejects(unpack(message({kind:'probe',files},'xx'),dir),/Invalid render stream/)
  for (const body of ['x','xxx'])
    await assert.rejects(unpack(message({kind:'probe',files:[['source.mp4',2]]},body),await folder(t)),/Invalid render stream/)
  await assert.rejects(unpack(Readable.from([Buffer.alloc(4,255)]),dir),/Invalid render stream/)
  await assert.rejects(receive(message({kind:'assembly',status:'complete',output:{bytes:2,sha256:'wrong'}},'ab'),dir,'export'),
    /Invalid render stream/)
})
