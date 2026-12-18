// Opt-in smoke test with a real CLI and the OS credential store. Use only
// a random loopback port, a disposable database and the built-in Forma demo.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdtemp,readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { fixture } from './fixtures.mjs'
import { start } from './dev.mjs'
import { devices } from './devices.mjs'
import { browserDevices,browserPulse } from './browser-devices.mjs'
import { fixtureRevision,queue,sha } from './jobs.mjs'

const isolated=await fixture()
const folder=await mkdtemp('./platform/.local/device-')
const server=await start({database:isolated.config,folder,port:0,workers:false})
const {origin}=server
const protectedPath=process.platform==='win32'&&process.env.LOCALAPPDATA?
  join(process.env.LOCALAPPDATA,'ItsaDemo','devices','preview-'+sha(origin).slice(0,24)+'.bin'):null
const links=devices(isolated.db)
const jobs=queue(isolated.db)
const user={id:randomUUID(),workspace:randomUUID(),project:randomUUID(),version:1}
const children=new Set()
function cli(...args) {
  const child=spawn(process.execPath,['bin/itsademo.js',...(args[0]==='browser'?args:['device',...args])],{windowsHide:true,
    env:{...process.env,ITSADEMO_PREVIEW_ORIGIN:origin}})
  children.add(child)
  let output=''
  child.stdout.on('data',chunk=>{output+=chunk})
  child.stderr.on('data',chunk=>{output+=chunk})
  const done=new Promise(resolve=>child.once('close',code=>{children.delete(child);resolve(code)}))
  return {child,output:()=>output,done}
}
async function wait(check) {
  for (let i=0;i<200;i++) {
    const result=await check()
    if (result) return result
    await sleep(100)
  }
  throw Error('Timed out waiting for the CLI.')
}
let paired=false
try {
  const {db}=isolated
  await db.query('INSERT INTO "user"(id,name,email,"emailVerified") VALUES($1,$2,$3,true)',[user.id,'Tester','qa@example.com'])
  await db.query('INSERT INTO workspaces VALUES($1,$2)',[user.workspace,'QA workspace'])
  await db.query('INSERT INTO members(workspace,user_id,role) VALUES($1,$2,$3)',[user.workspace,user.id,'owner'])
  await db.query('INSERT INTO projects(id,workspace,name,example) VALUES($1,$2,$3,$4)',[user.project,user.workspace,'QA project','Demo'])
  const pair=cli('pair','QA laptop')
  const [,code]=await wait(()=>pair.output().match(/Enter ([A-Z]{5}-[A-Z]{5}) /))
  const link=await links.review(user,code)
  await links.decide(user,link.id,true,true)
  await wait(()=>pair.output().includes('Type yes'))
  pair.child.stdin.end('yes\n')
  assert.equal(await pair.done,0,pair.output().split('\n').filter(x=>x.trim()).at(-1).replace(/[0-9a-f]{64}/g,'[redacted]'))
  paired=true
  if(protectedPath){
    const bytes=await readFile(protectedPath).catch(e=>{if(e.code!=='ENOENT')throw e})
    if(bytes){
      for(const enc of ['utf8','utf16le'])assert.ok(!bytes.toString(enc).includes('"token"'))
      console.log('Windows protected the temporary pairing outside Credential Manager.')
    }
  }
  const status=cli('status')
  assert.equal(await status.done,0)
  assert.match(status.output(),/Paired as QA laptop/)
  const key=sha(randomUUID()),project=randomUUID()
  const {id}=await browserDevices(db,user,'pair',{name:'Office browser',hash:sha(key)})
  await db.query(`INSERT INTO projects(id,workspace,name,example,draft) VALUES($1,$2,'Walkthrough','','{}')`,[project,user.workspace])
  const list=cli('browser','list')
  assert.equal(await list.done,0)
  assert.ok(list.output().includes(id)&&list.output().includes(project+'@1'))
  const request=cli('browser','request',id,project+'@1')
  assert.equal(await request.done,0)
  assert.match(request.output(),/only after approval/)
  assert.deepEqual(await browserPulse(db,key),{pending:true})
  assert.equal((await db.query('SELECT id FROM jobs')).rowCount,0)
  assert.ok(![list,request].some(proc=>/[a-f0-9]{64}/.test(proc.output())))
  console.log('The paired CLI discovered the browser and requested approval without starting a recording.')
  const run=cli('run')
  await wait(async()=>(await links.list(user.workspace))[0]?.online)
  const revision=fixtureRevision(origin)
  await jobs.publish(user.workspace,revision)
  const job=await jobs.submit(user,{revision:revision.id,request:randomUUID(),target:'device',device:link.id})
  await wait(async()=>(await jobs.get(user.workspace,job.id)).state==='recording')
  await links.revoke(user.workspace,link.id)
  await wait(()=>!children.has(run.child))
  assert.equal(await run.done,1)
  assert.match(run.output(),/no longer authorized/)
  assert.equal((await jobs.get(user.workspace,job.id)).state,'interrupted')
  assert.ok(![pair,status,run].some(proc=>/[a-f0-9]{64}/.test(proc.output())))
  console.log('CLI pairing persisted across processes and revocation interrupted the active recording.')
} finally {
  for (const child of children) child.kill()
  try {
    if (paired) {
      assert.equal(await cli('unpair').done,0)
      const check=cli('status')
      assert.equal(await check.done,0)
      assert.match(check.output(),/not paired/)
      if(protectedPath)await assert.rejects(readFile(protectedPath),{code:'ENOENT'})
      console.log('Disposable credential removed.')
    }
  } finally {
    await server.close()
    await isolated.close()
  }
}
