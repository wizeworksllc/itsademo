import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID,scryptSync } from 'node:crypto'
import { fixture } from './fixtures.mjs'
import { mkdtemp,readFile,readdir,rm } from 'node:fs/promises'
import { inspect } from 'node:util'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { start } from './dev.mjs'
import { providers } from './mail.mjs'

test('signup and reset persist only salted scrypt hashes',async t=>{
  const isolated=await fixture()
  const folder=await mkdtemp(join(tmpdir(),'itsademo-passwords-'))
  const server=await start({database:isolated.config,folder,port:0,workers:false})
  t.after(async()=>{
    await server.close()
    await isolated.close()
    await rm(folder,{recursive:true,force:true,maxRetries:3})
  })
  const password=randomUUID(),replacement=randomUUID()
  // Keep assertions boolean so failures never print a password, hash or link.
  const containsSecret=value=>value.includes(password) || value.includes(replacement)
  let logged=false
  for (const method of ['debug','info','log','warn','error']) {
    t.mock.method(console,method,(...args)=>{logged ||= containsSecret(inspect(args))})
  }
  async function post(path,body) {
    const res=await fetch(server.origin+'/api/auth/'+path,{method:'POST',
      headers:{origin:server.origin,'Content-Type':'application/json'},body:JSON.stringify(body)})
    assert.ok(!containsSecret(await res.text()) && !containsSecret(JSON.stringify([...res.headers])),
      'Password appeared in an auth response')
    return res.status
  }
  async function verifyStored(email,input) {
    const [row]=(await isolated.db.query('SELECT a.password FROM account a JOIN "user" u ON a."userId"=u.id WHERE a."providerId"=$1 AND u.email=$2',
      ['credential',email])).rows
    assert.ok(/^[a-f0-9]{32}:[a-f0-9]{128}$/.test(row?.password),'Unexpected password storage format')
    const [salt,key]=row.password.split(':')
    // Independently check the installed Better Auth scrypt parameters.
    const derived=scryptSync(input,salt,64,{N:16384,r:16,p:1,maxmem:64*1024*1024})
    assert.ok(derived.toString('hex')===key,'Stored value is not the expected scrypt hash')
    return salt
  }
  const email='owner@example.com',other='other@example.com'
  for (const address of [email,other]) {
    assert.equal(await post('sign-up/email',{email:address,name:'Test',password}),200)
  }
  const salt=await verifyStored(email,password)
  assert.ok(await verifyStored(other,password)!==salt,'Two accounts shared a salt')
  const mail=join(folder,'mail')
  async function link(kind) {
    for (const file of await readdir(mail)) {
      const text=await readFile(join(mail,file),'utf8')
      if (file.startsWith(kind+'-') && text.startsWith('To: '+email+'\n'))
        return new URLSearchParams(text.split('#')[1].split('\n')[0]).get(kind)
    }
    assert.fail('Missing test message')
  }
  assert.equal(await post('verify-email',{token:await link('verify')}),200)
  assert.ok((await readdir(mail)).some(file=>file.startsWith('welcome-') && file.endsWith('.html')),'Missing welcome email')
  assert.equal(await post('sign-in/email',{email,password}),200)
  assert.equal(await post('request-password-reset',{email}),200)
  assert.equal(await post('reset-password',{token:await link('reset'),newPassword:replacement}),200)
  assert.ok(await verifyStored(email,replacement)!==salt,'Reset reused the old salt')
  assert.equal(await post('sign-in/email',{email,password}),401)
  assert.equal(await post('sign-in/email',{email,password:replacement}),200)
  assert.ok(!logged,'Password appeared in server logs')
  for (const table of ['user','account','session','verification','rateLimit']) {
    const {rows}=await isolated.db.query('SELECT * FROM "'+table+'"')
    assert.ok(!containsSecret(JSON.stringify(rows)),'Password appeared in an authentication table')
  }
  for (const entry of await readdir(folder,{recursive:true,withFileTypes:true})) {
    if (!entry.isFile()) continue
    assert.ok(!containsSecret(await readFile(join(entry.parentPath,entry.name))),
      'Password appeared in a preview file')
  }
})

