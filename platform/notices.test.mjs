import test from 'node:test'
import assert from 'node:assert/strict'
import { fixture } from './fixtures.mjs'
import { exportNotices } from './notices.mjs'

const origin='https://studio.example'
const now=Date.UTC(2026,11,16,18,0)

test('each finished or stopped export emails its author once',async t=>{
  const {db}=await fixture(t)
  await db.query(`INSERT INTO "user"(id,name,email,"emailVerified") VALUES('author','Sam Rivera','sam@example.com',true);
    INSERT INTO workspaces VALUES ('w','Studio');
    INSERT INTO members(workspace,user_id,role) VALUES('w','author','owner');
    INSERT INTO projects(id,workspace,name,example) VALUES ('p','w','Onboarding walkthrough','Demo');
    INSERT INTO revisions(workspace,id,project,draft) VALUES ('w','r','p','{}')`)
  async function job(id,state,{assembly='{}',updated=now-60000,media=null,seconds=null,full=false}={}) {
    // A completed job must point at its published file, so publish it after.
    await db.query(`INSERT INTO jobs(id,workspace,project_id,author,request,revision,target,state,created,updated,seconds,assembly,media_full)
      VALUES($1,'w','p','author',$1,'r','managed',$2,$3,$3,$4,$5,$6)`,[id,media?'uploading':state,updated,seconds,assembly,full])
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
  await job('running','rendering')
  await job('stale','completed',{media:'m3',seconds:5,updated:now-2*24*60*60*1000})

  const sent=[]
  const sweep=exportNotices(db,async(kind,to,data)=>{sent.push({kind,to,data})},origin,()=>now)
  assert.equal(await sweep(),4)
  assert.equal(await sweep(),0,'A second sweep must not send again')

  const by=Object.fromEntries(sent.map(m=>[m.data.job??'ready',m]))
  assert.deepEqual(sent.map(m=>m.to),['sam@example.com','sam@example.com','sam@example.com'])
  assert.equal(by.ready.kind,'ready')
  assert.deepEqual({...by.ready.data},{name:'Sam Rivera',project:'Onboarding walkthrough',finished:now-60000,
    seconds:134,url:origin+'/studio#w/p/review/ready'})
  assert.equal(by.full.kind,'failed')
  assert.equal(by.full.data.reason,'storage')
  assert.equal(by.full.data.retry,origin+'/')
  assert.equal(by.stopped.data.reason,'interrupted')
  assert.equal(by.stopped.data.retry,origin+'/studio#w/p/assemble')

  const {rows}=await db.query('SELECT id FROM jobs WHERE notified ORDER BY id')
  assert.deepEqual(rows.map(r=>r.id),['full','ready','stale','stopped'],'Stale results are marked, not mailed')
  await db.query(`UPDATE jobs SET state='failed',lease=NULL,expires=NULL WHERE id='running'`)
  assert.equal(await sweep(),1)
  assert.equal(sent.at(-1).data.job,'running')
})
