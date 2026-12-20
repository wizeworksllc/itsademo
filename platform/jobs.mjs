import { row,transaction } from './database.mjs'
import { createHash,randomUUID } from 'node:crypto'
import { recordingOptions,stepsComplete } from './custom.mjs'
import { matchesTake,checkReport,tabTiming } from '../web/public/evidence.mjs'
import { cuts } from '../web/public/cut-plan.mjs'
export { forma as fixtureRevision } from './forma.mjs'

export const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
export const leaseMs=15000
const recordingLimit=5
const queueTimeout=30000
const freeWorkspace=`NOT EXISTS (SELECT 1 FROM jobs busy WHERE busy.workspace=j.workspace
  AND busy.target='managed' AND busy.assembly IS NULL AND busy.lease IS NOT NULL)`
const dayMs=24*60*60*1000

export function cloudStartLimit(value) {
  if (value===undefined) return null
  if (!['number','string'].includes(typeof value) || !/^[1-9]\d{0,5}$/.test(String(value)))
    throw Error('ITSADEMO_CLOUD_STARTS_24H must be a positive whole number up to 999999.')
  return Number(value)
}
export const maxMovie=1024**3
export function storageLimit(value) {
  if (value===undefined) return null
  if (!['string','number'].includes(typeof value) || !/^[1-9]\d*$/.test(String(value)) || !Number.isSafeInteger(Number(value)))
    throw Error('ITSADEMO_WORKSPACE_MEDIA_BYTES must be a positive whole number of bytes.')
  return Number(value)
}
export const blockSize=2*1024**2
const count=file=>Math.ceil(file.movie_bytes/file.block_size)
const size=(file,index)=>Math.min(file.block_size,file.movie_bytes-index*file.block_size)
async function stored(operation) {
  try {return await operation()}
  catch {requireThat(false,503,'Recording storage unavailable.')}
}
const stages=['awaiting','preparing','recording','rendering','uploading']
const terminal=['declined','saved','completed','cancelled','failed','interrupted']
const view=`id,revision,target,device,profile,storage,snapshot,live,controller IS NOT NULL AS interactive,(site_blocked OR live_blocked) AS blocked,assembly IS NOT NULL AS assembled,state,scene,created::float8,updated::float8,expires::float8,runner,seconds,checksum,media_full AS "mediaFull",
  CASE WHEN share_id IS NULL THEN 'private' ELSE 'public' END AS visibility`
export function requireThat(condition,code=400,message='Invalid request.') {
  if (!condition) throw Object.assign(Error(message),{status:code})
}

