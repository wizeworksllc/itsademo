import test from 'node:test'
import assert from 'node:assert/strict'
import { fixture } from './fixtures.mjs'
import { notices } from './notices.mjs'

const origin='https://studio.example'
const now=Date.UTC(2026,11,16,18,0)

test('exports and unwatched cloud takes email their author once',async t=>{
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
  await job('cancelled','cancelled')
  await job('take','completed',{assembly:null,media:'m2',seconds:20})
  const live='a'.repeat(64),tab='B'+'A'.repeat(86)+'='
  await job('blocked','failed',{assembly:null,live,blocked:true})
  await job('watched','completed',{assembly:null,media:'m4',seconds:9,live,controller:tab})
  await job('running','rendering')
  await job('stale','completed',{media:'m3',seconds:5,updated:now-2*24*60*60*1000})

  const sent=[],pictures=[]
  const picture=async(workspace,id)=>{
    pictures.push(id)
    if (id==='take') throw Error('ffmpeg failed')
    return origin+'/preview/'+id+'.jpg'
  }
  const sweep=notices(db,async(kind,to,data)=>{sent.push({kind,to,data})},origin,{now:()=>now,picture})
  assert.equal(await sweep(),6)
  assert.equal(await sweep(),0,'A second sweep must not send again')

  const by=Object.fromEntries(sent.map(m=>[m.data.job ?? m.data.url.split('/').at(-1),m]))
  assert.deepEqual(Object.keys(by).sort(),['blocked','full','ready','stopped','take'])
  assert.ok(sent.every(m=>m.to==='sam@example.com'))
  assert.deepEqual(pictures.sort(),['ready','take'],'Only completed videos get a picture')

  assert.equal(by.ready.kind,'ready')
  assert.deepEqual({...by.ready.data},{name:'Sam Rivera',project:'Onboarding walkthrough',finished:now-60000,
    seconds:134,url:origin+'/studio#w/p/review/ready',image:origin+'/preview/ready.jpg'})
  assert.equal(by.full.kind,'failed')
  assert.equal(by.full.data.reason,'storage')
  assert.equal(by.full.data.retry,origin+'/studio')
  assert.equal(by.stopped.data.reason,'interrupted')
  assert.equal(by.stopped.data.retry,origin+'/studio#w/p/assemble')

  assert.equal(by.take.kind,'recording')
  assert.equal(by.take.data.image,null,'A failed picture still sends the email')
  assert.equal(by.take.data.studio,origin+'/studio#w/p')
  assert.equal(by.take.data.url,origin+'/studio#w/p/review/take')
  assert.equal(by.blocked.kind,'recordingFailed')
  assert.equal(by.blocked.data.reason,'blocked')
  assert.equal(by.blocked.data.live,true)
  assert.equal(by.blocked.data.url,origin+'/studio#w/p')

  const {rows}=await db.query('SELECT id FROM jobs WHERE notified ORDER BY id')
  assert.deepEqual(rows.map(r=>r.id),['blocked','full','ready','stale','stopped','take'],
    'Stale results are marked, not mailed. Watched takes are never claimed.')
  await db.query(`UPDATE jobs SET state='failed',lease=NULL,expires=NULL WHERE id='running'`)
  assert.equal(await sweep(),1)
  assert.equal(sent.at(-1).data.job,'running')
})
