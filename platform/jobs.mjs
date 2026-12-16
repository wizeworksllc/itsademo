import { row,transaction } from './database.mjs'
import { createHash,randomUUID } from 'node:crypto'
import { matchesTake } from '../web/public/evidence.mjs'
export { forma as fixtureRevision } from './forma.mjs'

export const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
export const leaseMs=15000
export const maxMovie=16*1024*1024
const stages=['preparing','recording','rendering','uploading']
const terminal=['completed','cancelled','failed','interrupted']
const view='id,revision,target,device,state,scene,created::float8,updated::float8,expires::float8,runner,seconds,checksum'
export function requireThat(condition,code=400,message='Invalid request.') {
  if (!condition) throw Object.assign(Error(message),{status:code})
}

// Job ownership and publication are checked again at the database boundary.
export function queue(db,now=Date.now,media) {
  async function discard(ref) {
    const results=await Promise.allSettled(['movie','report'].map(async kind=>media.remove(ref,kind)))
    if (results.some(result=>result.status==='rejected')) return false
    await db.query('DELETE FROM recording_files WHERE id=$1',[ref.id])
    return true
  }
  async function expire() {
    // Execution may already have changed an external system. Never requeue.
    await db.query("UPDATE jobs SET state='interrupted',updated=$1,lease=NULL,expires=NULL WHERE expires<=$1",[now()])
  }
  async function get(workspace,id) {
    await expire()
    const job=await row(db,'SELECT '+view+' FROM jobs WHERE workspace=$1 AND id=$2',workspace,id)
    requireThat(job,404,'Recording unavailable.')
    return job
  }
  async function owner(client,agent,id,lease,lock=false) {
    const job=await row(client,'SELECT '+view+` FROM jobs WHERE workspace=$1 AND id=$2
      AND runner=$3 AND lease=$4 AND expires>$5`+(lock?' FOR UPDATE':''),
      agent.workspace,id,agent.id,typeof lease==='string'?lease:'',now())
    requireThat(job,409,'This runner no longer owns the recording.')
    return job
  }
  return {
    async cleanup() {
      await expire()
      const {rows}=await db.query(`SELECT f.id,f.workspace,f.job FROM recording_files f JOIN jobs j ON j.id=f.job
        WHERE f.backend=$1 AND j.media_id IS DISTINCT FROM f.id AND j.lease IS NULL`,[media.id])
      let failed=0
      for (const ref of rows) if (!await discard(ref)) failed++
      if (failed) console.warn('Incomplete recording uploads pending cleanup:',failed)
    },
    async publish(workspace,revision) {
      await db.query('INSERT INTO revisions(workspace,id,project,draft) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING',
        [workspace,revision.id,revision.project,JSON.stringify(revision.draft)])
    },
    async submit(user,input) {
      const {workspace,id:author,project,version}=user
      const {request,revision,target,device=null}=input
      requireThat(typeof request==='string' && /^[0-9a-f-]{36}$/.test(request) &&
        typeof revision==='string' && (target==='managed' && device===null ||
          target==='device' && typeof device==='string' && user.devices.includes(device)))
      const id=await transaction(db,async client=>{
        const current=await row(client,'SELECT version FROM projects WHERE workspace=$1 AND id=$2 FOR SHARE',workspace,project)
        requireThat(current,404,'Project unavailable.')
        requireThat(current.version===version,409,'The project changed. Review the new version first.')
        requireThat(await row(client,'SELECT 1 FROM revisions WHERE workspace=$1 AND id=$2',workspace,revision),404,'Unknown revision.')
        await client.query(`INSERT INTO jobs(id,workspace,author,request,revision,target,device,state,created,updated,project_id)
          VALUES($1,$2,$3,$4,$5,$6,$7,'queued',$8,$8,$9) ON CONFLICT(workspace,author,request) DO NOTHING`,
          [randomUUID(),workspace,author,request,revision,target,device,now(),project])
        const job=await row(client,`SELECT id,revision,target,device,project_id FROM jobs
          WHERE workspace=$1 AND author=$2 AND request=$3`,workspace,author,request)
        requireThat(job.project_id===project && job.revision===revision && job.target===target && job.device===device,409,'Request already used for another recording.')
        return job.id
      })
      return get(workspace,id)
    },
    async list(workspace,project=null) {
      await expire()
      return (await db.query('SELECT '+view+` FROM jobs WHERE workspace=$1 AND ($2::text IS NULL OR project_id=$2)
        ORDER BY ordinal DESC LIMIT 40`,[workspace,project])).rows
    },
    get,
    async inProject(workspace,project,id) {
      return !!await row(db,'SELECT 1 FROM jobs WHERE workspace=$1 AND project_id=$2 AND id=$3',workspace,project,id)
    },
    async cancel(user,id) {
      await expire()
      await db.query(`UPDATE jobs SET state=CASE WHEN state='queued' THEN 'cancelled' ELSE 'cancelling' END,updated=$1
        WHERE workspace=$2 AND id=$3 AND project_id=$4 AND (state='queued' OR lease IS NOT NULL)`,[now(),user.workspace,id,user.project])
      return get(user.workspace,id)
    },
    async claim(agent) {
      await expire()
      return transaction(db,async client=>{
        const {id,target}=agent
        const locked=await row(client,'SELECT pg_try_advisory_xact_lock(1,hashtext($1)) AS ok',id)
        if (!locked.ok || await row(client,'SELECT 1 FROM jobs WHERE runner=$1 AND lease IS NOT NULL',id)) return null
        // Only the two server-created preview agents can claim across workspaces.
        const lease=randomUUID(),at=now()
        const job=await row(client,`UPDATE jobs SET runner=$1,lease=$2,expires=$3,state='preparing',updated=$4
          WHERE id=(SELECT id FROM jobs WHERE ($5::boolean OR workspace=$6) AND target=$7 AND (device IS NULL OR device=$1)
            AND state='queued' ORDER BY ordinal LIMIT 1 FOR UPDATE SKIP LOCKED)
          RETURNING id,revision,target,device,workspace`,id,lease,at+leaseMs,at,agent.previewPool===true,agent.workspace??null,target)
        if (!job) return null
        const revision=await row(client,'SELECT project,draft FROM revisions WHERE workspace=$1 AND id=$2',job.workspace,job.revision)
        return {protocol:1,kind:'record',...job,lease,leaseMs,project:revision.project,draft:revision.draft}
      })
    },
    async progress(agent,id,lease,{state,scene=null}) {
      return transaction(db,async client=>{
        const job=await owner(client,agent,id,lease,true)
        if (job.state==='cancelling') {
          if (state!=='cancelled') return job
        } else {
          requireThat(state==='failed' || (stages.includes(state) && stages.indexOf(state)>=stages.indexOf(job.state)),409,'Invalid recording transition.')
        }
        if (scene!==null) {
          const {draft}=await row(client,'SELECT draft FROM revisions WHERE workspace=$1 AND id=$2',agent.workspace,job.revision)
          requireThat(Number.isInteger(scene) && scene>=(job.scene??0) && scene<draft.scenes.length)
        }
        const done=terminal.includes(state),at=now()
        const updated=await row(client,`UPDATE jobs SET state=$1,scene=coalesce($2,scene),updated=$3,lease=$4,expires=$5
          WHERE workspace=$6 AND id=$7 AND lease=$8 AND expires>$3 RETURNING `+view,
          state,scene,at,done?null:lease,done?null:at+leaseMs,agent.workspace,id,lease)
        requireThat(updated,409)
        return updated
      })
    },
    async finish(agent,id,lease,report,movie) {
      const job=await owner(db,agent,id,lease)
      requireThat(job.state==='uploading',409,'Recording is not accepting files.')
      const {draft}=await row(db,'SELECT draft FROM revisions WHERE workspace=$1 AND id=$2',agent.workspace,job.revision)
      const valid=await matchesTake(report,{draft},'start').catch(()=>false)
      requireThat(valid && report.status==='complete' && report.scenario.sha256===job.revision &&
        report.steps.every(step=>step.status==='done') &&
        movie.length>8 && movie.length<=maxMovie && movie.toString('ascii',4,8)==='ftyp' &&
        report.output?.bytes===movie.length && report.output.sha256===sha(movie) &&
        Number.isFinite(report.output.seconds) && report.output.seconds>0,422,'The video or report does not match the job.')
      const bytes=Buffer.from(JSON.stringify(report))
      requireThat(bytes.length<=256*1024,413)
      const ref={id:randomUUID(),workspace:agent.workspace,job:id}
      requireThat((await owner(db,agent,id,lease)).state==='uploading',409)
      await db.query(`INSERT INTO recording_files(id,workspace,job,backend,movie_bytes,report_bytes,report_sha)
        VALUES($1,$2,$3,$4,$5,$6,$7)`,[ref.id,ref.workspace,id,media.id,movie.length,bytes.length,sha(bytes)])
      try {
        await media.put(ref,'movie',movie)
        requireThat((await owner(db,agent,id,lease)).state==='uploading',409)
        await media.put(ref,'report',bytes)
      } catch (error) {
        await discard(ref)
        if (error.status===409) throw error
        requireThat(false,503,'Could not save the recording.')
      }
      // On an ambiguous connection failure leave the objects for reconciliation.
      // Only a confirmed lost lease permits immediate removal here.
      const completed=await row(db,`UPDATE jobs SET state='completed',updated=$1,media_id=$2,seconds=$3,checksum=$4,lease=NULL,expires=NULL
        WHERE workspace=$5 AND id=$6 AND runner=$7 AND lease=$8 AND expires>$1 AND state='uploading' RETURNING `+view,
        now(),ref.id,report.output.seconds,report.output.sha256,ref.workspace,id,agent.id,lease)
      if (!completed) await discard(ref)
      requireThat(completed,409,'The recording stopped before upload completed.')
      return completed
    },
    async artifact(workspace,id,type) {
      requireThat(['movie','report'].includes(type))
      const file=await row(db,`SELECT j.checksum,f.* FROM jobs j JOIN recording_files f
        ON f.id=j.media_id AND f.workspace=j.workspace AND f.job=j.id
        WHERE j.workspace=$1 AND j.id=$2 AND j.state='completed'`,workspace,id)
      requireThat(file,404,'File unavailable.')
      requireThat(file.backend===media.id,503,'This recording uses a different storage location.')
      const length=type==='movie'?file.movie_bytes:file.report_bytes
      const expected=type==='movie'?file.checksum:file.report_sha
      let bytes
      try {bytes=await media.get(file,type,length)}
      catch {requireThat(false,503,'Could not retrieve the recording file.')}
      requireThat(bytes.length===length && sha(bytes)===expected,503,'Recording file failed verification.')
      return bytes
    }
  }
}
