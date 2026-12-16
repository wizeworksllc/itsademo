// Opt-in smoke test with a real CLI and the OS credential store. Use only
// a random loopback port, a disposable database and the built-in Forma demo.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdtemp } from 'node:fs/promises'
import { setTimeout as sleep } from 'node:timers/promises'
import { fixture } from './fixtures.mjs'
import { start } from './dev.mjs'
import { devices } from './devices.mjs'
import { fixtureRevision,queue } from './jobs.mjs'

const isolated=await fixture()
const folder=await mkdtemp('./platform/.local/device-')
const server=await start({database:isolated.config,folder,port:0,workers:false})
const {origin}=server
const links=devices(isolated.db)
const jobs=queue(isolated.db)
const user={id:randomUUID(),workspace:randomUUID(),project:randomUUID(),version:1}
const children=new Set()
function cli(...args) {
  const child=spawn(process.execPath,['bin/itsademo.js','device',...args],{windowsHide:true,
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
  await links.decide(user,link.id,true)
  await wait(()=>pair.output().includes('Type yes'))
  pair.child.stdin.end('yes\n')
  assert.equal(await pair.done,0)
  paired=true
  const status=cli('status')
  assert.equal(await status.done,0)
  assert.match(status.output(),/Paired as QA laptop/)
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
      console.log('Disposable credential removed.')
    }
  } finally {
    await server.close()
    await isolated.close()
  }
}