test('Better Auth sessions, project revisions and workspace isolation survive restart',async t=>{
  const isolated=await fixture()
  const folder=await mkdtemp(join(tmpdir(),'itsademo-accounts-'))
  const messages=[]
  const authOptions={send:async message=>messages.push(message)}
  let server=await start({database:isolated.config,folder,port:0,workers:false,authOptions})
  const {origin}=server
  t.after(async()=>{
    await server.close()
    await isolated.close()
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
    const email=name+'@example.com'
    const created=await request('/api/auth/sign-up/email','',{},{name,email,password})
    assert.equal(created.status,200)
    assert.equal(created.headers.get('set-cookie'),null)
    assert.equal(messages.at(-1).to,email)
    const token=messages.at(-1).text.match(/#verify=(\S+)/)[1]
    assert.equal((await request('/api/auth/verify-email','',{},{token})).status,200)
    const res=await request('/api/auth/sign-in/email','',{},{email,password})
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
  const [a,parallel,b]=await Promise.all([home(one),home(one),home(two)])
  assert.equal(a.spaces.length,1)
  assert.equal(parallel.active.id,a.active.id)
  assert.equal(parallel.selected.id,a.selected.id)
  assert.notEqual(a.active.id,b.active.id)
  assert.equal((await request('/v1/dev-session',one,a)).status,404)
  assert.equal((await request('/v1/workspace',two,a)).status,404)
  assert.equal((await request('/v1/workspace',two,{active:b.active,selected:a.selected})).status,404)
  const edit={name:'Onboarding',example:'First launch',version:a.selected.version}
  assert.equal((await request('/v1/projects/update',two,a,edit)).status,404)
  const saves=await Promise.all([1,2].map(()=>request('/v1/projects/update',one,a,edit)))
  assert.deepEqual(saves.map(r=>r.status).sort(),[200,409])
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
  const studio=async(cookie,scope)=>request('/v1/projects/open',cookie,scope)
  const update=draft=>request('/v1/projects/update',one,other,{draft,version:other.selected.version})
  const legacy=await fetch(origin+'/studio',{redirect:'manual'})
  assert.equal(legacy.status,302)
  assert.equal(legacy.headers.get('location'),'/workspace')
  for(const path of ['/workspace','/workspace/tools']){
    const signedOut=await fetch(origin+path,{redirect:'manual'})
    assert.equal(signedOut.status,303)
    assert.equal(signedOut.headers.get('location'),'/?workspace')
  }
  assert.deepEqual(await (await fetch(origin+'/auth-session')).json(),{signedIn:false})
  assert.deepEqual(await (await fetch(origin+'/auth-session',{headers:{cookie:one}})).json(),{signedIn:true})
  assert.equal((await studio(two,other)).status,404)
  assert.equal((await request('/v1/projects/version',two,other)).status,404)
  const {draft}=await (await studio(one,other)).json()
  assert.equal(draft.scenes[1].steps[2].input,edit.example)
  assert.equal((await update({...draft,url:'https://user:example@example.com/'})).status,400)
  assert.equal((await update({...draft,brand:{}})).status,400)
  assert.equal((await update({...draft,scenes:[]})).status,400)
  assert.equal((await request('/v1/projects/update',two,other,{draft,version:1})).status,404)
  draft.url=''
  draft.scenes[0].name=''
  draft.scenes[0].line='Incomplete draft'
  draft.captions=true
  const stored=await (await update(draft)).json()
  assert.equal(stored.recordable,false)
  assert.equal((await update(draft)).status,409)
  assert.equal((await request('/v1/projects/update',one,other,{...edit,version:stored.version})).status,409)
  assert.equal((await home(one,other)).revision,null)
  assert.equal((await request('/v1/jobs',one,other,{...task,revision:null,request:randomUUID()})).status,409)
  assert.equal((await request('/v1/workspace',one,a,{},'https://foreign.invalid')).status,403)
  await server.close()
  server=await start({database:isolated.config,folder,port:Number(new URL(origin).port),workers:false,authOptions})
  const again=await home(one)
  assert.deepEqual((await (await studio(one,other)).json()).draft,draft)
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

test('email confirmation, recovery, session revocation and Google redirect',async t=>{
  const isolated=await fixture()
  const folder=await mkdtemp(join(tmpdir(),'itsademo-recovery-'))
  const messages=[]
  assert.throws(()=>providers({RESEND_API_KEY:'partial'}))
  assert.throws(()=>providers({GOOGLE_CLIENT_ID:'partial'}))
  const google={clientId:'example.apps.googleusercontent.com',clientSecret:randomUUID()}
  const server=await start({database:isolated.config,folder,port:0,workers:false,authOptions:{google,send:async m=>messages.push(m)}})
  const {origin}=server
  t.after(async()=>{
    await server.close()
    await isolated.close()
    await rm(folder,{recursive:true,force:true,maxRetries:3})
  })
  const auth=(path,data={})=>fetch(origin+'/api/auth/'+path,{method:'POST',
    headers:{origin,'Content-Type':'application/json'},body:JSON.stringify(data)})
  assert.deepEqual(await (await fetch(origin+'/auth-settings')).json(),{google:true,localMail:false,mcp:origin+'/mcp'})
  const redirect=await auth('sign-in/social',{provider:'other',callbackURL:'https://foreign.invalid',scopes:['extra']})
  assert.equal(redirect.status,200)
  const url=new URL((await redirect.json()).url)
  assert.equal(url.origin,'https://accounts.google.com')
  assert.equal(url.searchParams.get('redirect_uri'),origin+'/api/auth/callback/google')
  assert.ok(url.searchParams.get('code_challenge'))
  assert.ok(!url.href.includes(google.clientSecret) && !url.href.includes('extra'))
  const state=url.searchParams.get('state')
  assert.ok(state)
  const denial=await fetch(origin+'/api/auth/callback/google?error=access_denied&state='+encodeURIComponent(state),
    {redirect:'manual',headers:{cookie:redirect.headers.get('set-cookie').split(';')[0]}})
  assert.equal(new URL(denial.headers.get('location')).pathname,'/auth-error')
  const email='owner@example.com',password=randomUUID()
  await auth('sign-up/email',{name:'Owner',email,password})
  const blocked=await auth('sign-in/email',{email,password})
  assert.equal((await blocked.json()).code,'EMAIL_NOT_VERIFIED')
  assert.equal((await auth('send-verification-email',{email})).status,200)
  assert.equal(messages.length,2)
  const token=messages.at(-1).text.match(/#verify=(\S+)/)[1]
  assert.equal((await auth('verify-email',{token:'invalid'})).ok,false)
  assert.equal((await auth('verify-email',{token})).status,200)
  assert.equal(messages.length,3)
  assert.equal(messages.at(-1).to,email)
  assert.match(messages.at(-1).subject,/^Welcome to ItsaDemo!/)
  const loggedIn=await auth('sign-in/email',{email,password})
  const cookie=loggedIn.headers.get('set-cookie').split(';')[0]
  const home=()=>fetch(origin+'/v1/workspace',{method:'POST',headers:{origin,cookie,
    'X-Itsademo':'preview','Content-Type':'application/json'},body:'{}'})
  assert.equal((await home()).status,200)
  const unknown=await auth('request-password-reset',{email:'unknown@example.com'})
  assert.equal(messages.length,3)
  const recovery=await auth('request-password-reset',{email})
  assert.deepEqual(await recovery.json(),await unknown.json())
  const reset=messages.at(-1).text.match(/#reset=(\S+)/)[1]
  const change={token:reset,newPassword:randomUUID()}
  assert.ok(!(await auth('reset-password',{token:reset,newPassword:'short'})).ok)
  assert.ok((await auth('reset-password',change)).ok)
  assert.equal((await home()).status,401)
  assert.ok(!(await auth('reset-password',change)).ok)
  assert.ok((await auth('sign-in/email',{email,password:change.newPassword})).ok)
})

test('configured mail sends only the intended recipient and message to Resend',async t=>{
  const key=randomUUID(),from='preview@example.com'
  const {send}=providers({RESEND_API_KEY:key,ITSADEMO_MAIL_FROM:from})
  const fetchMock=t.mock.method(globalThis,'fetch',async()=>Response.json({id:'test'}))
  const message={to:'owner@example.com',subject:'Confirm email',text:'Local test'}
  await send(message)
  assert.equal(fetchMock.mock.callCount(),1)
  const [endpoint,init]=fetchMock.mock.calls[0].arguments
  assert.equal(endpoint,'https://api.resend.com/emails')
  assert.equal(init.method,'POST')
  assert.equal(init.redirect,'error')
  assert.equal(init.headers.Authorization,'Bearer '+key)
  assert.deepEqual(JSON.parse(init.body),{...message,from,to:[message.to]})
  fetchMock.mock.mockImplementation(async()=>new Response(null,{status:403}))
  await assert.rejects(send(message),/Mail delivery failed/)
})
