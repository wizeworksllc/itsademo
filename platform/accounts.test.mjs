import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtemp,rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { start } from './dev.mjs'
import { queue,fixtureRevision } from './jobs.mjs'

test('Better Auth sessions, project revisions and workspace isolation survive restart',async t=>{
  const folder=await mkdtemp(join(tmpdir(),'itsademo-accounts-'))
  let server=await start({folder,port:0,workers:false})
  const {origin}=server
  t.after(async()=>{
    await server.close()
    await rm(folder,{recursive:true,force:true,maxRetries:3})
  })
  async function request(path,cookie='',scope={},body={},site=origin) {
    const headers={'Content-Type':'application/json',origin:site,'X-Itsademo':'preview',cookie}
    if (scope.active) headers['X-Workspace']=scope.active.id
    if (scope.selected) headers['X-Project']=scope.selected.id
    return fetch(origin+path,{method:'POST',headers,body:JSON.stringify(body)})
  }
  const password=randomUUID()
  async function signup(name) {
    const res=await request('/api/auth/sign-up/email','',{},{name,email:name+'@example.com',password})
    assert.equal(res.status,200)
    const cookie=res.headers.get('set-cookie')
    assert.match(cookie,/HttpOnly/i)
    return cookie.split(';')[0]
  }
  const home=async(cookie,scope)=> {
    const res=await request('/v1/workspace',cookie,scope)
    assert.equal(res.status,200)
    return res.json()
  }
  assert.equal((await request('/v1/workspace')).status,401)
  assert.equal((await request('/api/auth/sign-up/email','',{}, {},'https://foreign.invalid')).status,403)
  const one=await signup('first'),two=await signup('second')
  const a=await home(one),b=await home(two)
  assert.notEqual(a.active.id,b.active.id)
  assert.equal((await request('/v1/dev-session',one,a)).status,404)
  assert.equal((await request('/v1/workspace',two,a)).status,404)
  assert.equal((await request('/v1/workspace',two,{active:b.active,selected:a.selected})).status,404)
  const edit={name:'Onboarding',example:'First launch',version:a.selected.version}
  assert.equal((await request('/v1/projects/update',two,a,edit)).status,404)
  assert.equal((await request('/v1/projects/update',one,a,edit)).status,200)
  assert.equal((await request('/v1/projects/update',one,a,edit)).status,409)
  const next=await home(one)
  assert.notEqual(next.revision,a.revision)
  const task={request:randomUUID(),target:'managed',revision:a.revision}
  assert.equal((await request('/v1/jobs',one,a,task)).status,409)
  task.revision=next.revision
  const created=await request('/v1/jobs',one,next,task)
  assert.equal(created.status,202)
  const {id}=await created.json()
  const path='/v1/jobs/'+id+'/'
  for (const action of ['status','cancel','movie','report']) {
    assert.equal((await request(path+action,two,b)).status,404)
    assert.equal((await request(path+action,two,a)).status,404)
  }
  assert.equal((await home(two)).jobs.length,0)
  const space=await (await request('/v1/workspaces/create',one,next,{name:'Second workspace'})).json()
  const another=await home(one,{active:{id:space.workspace}})
  assert.equal(another.jobs.length,0)
  assert.equal((await request(path+'status',one,another)).status,404)
  assert.equal((await request('/v1/workspace',two,another)).status,404)
  const res=await request('/v1/projects/create',one,next,edit)
  const other=await home(one,{active:a.active,selected:{id:(await res.json()).project}})
  assert.equal(other.jobs.length,0)
  assert.equal((await request(path+'status',one,other)).status,404)
  assert.equal((await request('/v1/jobs',one,other,task)).status,409)
  assert.equal((await request('/v1/workspace',one,a,{},'https://foreign.invalid')).status,403)
  await server.close()
  server=await start({folder,port:Number(new URL(origin).port),workers:false})
  const again=await home(one)
  assert.equal(again.jobs[0].id,id)
  assert.equal(again.jobs[0].state,'queued')
  assert.equal(again.selected.example,edit.example)
  assert.equal(again.spaces.length,2)
  assert.equal(again.projects.length,2)
  assert.equal((await request('/api/auth/sign-out',one)).status,200)
  assert.equal((await request('/v1/workspace',one)).status,401)
  assert.equal((await request('/v1/workspace',two)).status,200)
  const wrong=await request('/api/auth/sign-in/email','',{},{email:'first@example.com',password:randomUUID()})
  assert.equal(wrong.status,401)
})

test('shared preview agents skip legacy anonymous jobs and route the claimed workspace',()=>{
  const jobs=queue(':memory:')
  try {
    const revision=fixtureRevision('http://127.0.0.1:4175')
    const agent={id:'managed-1',target:'managed'}
    for (const workspace of ['sandbox',randomUUID(),randomUUID()]) {
      jobs.publish(workspace,revision)
      jobs.submit({workspace,id:'test',project:workspace==='sandbox'?null:randomUUID()},
        {request:randomUUID(),revision:revision.id,target:agent.target})
    }
    const first=jobs.nextWorkspace(agent)
    assert.notEqual(first,'sandbox')
    const job=jobs.claim({...agent,workspace:first})
    assert.equal(jobs.nextWorkspace(agent),null)
    jobs.progress({...agent,workspace:first},job.id,job.lease,{state:'failed'})
    const second=jobs.nextWorkspace(agent)
    assert.notEqual(second,first)
    assert.throws(()=>jobs.progress({...agent,workspace:second},job.id,job.lease,{state:'failed'}),{status:409})
    assert.equal(jobs.list('sandbox')[0].state,'queued')
  } finally {jobs.close()}
})
