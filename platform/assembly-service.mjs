import { randomUUID } from 'node:crypto'
import { row,transaction } from './database.mjs'
import { requireThat,sha } from './jobs.mjs'
import { brandOf } from '../web/public/cut-plan.mjs'
import { normalize } from './render-plan.mjs'
import { renderBroker } from './render-broker.mjs'
import { validatePlan } from '../web/public/mask-plan.mjs'

export function assemblyService(db,jobs,brands) {
  const metadata=new Map()
  const broker=renderBroker(jobs,brands,checked)
  async function recordings(user) {
    const {rows}=await db.query(`SELECT id,revision,checksum,updated::float8,seconds,share_id IS NOT NULL AS shared FROM jobs
      WHERE workspace=$1 AND project_id=$2 AND state='completed' AND assembly IS NULL ORDER BY ordinal DESC`,
      [user.workspace,user.project])
    return new Map(rows.map(record=>[sha(record.id),record]))
  }
  async function library(user) {
    const cut=await row(db,'SELECT version,plan FROM project_cuts WHERE workspace=$1 AND project=$2',user.workspace,user.project)
    const sources=await recordings(user)
    const {rows:exports}=await db.query(`SELECT id,checksum,updated::float8,seconds,share_id IS NOT NULL AS shared FROM jobs
      WHERE workspace=$1 AND project_id=$2 AND state='completed' AND assembly IS NOT NULL ORDER BY ordinal DESC`,
      [user.workspace,user.project])
    return {version:cut?.version??0,plan:cut?.plan??{clips:[]},
      exports,sources:Array.from(sources,([take,record])=>({take,...record}))}
  }
  function source(sources,take,checksum) {
    const record=sources.get(take)
    requireThat(record && record.checksum===checksum,404,'Source recording unavailable in this project.')
    return record
  }
  async function inspect(user,take,record,signal) {
    let details=metadata.get(record.id)
    if (!details) {
      details=await broker.run('probe',user,{selected:new Map([[take,record]])},signal)
      if (metadata.size>=128) metadata.delete(metadata.keys().next().value)
      metadata.set(record.id,details)
    }
    return details
  }
  async function info(user,{take,checksum},signal) {
    const record=source(await recordings(user),take,checksum)
    const report=JSON.parse(await jobs.report(user.workspace,record.id))
    const {draft}=await row(db,'SELECT draft FROM revisions WHERE workspace=$1 AND id=$2',user.workspace,record.revision)
    const details=await inspect(user,take,record,signal)
    return {report,draft,details:{...details,sha256:checksum,finishedAt:report.finishedAt}}
  }
  async function maskSource(user,{id,checksum}) {
    requireThat(typeof id==='string' && typeof checksum==='string')
    const record=await row(db,`SELECT id,checksum FROM jobs WHERE workspace=$1 AND project_id=$2
      AND id=$3 AND checksum=$4 AND state='completed'`,user.workspace,user.project,id,checksum)
    requireThat(record,404,'Video unavailable in this project. Reopen Review.')
    return record
  }
  async function maskInfo(user,body,signal) {
    const record=await maskSource(user,body)
    const report=JSON.parse(await jobs.report(user.workspace,record.id))
    const details=await inspect(user,sha(record.id),record,signal)
    return {...details,sha256:record.checksum,finishedAt:report.finishedAt}
  }
  async function mask(user,body,res,signal) {
    let masks
    try {masks=validatePlan(body.plan)} catch (error) {requireThat(false,422,error.message)}
    const record=await maskSource(user,body)
    requireThat(masks.sha256===record.checksum,409,'The mask plan belongs to a different video.')
    const take=sha(record.id)
    const info=await inspect(user,take,record,signal)
    requireThat(['width','height','frames'].every(k=>info[k]===masks[k]),422,'Mask dimensions or frame count changed.')
    await broker.run('mask',user,{selected:new Map([[take,record]]),masks},signal,res)
  }
  async function checked(user,input,draft=false) {
    let plan
    try {plan=normalize(input,draft)} catch (error) {requireThat(false,422,error.message)}
    const sources=await recordings(user),selected=new Map()
    for (const clip of plan.clips) {
      if (clip.card) continue
      selected.set(clip.take,source(sources,clip.take,clip.sha256))
    }
    const style=brandOf(plan.clips)
    if (style) await brands.lookup(user.workspace,style)
    return {plan,selected}
  }
  async function save(user,body) {
    const {plan,selected}=await checked(user,body.plan,true)
    return withSources(user,selected,client=>saveCut(client,user,body.version,plan))
  }
  // Validation can involve storage and remote workers. Serialize only the
  // final source check and write with moving a take to trash.
  async function withSources(user,selected,write) {
    return transaction(db,async client=>{
      const {workspace,project}=user
      await client.query('SELECT id FROM projects WHERE workspace=$1 AND id=$2 FOR UPDATE',[workspace,project])
      const ids=Array.from(selected.values(),record=>record.id)
      const found=await client.query(`SELECT id FROM jobs WHERE workspace=$1 AND project_id=$2
        AND id=ANY($3::text[]) AND state='completed' AND assembly IS NULL`,[workspace,project,ids])
      requireThat(found.rowCount===ids.length,409,'A recording moved to trash. Restore it before continuing.')
      return write(client)
    })
  }
  async function saveCut(client,user,version,plan) {
    const {workspace,project}=user
    requireThat(Number.isSafeInteger(version) && version>=0)
    const json=JSON.stringify(plan)
    const updated=version===0?
      await row(client,`INSERT INTO project_cuts(workspace,project,version,plan) VALUES($1,$2,1,$3)
        ON CONFLICT DO NOTHING RETURNING version`,workspace,project,json):
      await row(client,`UPDATE project_cuts SET version=version+1,plan=$1
        WHERE workspace=$2 AND project=$3 AND version=$4 RETURNING version`,json,workspace,project,version)
    requireThat(updated,409,'Another tab changed this assembly. Reload before editing further.')
    return updated
  }
  async function create(user,{request,version}) {
    requireThat(typeof request==='string' && /^[a-f0-9-]{36}$/.test(request) && Number.isInteger(version))
    const {workspace,project}=user
    const saved=await row(db,'SELECT plan FROM project_cuts WHERE workspace=$1 AND project=$2 AND version=$3',workspace,project,version)
    requireThat(saved,409,'Reload the current assembly before exporting.')
    const cut=await checked(user,saved.plan)
    return withSources(user,cut.selected,client=>enqueue(client,user,request,cut))
  }
  async function enqueue(client,user,request,cut) {
    const {workspace,project}=user
    const id=randomUUID(),now=Date.now()
    const inserted=await row(client,`INSERT INTO jobs(id,workspace,author,request,revision,target,state,created,updated,project_id,assembly)
      VALUES($1,$2,$3,$4,$5,'managed','queued',$6,$6,$7,$8)
      ON CONFLICT(workspace,author,request) DO NOTHING RETURNING id`,id,workspace,user.id,request,
      cut.selected.values().next().value.revision,now,project,JSON.stringify(cut.plan))
    if (inserted) {
      await jobs.requireSpace(client,workspace)
      return {id}
    }
    const existing=await row(client,`SELECT id,assembly FROM jobs WHERE workspace=$1 AND project_id=$2 AND author=$3 AND request=$4`,
      workspace,project,user.id,request)
    requireThat(existing && JSON.stringify(existing.assembly)===JSON.stringify(cut.plan),409)
    return {id:existing.id}
  }
  return {library,save,create,info,maskInfo,mask,worker:broker.handle,close:broker.close,
    async preview(user,body,res,signal) {
      await broker.run('preview',user,await checked(user,body),signal,res)
    }
  }
}
