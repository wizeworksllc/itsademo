import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtemp,readFile,rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fixture } from './fixtures.mjs'
import { grabFrame,posterImage,previews,previewPath,previewLink,sendPreview } from './previews.mjs'

const ffmpeg=process.env.ITSADEMO_FFMPEG || 'ffmpeg'
async function movie(t) {
  const folder=await mkdtemp(join(tmpdir(),'itsademo-preview-'))
  t.after(()=>rm(folder,{recursive:true,force:true}))
  const file=join(folder,'take.mp4')
  execFileSync(ffmpeg,['-v','error','-f','lavfi','-i','testsrc=size=640x360:rate=30:duration=3',
    '-pix_fmt','yuv420p','-movflags','+faststart',file],{windowsHide:true})
  return readFile(file)
}
// Feeds the movie in 64 KB blocks, like stored video blocks.
async function* blocks(bytes) {
  for (let i=0;i<bytes.length;i+=65536) yield bytes.subarray(i,i+65536)
}

test('a preview picture is one frame with a play button',async t=>{
  const frame=await grabFrame(blocks(await movie(t)))
  assert.equal(frame.subarray(1,4).toString(),'PNG')
  const image=await posterImage(frame)
  assert.deepEqual([...image.subarray(0,2)],[0xff,0xd8])
  assert.ok(image.length>5000 && image.length<300000,'size '+image.length)
  await assert.rejects(grabFrame(blocks(Buffer.from('not a video'))),/preview frame/)
})

test('a preview link works only while its video is completed',async t=>{
  const {db}=await fixture(t)
  const bytes=await movie(t)
  await db.query(`INSERT INTO "user"(id,name,email,"emailVerified") VALUES('author','Sam','sam@example.com',true);
    INSERT INTO workspaces VALUES ('w','Studio');
    INSERT INTO projects(id,workspace,name,example) VALUES ('p','w','Tour','Demo');
    INSERT INTO revisions(workspace,id,project,draft) VALUES ('w','r','p','{}');
    INSERT INTO jobs(id,workspace,project_id,author,request,revision,target,state,created,updated)
      VALUES('j','w','p','author','j','r','managed','uploading',1,1),('q','w','p','author','q','r','managed','failed',1,1);
    INSERT INTO recording_files(id,workspace,job,backend,movie_bytes,report_bytes,report_sha) VALUES('m','w','j','test',1,1,'x');
    UPDATE jobs SET state='completed',media_id='m' WHERE id='j'`)
  const reads=[]
  const pictures=previews(db,{movie:async(workspace,id)=>{reads.push(workspace+'/'+id);return {read:()=>blocks(bytes)}}})
  assert.equal(await pictures.create('w','q'),null,'A failed job has no picture')
  assert.equal(await pictures.create('w','j'),null,'Private videos cannot create public previews')
  assert.ok((await pictures.inline('w','j')).length>5000)
  assert.equal((await db.query('SELECT 1 FROM previews')).rowCount,0)
  await db.query("UPDATE jobs SET share_id=gen_random_uuid() WHERE id='j'")
  const token=await pictures.create('w','j')
  assert.match(token,/^[A-Za-z0-9_-]{43}$/)
  assert.deepEqual(reads,['w/j','w/j'])
  const link=previewLink('https://studio.example',token)
  assert.equal(previewPath.exec(new URL(link).pathname)[1],token)
  assert.equal(previewPath.exec('/preview/'+token+'.jpg/x'),null)
  assert.equal(await pictures.create('w','j'),null,'One picture per video')

  const image=await pictures.image(token)
  assert.deepEqual([...image.subarray(0,2)],[0xff,0xd8])
  const {rows:[stored]}=await db.query('SELECT token_hash FROM previews')
  assert.ok(!stored.token_hash.includes(token),'Only a hash of the link is stored')
  assert.equal(await pictures.image('A'.repeat(43)),null)

  await db.query(`UPDATE jobs SET state='trashed',purge_at=9 WHERE id='j'`)
  assert.equal(await pictures.image(token),null,'A trashed video hides its picture')
  await pictures.clean()
  assert.equal((await db.query('SELECT 1 FROM previews')).rowCount,0,'Trash revokes the preview')
  await db.query(`UPDATE jobs SET state='completed',purge_at=NULL WHERE id='j'`)
  assert.equal(await pictures.image(token),null)
  await db.query(`UPDATE jobs SET state='deleted',media_id=NULL WHERE id='j'`)
  await pictures.clean()
  assert.equal((await db.query('SELECT 1 FROM previews')).rowCount,0,'A deleted video loses its picture')
})

test('preview responses are images that other sites may show, or 404',()=>{
  const response=()=>({head:null,body:null,writeHead(status,headers){this.head={status,headers}},end(body){this.body=body}})
  const found=response()
  sendPreview({method:'GET'},found,Buffer.from([0xff,0xd8,1]))
  assert.equal(found.head.status,200)
  assert.equal(found.head.headers['Content-Type'],'image/jpeg')
  assert.equal(found.head.headers['Cross-Origin-Resource-Policy'],'cross-origin')
  assert.equal(found.head.headers['X-Robots-Tag'],'noindex, nofollow')
  assert.equal(found.body.length,3)
  const head=response()
  sendPreview({method:'HEAD'},head,Buffer.from([0xff,0xd8,1]))
  assert.equal(head.body,undefined)
  const missing=response()
  sendPreview({method:'GET'},missing,null)
  assert.equal(missing.head.status,404)
  assert.equal(missing.head.headers['Content-Type'],undefined)
})

test('the server serves a preview link without a session, from any site',async t=>{
  const isolated=await fixture()
  const folder=await mkdtemp(join(tmpdir(),'itsademo-preview-server-'))
  const {start}=await import('./dev.mjs')
  const server=await start({database:isolated.config,folder,port:0,workers:false})
  t.after(async()=>{
    await server.close()
    await isolated.close()
    await rm(folder,{recursive:true,force:true,maxRetries:3})
  })
  const {db}=isolated
  await db.query(`INSERT INTO "user"(id,name,email,"emailVerified") VALUES('author','Sam','sam@example.com',true);
    INSERT INTO workspaces VALUES ('w','Studio');
    INSERT INTO projects(id,workspace,name,example) VALUES ('p','w','Tour','Demo');
    INSERT INTO revisions(workspace,id,project,draft) VALUES ('w','r','p','{}');
    INSERT INTO jobs(id,workspace,project_id,author,request,revision,target,state,created,updated)
      VALUES('j','w','p','author','j','r','managed','uploading',1,1);
    INSERT INTO recording_files(id,workspace,job,backend,movie_bytes,report_bytes,report_sha) VALUES('m','w','j','test',1,1,'x');
    UPDATE jobs SET state='completed',media_id='m' WHERE id='j'`)
  const bytes=await movie(t)
  await db.query("UPDATE jobs SET share_id=gen_random_uuid() WHERE id='j'")
  const token=await previews(db,{movie:async()=>({read:()=>blocks(bytes)})}).create('w','j')
  const response=await fetch(previewLink(server.origin,token),{headers:{'sec-fetch-site':'cross-site',origin:'https://mail.example'}})
  assert.equal(response.status,200)
  assert.equal(response.headers.get('content-type'),'image/jpeg')
  assert.deepEqual([...new Uint8Array(await response.arrayBuffer()).subarray(0,2)],[0xff,0xd8])
  assert.equal((await fetch(previewLink(server.origin,'B'.repeat(43)))).status,404)
  assert.equal((await fetch(server.origin+'/preview/'+token+'.png')).status,405,'Other paths keep their rules')
})
