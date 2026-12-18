import test from 'node:test'
import assert from 'node:assert/strict'
import { fixture } from './fixtures.mjs'
import { notices } from './notices.mjs'
import { mailer } from './mail.mjs'
import { samples } from './email/preview.mjs'

const origin='https://studio.example'
const now=Date.UTC(2026,11,16,18,0)

test('job mail retries transient failures with the same message and delivery key',async()=>{
  const attempts=[]
  const mail=mailer(origin,'.',async message=>{
    attempts.push(message)
    if (attempts.length===1) throw Object.assign(Error(),{status:503})
  })
  const image=Buffer.from([255,216,255,12,255,217])
  await mail.deliver('recording','qa@example.com',{...samples.recording,image},'job/test')
  assert.equal(attempts.length,2)
  assert.equal(attempts[0].idempotencyKey,'job/test')
  assert.deepEqual(attempts[1],attempts[0])
  assert.ok(attempts[0].html.includes('src="cid:recording-still"'))
  assert.ok(!attempts[0].html.includes('/preview/'))
  assert.equal(attempts[0].attachments[0].content_id,'recording-still')
  assert.deepEqual(Buffer.from(attempts[0].attachments[0].content,'base64'),image)
})

test('exports and completed cloud takes email their author once',async t=>{
  const {db}=await fixture(t)
  await db.query(`INSERT INTO "user"(id,name,email,"emailVerified") VALUES('author','Sam Rivera','sam@example.com',true);
    INSERT INTO workspaces VALUES ('w','Studio');
    INSERT INTO members(workspace,user_id,role) VALUES('w','author','owner');
    INSERT INTO projects(id,workspace,name,example) VALUES ('p','w','Onboarding walkthrough','Demo');
    INSERT INTO revisions(workspace,id,project,draft) VALUES ('w','r','p','{}')`)
  async function job(id,state,{assembly='{}',updated=now-60000,media=null,seconds=null,full=false,
    controller=null,live=null,blocked=false}={}) {
    // A completed job must point at its published file, so publish it after.
    await db.query(`INSERT INTO jobs(id,workspace,project_id,author,request,revision,target,state,created,updated,
        seconds,assembly,media_full,controller,live,live_blocked)
      VALUES($1,'w','p','author',$1,'r','managed',$2,$3,$3,$4,$5,$6,$7,$8,$9)`,
      [id,media?'uploading':state,updated,seconds,assembly,full,controller,live,blocked])
    if (!media) return
    await db.query(`INSERT INTO recording_files(id,workspace,job,backend,movie_bytes,report_bytes,report_sha)
      VALUES($1,'w',$2,'test',1,1,'x')`,[media,id])
    await db.query(`UPDATE jobs SET state=$2,media_id=$3 WHERE id=$1`,[id,state,media])
  }
  await job('ready','completed',{media:'m1',seconds:134})
  await job('full','failed',{full:true})
  await job('stopped','interrupted')
  await db.query("UPDATE jobs SET edit_source='take' WHERE id='stopped'")
  await job('cancelled','cancelled')
  await job('take','completed',{assembly:null,media:'m2',seconds:20})
  const live='a'.repeat(64),tab='B'+'A'.repeat(86)+'='
  await job('blocked','failed',{assembly:null,live,blocked:true})
  await job('watched','completed',{assembly:null,media:'m4',seconds:9,live,controller:tab})
  await db.query("UPDATE jobs SET share_id=gen_random_uuid() WHERE id='take'")
  await job('abandoned','interrupted',{assembly:null,live,controller:tab})
  await job('running','rendering')
  await job('stale','completed',{media:'m3',seconds:5,updated:now-2*24*60*60*1000})

  const sent=[],pictures=[]
  const picture=async(workspace,id)=>{
    pictures.push(id)
    if (id==='take') throw Error('ffmpeg failed')
    return origin+'/preview/'+id+'.jpg'
  }
  const still=Buffer.from('private')
  let attempts=0
  const inline=async()=>{
    if (++attempts===1) throw Error('Temporary storage outage')
    return still
  }
  const sweep=notices(db,async(kind,to,data)=>{sent.push({kind,to,data})},origin,{now:()=>now,picture,inline})
  assert.equal(await sweep(),7)
  assert.equal(attempts,3,'Retry a missing private image before sending')
  assert.equal(await sweep(),0,'A second sweep must not send again')

  const by=Object.fromEntries(sent.map(m=>[m.data.job ?? m.data.url.split('/').at(-1),m]))
  assert.deepEqual(Object.keys(by).sort(),['blocked','full','ready','stopped','take','watched'])
  assert.equal(by.watched.data.image,still)
  assert.equal(by.watched.data.visibility,'Private · Workspace only')
  assert.equal(by.take.data.visibility,'Public · Anyone with the link')
  assert.equal(by.watched.data.url,origin+'/workspace#w/p/review/watched')
  assert.ok(sent.every(m=>m.to==='sam@example.com'))
  assert.deepEqual(pictures,['take'],'Only eligible public videos get a picture')

  assert.equal(by.ready.kind,'ready')
  assert.deepEqual({...by.ready.data},{name:'Sam Rivera',project:'Onboarding walkthrough',finished:now-60000,
    seconds:134,url:origin+'/workspace#w/p/review/ready',image:still,visibility:'Private · Workspace only'})
  assert.equal(by.full.kind,'failed')
  assert.equal(by.full.data.reason,'storage')
  assert.equal(by.full.data.retry,origin+'/workspace#w/p/recordings')
  assert.equal(by.stopped.data.reason,'interrupted')
  assert.equal(by.stopped.data.retry,origin+'/workspace#w/p/assemble/take')

  assert.equal(by.take.kind,'recording')
  assert.equal(by.take.data.image,null,'A failed picture still sends the email')
  assert.equal(by.take.data.studio,origin+'/workspace#w/p/edit')
  assert.equal(by.take.data.url,origin+'/workspace#w/p/review/take')
  assert.equal(by.blocked.kind,'recordingFailed')
  assert.equal(by.blocked.data.reason,'blocked')
  assert.equal(by.blocked.data.live,true)
  assert.equal(by.blocked.data.url,origin+'/workspace#w/p/edit')

  const {rows}=await db.query('SELECT id FROM jobs WHERE notified ORDER BY id')
  assert.deepEqual(rows.map(r=>r.id),['blocked','full','ready','stale','stopped','take','watched'])
  assert.equal((await db.query("SELECT notice_result FROM jobs WHERE id='watched'")).rows[0].notice_result,'accepted')
  await db.query(`UPDATE jobs SET state='failed',lease=NULL,expires=NULL WHERE id='running'`)
  assert.equal(await sweep(),1)
  assert.equal(sent.at(-1).data.job,'running')
  const total=sent.length
  await job('former','completed',{assembly:null,media:'m5',seconds:10})
  await db.query("DELETE FROM members WHERE user_id='author'")
  assert.equal(await sweep(),1)
  assert.equal(sent.length,total,'No private still for a former workspace member')
})