// Job ownership and publication are checked again at the database boundary.
export function queue(db,now=Date.now,media,limitSetting,storageSetting) {
  const limit=cloudStartLimit(limitSetting)
  const byteLimit=storageLimit(storageSetting)
  async function fits(client,workspace,bytes=1) {
    if (byteLimit===null) return true
    const {used}=await row(client,`SELECT coalesce(sum(movie_bytes+report_bytes),0)::float8 AS used
      FROM recording_files WHERE workspace=$1`,workspace)
    return bytes<=byteLimit-used
  }
  async function requireSpace(client,workspace) {
    requireThat(await fits(client,workspace),409,'Video storage is full. Open Storage & trash to free space.')
  }
  // A waiting take changes from reserved to started in a single UPDATE.
  // Reading both states in one snapshot keeps a concurrent claim from
  // counting twice or leaving a gap for a new submission.
  async function usage(client,author) {
    if (limit===null) return null
    const {started,reserved,release}=await row(client,`SELECT
      count(cloud_started)::int AS started,
      count(*) FILTER (WHERE state='queued')::int AS reserved,
      (array_agg(cloud_started ORDER BY cloud_started DESC NULLS FIRST))[$3]::float8 AS release
      FROM jobs WHERE author=$1 AND target='managed' AND assembly IS NULL
        AND (state='queued' OR cloud_started>$2)`,author,now()-dayMs,limit)
    return {limit,started,reserved,available:Math.max(0,limit-started-reserved),
      availableAt:release===null?null:release+dayMs}
  }
  async function cloudUsage(author) {
    const result=await usage(db,author)
    if (result?.reserved && !result.available) {
      result.waiting=await row(db,`SELECT j.workspace,j.project_id AS project
        FROM jobs j JOIN members m ON m.workspace=j.workspace AND m.user_id=j.author
        WHERE j.author=$1 AND j.target='managed' AND j.assembly IS NULL AND j.state='queued'
        ORDER BY j.ordinal LIMIT 1`,author)
    }
    return result
  }
  async function capacity(client,workspace) {
    const at=now()
    const {running,waiting,next}=await row(client,`SELECT
      count(*) FILTER (WHERE lease IS NOT NULL)::int AS running,
      count(*) FILTER (WHERE state='queued')::int AS waiting,
      (array_agg(project_id ORDER BY ordinal) FILTER (WHERE state='queued'))[1] AS next
      FROM jobs WHERE workspace=$1 AND target='managed' AND assembly IS NULL
        AND (expires>$2 OR (state='queued' AND (controller IS NULL OR updated>$3)))`,
      workspace,at,at-queueTimeout)
    return {running,waiting,limit:recordingLimit,nextProject:next}
  }
  async function discard(ref) {
    const results=await Promise.allSettled(['movie','report'].map(async kind=>media.remove(ref,kind)))
    if (results.some(result=>result.status==='rejected')) return false
    await db.query('DELETE FROM recording_files WHERE id=$1',[ref.id])
    return true
  }
  async function expireWaiting(client,author=null) {
    // Only private previews depend on a live tab while waiting. A signed-out
    // recording survives the tab closing, as does a take already underway.
    const at=now()
    await client.query(`UPDATE jobs SET state='cancelled',updated=$1 WHERE state='queued'
      AND target='managed' AND controller IS NOT NULL AND updated<=$2
      AND ($3::text IS NULL OR author=$3)`,[at,at-queueTimeout,author])
  }
  async function expire() {
    await expireWaiting(db)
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
    requireThat(job && job.assembled===(agent.render===true),409,'This worker no longer owns the job.')
    return job
  }
  async function uploading(client,agent,id,lease,lock=false) {
    const job=await owner(client,agent,id,lease,lock)
    requireThat(job.state==='uploading' && job.storage!=='local',409,'Recording is not accepting files.')
    return job
  }
  async function upload(client,agent,id,lease,key,lock=false) {
    await uploading(client,agent,id,lease,lock)
    const file=await row(client,`SELECT * FROM recording_files WHERE workspace=$1 AND job=$2
      AND id=$3 AND backend=$4 AND block_size IS NOT NULL`,agent.workspace,id,key,media.id)
    requireThat(file,409,'Upload unavailable.')
    return file
  }
  async function published(workspace,id) {
    const file=await row(db,`SELECT j.checksum,f.* FROM jobs j JOIN recording_files f
      ON f.id=j.media_id AND f.workspace=j.workspace AND f.job=j.id
      WHERE j.workspace=$1 AND j.id=$2 AND j.state='completed'`,workspace,id)
    requireThat(file,404,'File unavailable.')
    requireThat(file.backend===media.id,503,'This recording uses a different storage location.')
    return file
  }
  async function verified(file,kind,length,hash) {
    const bytes=await stored(()=>media.get(file,kind,length))
    requireThat(bytes.length===length && sha(bytes)===hash,503,'Recording file failed verification.')
    return bytes
  }
  async function block(file,index) {
    const length=size(file,index)
    const bytes=await stored(()=>media.range(file,index*file.block_size,length))
    requireThat(bytes.length===length && sha(bytes)===file.block_hashes[index],503,'Video block failed verification.')
    return bytes
  }
  return {
    cloudUsage,
    byteLimit,requireSpace,fits,
    storageFull:async workspace=>!await fits(db,workspace),
    recordingQueue:workspace=>capacity(db,workspace),
    async cleanup(onlyJob=null) {
      if (!onlyJob) await expire()
      // Detach expired objects before any I/O. Recovery and expiry compete on
      // the same row. A failed removal stays in recording_files for retry.
      if (!onlyJob) await db.query(`UPDATE jobs SET state='deleted',media_id=NULL,purge_at=NULL,media_version=media_version+1
        WHERE state='trashed' AND purge_at<=$1`,[now()])
      const {rows}=await db.query(`SELECT f.id,f.workspace,f.job FROM recording_files f JOIN jobs j ON j.id=f.job
        WHERE f.backend=$1 AND j.media_id IS DISTINCT FROM f.id AND j.lease IS NULL AND j.state<>'queued'
          AND ($2::text IS NULL OR j.id=$2)`,[media.id,onlyJob])
      let failed=0
      for (const ref of rows) if (!await discard(ref)) failed++
      if (failed) console.warn('Recording files pending cleanup:',failed)
    },
    async publish(workspace,revision,tx=db) {
      await tx.query('INSERT INTO revisions(workspace,id,project,draft) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING',
        [workspace,revision.id,revision.project,JSON.stringify(revision.draft)])
    },
    async submit(user,input,plan,approved={},tx) {
      const shared=input.visibility==='public'
      requireThat(input.visibility===undefined || input.visibility==='private' || (shared && input.target==='managed'))
      const controller=input.controller??null
      const {workspace,id:author,project,version}=user
      const {request,revision,target,device=null,profile=false,storage=null,snapshot=null,live=null}=input
      requireThat(recordingOptions(plan,input,approved))
      requireThat(typeof request==='string' && /^[0-9a-f-]{36}$/.test(request) &&
        typeof revision==='string' && (target==='managed' && device===null ||
          target==='device' && typeof device==='string' && device.length>0))
      const enqueue=async client=>{
        if (target==='device') {
          const linked=await row(client,`SELECT last_seen::float8 FROM device_links
            WHERE workspace=$1 AND id=$2 AND token_hash IS NOT NULL FOR SHARE`,workspace,device)
          if (!linked || linked.last_seen===null || linked.last_seen<=now()-6000) {
            // An accepted submission is still the same job after a disconnect.
            const existing=await row(client,`SELECT id FROM jobs WHERE workspace=$1 AND author=$2
              AND request=$3 AND project_id=$4 AND revision=$5 AND device=$6 AND profile=$7 AND storage IS NOT DISTINCT FROM $8`,
              workspace,author,request,project,revision,device,profile,storage)
            if (existing) return existing.id
            requireThat(linked,404,'Device unavailable.')
            requireThat(false,409,'Device offline. Start the CLI runner and try again.')
          }
        }
        // Serialize admission across projects and API instances in this workspace.
        if (target==='managed') {
          if (limit!==null) {
            await client.query('SELECT pg_advisory_xact_lock(4,hashtext($1))',[author])
            await expireWaiting(client,author)
          }
          await client.query('SELECT pg_advisory_xact_lock(2,hashtext($1))',[workspace])
        }
        const current=await row(client,'SELECT version,draft IS NOT NULL AS custom FROM projects WHERE workspace=$1 AND id=$2 FOR SHARE',workspace,project)
        requireThat(current,404,'Project unavailable.')
        requireThat(current.custom===!!plan && current.version===version,409,'The project changed. Review the new version first.')
        requireThat(await row(client,'SELECT 1 FROM revisions WHERE workspace=$1 AND id=$2',workspace,revision),404,'Unknown revision.')
        const inserted=await client.query(`INSERT INTO jobs(id,workspace,author,request,revision,target,device,state,created,updated,project_id,profile,storage,snapshot,live,controller,requested_public,share_id)
          VALUES($1,$2,$3,$4,$5,$6,$7,'queued',$8,$8,$9,$10,$11,$12,$13,$14,$15,$16) ON CONFLICT(workspace,author,request) DO NOTHING`,
          [randomUUID(),workspace,author,request,revision,target,device,now(),project,profile,storage,snapshot,live,controller,shared,shared?randomUUID():null])
        if (inserted.rowCount && storage!=='local') await requireSpace(client,workspace)
        if (target==='managed' && inserted.rowCount) {
          requireThat(approved.available!==false,503,'The cloud browser is unavailable. Try again shortly.')
          const slots=await capacity(client,workspace)
          requireThat(slots.running+slots.waiting<=slots.limit,429,'This workspace’s cloud recording queue is full. Wait for a take to finish or cancel a waiting take.')
          const account=await usage(client,author)
          if (account) requireThat(account.started+account.reserved<=limit,429,
            'You’ve reached your cloud browser limit across all workspaces. Check your available starts before trying again.')
        }
        const job=await row(client,`SELECT id,revision,target,device,project_id,profile,storage,snapshot,live,controller,requested_public,assembly IS NOT NULL AS assembled FROM jobs
          WHERE workspace=$1 AND author=$2 AND request=$3`,workspace,author,request)
        requireThat(!job.assembled && job.requested_public===shared && job.project_id===project && job.revision===revision && job.target===target && job.device===device && job.storage===storage && job.profile===profile && job.snapshot===snapshot && job.live===live && job.controller===controller,409,'Request already used for another recording.')
        return job.id
      }
      // An outer transaction can attach its request ID before the worker sees the job.
      if (tx) return {id:await enqueue(tx)}
      const id=await transaction(db,enqueue)
      return get(workspace,id)
    },
    async list(workspace,project=null) {
      await expire()
      return (await db.query('SELECT '+view+`,CASE WHEN state='uploading' THEN
        (SELECT least(movie_bytes,cardinality(block_hashes)*block_size)::bigint*100/movie_bytes
          FROM recording_files WHERE job=jobs.id AND block_size IS NOT NULL) END AS percent FROM jobs WHERE workspace=$1 AND ($2::text IS NULL OR project_id=$2)
        AND state NOT IN ('trashed','deleted') ORDER BY ordinal DESC LIMIT 40`,[workspace,project])).rows
    },
    get,
    async rendering(agent,id,lease) {
      const job=await owner(db,agent,id,lease)
      requireThat(job.assembled && job.state==='rendering',409)
    },
    async tabSource(agent,id,lease,source){
      await this.rendering(agent,id,lease)
      const file=await row(db,`SELECT * FROM recording_files WHERE workspace=$1 AND job=$2 AND id=$3 AND backend=$4
        AND block_size IS NULL AND movie_sha=$5`,agent.workspace,id,source.id,media.id,source.checksum)
      requireThat(file&&file.movie_bytes===source.bytes,409)
      file.block_size=512*1024
      return {length:file.movie_bytes,checksum:file.movie_sha,async *read(){
        for(let i=0;i<count(file);i++)yield await block(file,i)
      }}
    },
    async inProject(workspace,project,id) {
      return !!await row(db,'SELECT 1 FROM jobs WHERE workspace=$1 AND project_id=$2 AND id=$3',workspace,project,id)
    },
    async cancel(user,id) {
      await expire()
      await db.query(`UPDATE jobs SET state=CASE WHEN state='queued' THEN 'cancelled' ELSE 'cancelling' END,updated=$1
        WHERE workspace=$2 AND id=$3 AND project_id=$4 AND (state='queued' OR lease IS NOT NULL)`,[now(),user.workspace,id,user.project])
      return get(user.workspace,id)
    },
    async interrupt(agent,{id,workspace,lease}) {
      requireThat(agent.previewPool && !agent.render && agent.target==='managed',403)
      return row(db,`UPDATE jobs SET state='interrupted',updated=$1,lease=NULL,expires=NULL
        WHERE id=$2 AND workspace=$3 AND runner=$4 AND lease=$5 AND target='managed'
          AND assembly IS NULL RETURNING id,controller IS NOT NULL AS interactive`,
        now(),id,workspace,agent.id,lease)
    },
    async backlog(scope=null) {
      await expire()
      // Only the oldest eligible take per idle workspace can run now.
      return row(db,`SELECT count(DISTINCT j.workspace)::int AS backlog FROM jobs j
        WHERE j.target='managed' AND j.assembly IS NULL AND j.live IS NOT NULL
          AND j.state='queued' AND (j.controller IS NULL OR j.updated>$1)
          AND ($2::text IS NULL OR j.workspace=$2) AND ${freeWorkspace}`,now()-queueTimeout,scope)
    },
    async externalAgent(id,lease,scope=null) {
      const agent=await row(db,`SELECT workspace,runner AS id FROM jobs
        WHERE id=$1 AND lease=$2 AND expires>$3 AND target='managed' AND assembly IS NULL
          AND live IS NOT NULL AND runner LIKE 'managed-external-%'
          AND ($4::text IS NULL OR workspace=$4)`,id,lease??'',now(),scope)
      requireThat(agent,409,'This worker no longer owns the job.')
      return {...agent,target:'managed',previewPool:true,external:true}
    },
    async claim(agent) {
      await expire()
      return transaction(db,async client=>{
        const {id,target}=agent
        const render=agent.render===true
        requireThat(!render || target==='managed')
        const locked=await row(client,'SELECT pg_try_advisory_xact_lock(1,hashtext($1)) AS ok',id)
        if (!locked.ok || await row(client,'SELECT 1 FROM jobs WHERE runner=$1 AND lease IS NOT NULL',id)) return null
        // Lock against revocation after authentication and before taking work.
        if (target==='device') requireThat(await row(client,`SELECT 1 FROM device_links
          WHERE id=$1 AND workspace=$2 AND token_hash IS NOT NULL FOR SHARE`,id,agent.workspace),403)
        // A second slot must see the previous claim before evaluating NOT EXISTS.
        // Hold this lock only for the claim transaction, never during a take.
        const recording=target==='managed' && !render
        if (recording) await client.query('SELECT pg_advisory_xact_lock(3,1)')
        const lease=randomUUID(),at=now()
        const job=await row(client,`UPDATE jobs SET runner=$1,lease=$2,expires=$3,
          cloud_started=CASE WHEN $10::boolean THEN $4::bigint ELSE NULL END,
          state=CASE WHEN assembly IS NOT NULL THEN 'rendering' WHEN storage IS NULL THEN 'preparing' ELSE 'awaiting' END,updated=$4
          WHERE id=(SELECT j.id FROM jobs j WHERE ($5::boolean OR j.workspace=$6) AND j.target=$7 AND (j.device IS NULL OR j.device=$1)
            AND (j.assembly IS NOT NULL)=$8 AND j.state='queued' AND (j.controller IS NULL OR j.updated>$9)
            AND (NOT $11::boolean OR j.live IS NOT NULL)
            AND (NOT $10::boolean OR ${freeWorkspace})
            ORDER BY j.ordinal LIMIT 1 FOR UPDATE OF j SKIP LOCKED)
          RETURNING id,revision,target,device,workspace,storage,profile,snapshot,live,controller,assembly,project_id`,id,lease,at+leaseMs,at,
          target==='managed' && agent.previewPool===true && !agent.scope,agent.scope??agent.workspace??null,
          target,render,at-queueTimeout,recording,agent.external===true)
        if (!job) return null
        if (render) return {id:job.id,workspace:job.workspace,project:job.project_id,plan:job.assembly,lease}
        delete job.assembly
        delete job.project_id
        const revision=await row(client,'SELECT project,draft FROM revisions WHERE workspace=$1 AND id=$2',job.workspace,job.revision)
        return {protocol:2,kind:'record',...job,lease,leaseMs,project:job.storage || job.snapshot || job.live?'studio':'forma',draft:revision.draft}
      })
    },
    async resources(agent,id,lease) {
      requireThat(agent.previewPool && !agent.render,403)
      const project=await row(db,`SELECT p.resource_origins FROM projects p JOIN jobs j
        ON j.project_id=p.id AND j.workspace=p.workspace
        WHERE j.workspace=$1 AND j.id=$2 AND j.runner=$3 AND j.lease=$4 AND j.expires>$5
          AND j.live IS NOT NULL AND j.state='preparing'`,agent.workspace,id,agent.id,lease??'',now())
      requireThat(project,409)
      return project.resource_origins
    },
    async suggestionSource(agent,id,lease) {
      requireThat(agent.previewPool && !agent.render && agent.target==='managed',403)
      const source=await row(db,`SELECT j.author,j.workspace,j.project_id AS project,p.version,r.draft->>'url' AS url
        FROM jobs j JOIN revisions r ON j.workspace=r.workspace AND j.revision=r.id
        JOIN projects p ON p.workspace=j.workspace AND p.id=j.project_id
        WHERE j.workspace=$1 AND j.id=$2 AND j.runner=$3 AND j.lease=$4 AND j.expires>$5
          AND j.live IS NOT NULL AND j.state IN ('preparing','recording','rendering')
          AND (j.controller IS NULL OR j.state<>'preparing')`,agent.workspace,id,agent.id,lease??'',now())
      requireThat(source,409)
      return {author:source.author,workspace:source.workspace,project:source.project,site:new URL(source.url).origin,version:source.version}
    },
    async controlRunner(agent,id,lease) {
      const job=await owner(db,agent,id,lease,false)
      requireThat(job.interactive && job.state==='preparing' && agent.previewPool,409)
    },
    async controlAuthor(user,id) {
      const at=now()
      const job=await row(db,`SELECT state,expires,updated FROM jobs WHERE workspace=$1 AND project_id=$2
        AND id=$3 AND author=$4 AND controller IS NOT NULL`,user.workspace,user.project,id,user.id)
      requireThat(job,404)
      if (job.state==='queued' && job.updated<=at-5000) {
        await db.query(`UPDATE jobs SET updated=$1,
          state=CASE WHEN updated<=$2 THEN 'cancelled' ELSE state END
          WHERE id=$3 AND updated=$4 AND state='queued'`,[at,at-queueTimeout,id,job.updated])
        if (job.updated<=at-queueTimeout) return 'cancelled'
      }
      requireThat(job.state!=='preparing' || job.expires>at,409)
      return job.state
    },
    async progress(agent,id,lease,{state,scene=null,blocked=false}) {
      return transaction(db,async client=>{
        const job=await owner(client,agent,id,lease,true)
        if (job.state==='cancelling') {
          if (state!=='cancelled') return job
        } else if (job.state==='awaiting') {
          requireThat(['awaiting','declined','preparing','failed'].includes(state),409,'Approval required.')
        } else if (state==='saved') {
          requireThat(job.storage==='local' && job.state==='rendering',409)
        } else {
          requireThat(state!=='uploading' || job.storage!=='local',409,'Device-only recording.')
          requireThat(state==='failed' || (stages.includes(state) && stages.indexOf(state)>=stages.indexOf(job.state)),409,'Invalid recording transition.')
        }
        if (scene!==null) {
          const {draft}=await row(client,'SELECT draft FROM revisions WHERE workspace=$1 AND id=$2',agent.workspace,job.revision)
          requireThat(Number.isInteger(scene) && scene>=(job.scene??0) && scene<draft.scenes.length)
        }
        const done=terminal.includes(state),at=now()
        requireThat(blocked===false || (blocked===true && (job.snapshot || job.live) && state==='failed'))
        const updated=await row(client,`UPDATE jobs SET state=$1,scene=coalesce($2,scene),updated=$3,lease=$4,expires=$5,
          site_blocked=($9 AND snapshot IS NOT NULL),live_blocked=($9 AND live IS NOT NULL)
          WHERE workspace=$6 AND id=$7 AND lease=$8 AND expires>$3 RETURNING `+view,
          state,scene,at,done?null:lease,done?null:at+leaseMs,agent.workspace,id,lease,blocked)
        requireThat(updated,409)
        return updated
      })
    },
    async begin(agent,id,lease,report) {
      const job=await uploading(db,agent,id,lease)
      let valid=false
      if (job.assembled) {
        const {assembly}=await row(db,'SELECT assembly FROM jobs WHERE id=$1',id)
        if(assembly.kind==='browser'){
          valid=assembly.source.ready&&report?.kind==='imported'&&report.source?.sha256===assembly.source.checksum&&
            report.source.bytes===assembly.source.bytes&&report.audio===false&&!!checkReport(report)&&
            (report.tabTiming===undefined||JSON.stringify(report.tabTiming)===JSON.stringify(tabTiming(assembly.scenes,report.output.seconds)))
        }else valid=JSON.stringify(cuts(assembly.clips,false))===JSON.stringify(report?.clips) &&
          await matchesTake(report,null,'assemble',assembly.clips,assembly.mix,assembly.captions).catch(()=>false)
      } else {
        const {draft}=await row(db,'SELECT draft FROM revisions WHERE workspace=$1 AND id=$2',agent.workspace,job.revision)
        valid=await matchesTake(report,{draft},'start').catch(()=>false) && report.scenario.sha256===job.revision &&
          (!job.storage && !job.snapshot && !job.live || report.settings?.profile===job.profile) &&
          (report.live?.policy??null)===job.live && (report.live?.privateStart??false)===job.interactive &&
          (!job.live || (Number.isInteger(report.live.documents) && report.live.documents>0 &&
            Number.isInteger(report.live.apiResponses) && report.live.apiResponses>=0)) &&
          (report.siteCopy?.sha256??null)===job.snapshot && stepsComplete(report,draft)
      }
      const output=report?.output
      requireThat(valid && report.status==='complete' && Number.isInteger(output?.bytes) &&
        output.bytes>8 && output.bytes<=maxMovie && typeof output.sha256==='string' && /^[a-f0-9]{64}$/.test(output.sha256) &&
        Number.isFinite(output.seconds) && output.seconds>0,422,'The video or report does not match the job.')
      const bytes=Buffer.from(JSON.stringify(report))
      requireThat(bytes.length<=256*1024,413)
      const hash=sha(bytes)
      const upload=await transaction(db,async client=>{
        await uploading(client,agent,id,lease,true)
        if (byteLimit!==null) {
          // Serialize reservations for all runners and exports. An upload
          // retry already owns its bytes and must still be able to finish.
          await client.query('SELECT pg_advisory_xact_lock(5,hashtext($1))',[agent.workspace])
          const existing=await row(client,'SELECT 1 FROM recording_files WHERE job=$1 AND block_size IS NOT NULL',id)
          if (!existing && !await fits(client,agent.workspace,output.bytes+bytes.length)) {
            await client.query(`UPDATE jobs SET state='failed',media_full=true,updated=$1,lease=NULL,expires=NULL
              WHERE id=$2 AND lease=$3 AND expires>$1`,[now(),id,lease])
            return null
          }
        }
        await client.query(`INSERT INTO recording_files(id,workspace,job,backend,movie_bytes,report_bytes,
          report_sha,block_size,movie_sha) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT DO NOTHING`,
          [randomUUID(),agent.workspace,id,media.id,output.bytes,bytes.length,hash,blockSize,output.sha256])
        const file=await row(client,'SELECT * FROM recording_files WHERE job=$1 AND block_size IS NOT NULL',id)
        requireThat(file.backend===media.id && file.report_sha===hash,409,'This upload has changed.')
        return {id:file.id,blockSize:file.block_size,next:file.block_hashes.length}
      })
      requireThat(upload,413,'Not enough video storage for this recording and report.')
      return upload
    },
    async part(agent,id,lease,key,index,hash,bytes) {
      const file=await upload(db,agent,id,lease,key)
      requireThat(Number.isInteger(index) && index>=0 && index<count(file) && bytes.length===size(file,index) &&
        sha(bytes)===hash && (index!==0 || bytes.toString('latin1',4,8)==='ftyp'),422,'Invalid video block.')
      function acknowledged(ref) {
        requireThat(ref.block_hashes[index]===hash,409,'Unexpected video block.')
        return {next:ref.block_hashes.length}
      }
      if (file.block_hashes.length!==index) return acknowledged(file)
      await stored(()=>media.stage(file,index,hash,bytes))
      // Serialize acknowledgments with cancellation, without holding a lock over storage I/O.
      return transaction(db,async client=>{
        const current=await upload(client,agent,id,lease,key,true)
        if (current.block_hashes.length!==index) return acknowledged(current)
        await client.query('UPDATE recording_files SET block_hashes=array_append(block_hashes,$1) WHERE id=$2',[hash,key])
        return {next:index+1}
      })
    },
    async finish(agent,id,lease,key,report) {
      const file=await upload(db,agent,id,lease,key)
      const bytes=Buffer.from(JSON.stringify(report??null))
      requireThat(file.block_hashes.length===count(file) && file.report_sha===sha(bytes),409,'Upload incomplete or changed.')
      await stored(()=>media.commit(file))
      const hash=createHash('sha256')
      for (let i=0;i<count(file);i++) {
        if (i%8===0) await uploading(db,agent,id,lease)
        hash.update(await block(file,i))
      }
      requireThat(hash.digest('hex')===file.movie_sha,422,'Video checksum mismatch.')
      await uploading(db,agent,id,lease)
      await stored(()=>media.put(file,'report',bytes))
      await verified(file,'report',file.report_bytes,file.report_sha)
      // A retry shares the same objects. Only cleanup can remove unpublished files.
      const completed=await row(db,`UPDATE jobs SET state='completed',updated=$1,media_id=$2,seconds=$3,checksum=$4,lease=NULL,expires=NULL,
        assembly=CASE WHEN assembly->>'kind'='browser' THEN NULL ELSE assembly END
        WHERE workspace=$5 AND id=$6 AND runner=$7 AND lease=$8 AND expires>$1 AND state='uploading' RETURNING `+view,
        now(),file.id,report.output.seconds,file.movie_sha,file.workspace,id,agent.id,lease)
      requireThat(completed,409,'The recording stopped before upload completed.')
      await media.clear?.(file).catch(()=>{})
      return completed
    },
    async report(workspace,id) {
      const file=await published(workspace,id)
      return verified(file,'report',file.report_bytes,file.report_sha)
    },
    async movie(workspace,id) {
      const file=await published(workspace,id)
      const {movie_bytes:length,checksum,block_size:width}=file
      return {length,checksum,async *read(start=0,end=length-1) {
        if (!width) {
          const bytes=await verified(file,'movie',length,checksum)
          yield bytes.subarray(start,end+1)
          return
        }
        for (let i=Math.floor(start/width);i*width<=end;i++) {
          const bytes=await block(file,i)
          yield bytes.subarray(Math.max(0,start-i*width),end+1-i*width)
        }
      }}
    }
  }
}
