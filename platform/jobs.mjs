import { DatabaseSync } from 'node:sqlite'
import { createHash,randomUUID } from 'node:crypto'
import { matchesTake } from '../web/public/evidence.mjs'
export { forma as fixtureRevision } from './forma.mjs'

export const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
export const leaseMs=15000
export const maxMovie=16*1024*1024
const stages=['preparing','recording','rendering','uploading']
const terminal=['completed','cancelled','failed','interrupted']
const view='id,revision,target,device,state,scene,created,updated,expires,runner,seconds,checksum'
export function requireThat(condition,code=400,message='Invalid request.') {
  if (!condition) throw Object.assign(Error(message),{status:code})
}

// The API resolves membership and principal at the HTTP boundary. All reads
// and writes are scoped again here, including claims and media retrieval.
export function queue(path,now=Date.now,media) {
  const db=new DatabaseSync(path)
  db.exec(`PRAGMA journal_mode=WAL;
    PRAGMA busy_timeout=3000;
    CREATE TABLE IF NOT EXISTS revisions (
      workspace TEXT, id TEXT, project TEXT NOT NULL, draft TEXT NOT NULL,
      PRIMARY KEY (workspace,id)
    );
    CREATE TABLE IF NOT EXISTS jobs (
      id TEXT PRIMARY KEY, workspace TEXT NOT NULL, author TEXT NOT NULL,
      request TEXT NOT NULL, revision TEXT NOT NULL, target TEXT NOT NULL, device TEXT,
      state TEXT NOT NULL, scene INTEGER, created INTEGER NOT NULL, updated INTEGER NOT NULL,
      runner TEXT, lease TEXT, expires INTEGER, seconds REAL, checksum TEXT, report TEXT, movie BLOB,
      FOREIGN KEY(workspace,revision) REFERENCES revisions(workspace,id),
      UNIQUE(workspace,author,request)
    );
    CREATE TABLE IF NOT EXISTS recording_files (
      id TEXT PRIMARY KEY, workspace TEXT NOT NULL, job TEXT NOT NULL REFERENCES jobs(id),
      backend TEXT NOT NULL, movie_bytes INTEGER NOT NULL, report_bytes INTEGER NOT NULL,
      report_sha TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS pending ON jobs(workspace,target,state,created);
    CREATE UNIQUE INDEX IF NOT EXISTS running ON jobs(workspace,runner) WHERE lease IS NOT NULL;`)
  if (!db.prepare('PRAGMA table_info(jobs)').all().some(c=>c.name==='project_id'))
    db.exec('ALTER TABLE jobs ADD COLUMN project_id TEXT')
  if (!db.prepare('PRAGMA table_info(jobs)').all().some(c=>c.name==='media_id'))
    db.exec('ALTER TABLE jobs ADD COLUMN media_id TEXT')
  async function discard(ref) {
    // Only the losing attempt's names are eligible. Leave its row for
    // another cleanup pass if either delete fails.
    const results=await Promise.allSettled(['movie','report'].map(async kind=>media.remove(ref,kind)))
    if (results.every(result=>result.status==='fulfilled'))
      db.prepare('DELETE FROM recording_files WHERE id=?').run(ref.id)
    else return false
    return true
  }
  function expire() {
    // Execution may already have changed an external system. Never requeue.
    db.prepare("UPDATE jobs SET state='interrupted',updated=?,lease=NULL,expires=NULL WHERE expires<=?").run(now(),now())
  }
  function get(workspace,id) {
    expire()
    const row=db.prepare('SELECT '+view+' FROM jobs WHERE workspace=? AND id=?').get(workspace,id)
    requireThat(row,404,'Recording unavailable.')
    return row
  }
  function owner(agent,id,lease) {
    expire()
    const job=db.prepare('SELECT '+view+' FROM jobs WHERE workspace=? AND id=? AND runner=? AND lease=?')
      .get(agent.workspace,id,agent.id,typeof lease==='string'?lease:'')
    requireThat(job,409,'This runner no longer owns the recording.')
    return job
  }
  return {
    close:()=>db.close(),
    async cleanup() {
      expire()
      const stale=db.prepare(`SELECT f.id,f.workspace,f.job FROM recording_files f JOIN jobs j ON j.id=f.job
        WHERE f.backend=? AND j.media_id IS NOT f.id AND j.lease IS NULL`).all(media.id)
      let failed=0
      for (const ref of stale) if (!await discard(ref)) failed++
      if (failed) console.warn('Incomplete recording uploads pending cleanup:',failed)
    },
    publish(workspace,revision) {
      db.prepare('INSERT OR IGNORE INTO revisions VALUES(?,?,?,?)')
        .run(workspace,revision.id,revision.project,JSON.stringify(revision.draft))
    },
    submit(user,input) {
      const {workspace,id:author}=user
      const {request,revision,target,device=null}=input
      requireThat(typeof request==='string' && /^[0-9a-f-]{36}$/.test(request) &&
        typeof revision==='string' && (target==='managed' && device===null ||
          target==='device' && typeof device==='string' && user.devices.includes(device)))
      requireThat(db.prepare('SELECT 1 FROM revisions WHERE workspace=? AND id=?').get(workspace,revision),404,'Unknown revision.')
      const project=user.project??null
      db.prepare(`INSERT INTO jobs(id,workspace,author,request,revision,target,device,state,created,updated,project_id)
        VALUES(?,?,?,?,?,?,?,'queued',?,?,?) ON CONFLICT(workspace,author,request) DO NOTHING`)
        .run(randomUUID(),workspace,author,request,revision,target,device,now(),now(),project)
      const job=db.prepare('SELECT id,revision,target,device,project_id FROM jobs WHERE workspace=? AND author=? AND request=?').get(workspace,author,request)
      requireThat(job.project_id===project && job.revision===revision && job.target===target && job.device===device,409,'Request already used for another recording.')
      return get(workspace,job.id)
    },
    list(workspace,project=null) {
      expire()
      if (project) return db.prepare('SELECT '+view+' FROM jobs WHERE workspace=? AND project_id=? ORDER BY created DESC,rowid DESC LIMIT 40').all(workspace,project)
      return db.prepare('SELECT '+view+' FROM jobs WHERE workspace=? ORDER BY created DESC,rowid DESC LIMIT 40').all(workspace)
    },
    // Only preview workers share capacity. Legacy anonymous jobs are never claimed.
    nextWorkspace(agent) {
      expire()
      if (db.prepare('SELECT 1 FROM jobs WHERE runner=? AND lease IS NOT NULL').get(agent.id)) return null
      return db.prepare(`SELECT workspace FROM jobs WHERE target=? AND (device IS NULL OR device=?)
        AND project_id IS NOT NULL AND state='queued' ORDER BY created,rowid LIMIT 1`).get(agent.target,agent.id)?.workspace
    },
    get,
    inProject(workspace,project,id) {
      return !!db.prepare('SELECT 1 FROM jobs WHERE workspace=? AND project_id=? AND id=?').get(workspace,project,id)
    },
    cancel(user,id) {
      const job=get(user.workspace,id)
      if (!terminal.includes(job.state)) {
        db.prepare("UPDATE jobs SET state=CASE state WHEN 'queued' THEN 'cancelled' ELSE 'cancelling' END,updated=? WHERE workspace=? AND id=? AND (state='queued' OR lease IS NOT NULL)")
          .run(now(),user.workspace,id)
      }
      return get(user.workspace,id)
    },
    claim(agent) {
      expire()
      const {id,workspace,target}=agent
      const lease=randomUUID()
      const job=db.prepare(`UPDATE jobs SET runner=?,lease=?,expires=?,state='preparing',updated=?
        WHERE id=(SELECT id FROM jobs WHERE workspace=? AND target=? AND (device IS NULL OR device=?)
          AND state='queued' ORDER BY created,rowid LIMIT 1)
          AND NOT EXISTS(SELECT 1 FROM jobs WHERE workspace=? AND runner=? AND lease IS NOT NULL)
        RETURNING id,revision,target,device`).get(id,lease,now()+leaseMs,now(),workspace,target,id,workspace,id)
      if (!job) return null
      const revision=db.prepare('SELECT project,draft FROM revisions WHERE workspace=? AND id=?').get(workspace,job.revision)
      return {protocol:1,kind:'record',...job,workspace,lease,leaseMs,project:revision.project,draft:JSON.parse(revision.draft)}
    },
    progress(agent,id,lease,{state,scene=null}) {
      const job=owner(agent,id,lease)
      if (job.state==='cancelling') {
        if (state!=='cancelled') return job
      } else {
        requireThat(state==='failed' || (stages.includes(state) && stages.indexOf(state)>=stages.indexOf(job.state)),409,'Invalid recording transition.')
      }
      if (scene!==null) {
        const {draft}=db.prepare('SELECT draft FROM revisions WHERE workspace=? AND id=?').get(agent.workspace,job.revision)
        requireThat(Number.isInteger(scene) && scene>=(job.scene??0) && scene<JSON.parse(draft).scenes.length)
      }
      const done=terminal.includes(state)
      const update=db.prepare('UPDATE jobs SET state=?,scene=coalesce(?,scene),updated=?,lease=?,expires=? WHERE workspace=? AND id=? AND lease=? AND state=?')
        .run(state,scene,now(),done?null:lease,done?null:now()+leaseMs,agent.workspace,id,lease,job.state)
      requireThat(update.changes,409)
      return get(agent.workspace,id)
    },
    async finish(agent,id,lease,report,movie) {
      const job=owner(agent,id,lease)
      requireThat(job.state==='uploading',409,'Recording is not accepting files.')
      const {draft}=db.prepare('SELECT draft FROM revisions WHERE workspace=? AND id=?').get(agent.workspace,job.revision)
      const valid=await matchesTake(report,{draft:JSON.parse(draft)},'start').catch(()=>false)
      requireThat(valid && report.status==='complete' && report.scenario.sha256===job.revision &&
        report.steps.every(step=>step.status==='done') &&
        movie.length>8 && movie.length<=maxMovie && movie.toString('ascii',4,8)==='ftyp' &&
        report.output?.bytes===movie.length && report.output.sha256===sha(movie) &&
        Number.isFinite(report.output.seconds) && report.output.seconds>0,422,'The video or report does not match the job.')
      const bytes=Buffer.from(JSON.stringify(report))
      requireThat(bytes.length<=256*1024,413)
      const ref={id:randomUUID(),workspace:agent.workspace,job:id}
      requireThat(owner(agent,id,lease).state==='uploading',409)
      db.prepare(`INSERT INTO recording_files(id,workspace,job,backend,movie_bytes,report_bytes,report_sha)
        VALUES(?,?,?,?,?,?,?)`).run(ref.id,ref.workspace,id,media.id,movie.length,bytes.length,sha(bytes))
      try {
        await media.put(ref,'movie',movie)
        requireThat(owner(agent,id,lease).state==='uploading',409)
        await media.put(ref,'report',bytes)
        // Only one lease can publish this exact pair. No storage I/O inside
        // a database transaction, and no partial pair visible to readers.
        const change=db.prepare(`UPDATE jobs SET state='completed',updated=?,media_id=?,seconds=?,checksum=?,lease=NULL,expires=NULL
          WHERE workspace=? AND id=? AND runner=? AND lease=? AND expires>? AND state='uploading'`)
          .run(now(),ref.id,report.output.seconds,report.output.sha256,ref.workspace,id,agent.id,lease,now())
        requireThat(change.changes,409,'The recording stopped before upload completed.')
      } catch (error) {
        await discard(ref)
        if (error.status===409) throw error
        requireThat(false,503,'Could not save the recording.')
      }
      return get(agent.workspace,id)
    },
    async artifact(workspace,id,type) {
      requireThat(['movie','report'].includes(type))
      const row=db.prepare(`SELECT j.media_id,j.checksum,f.* FROM jobs j LEFT JOIN recording_files f
        ON f.id=j.media_id AND f.workspace=j.workspace AND f.job=j.id
        WHERE j.workspace=? AND j.id=? AND j.state='completed'`).get(workspace,id)
      requireThat(row,404,'File unavailable.')
      if (!row.media_id) {
        // Existing preview recordings remain readable in place.
        const old=db.prepare('SELECT '+type+' AS data FROM jobs WHERE workspace=? AND id=?').get(workspace,id)
        requireThat(old?.data,404,'File unavailable.')
        return Buffer.from(old.data)
      }
      requireThat(row.backend===media.id,503,'This recording uses a different storage location.')
      const length=type==='movie'?row.movie_bytes:row.report_bytes
      const expected=type==='movie'?row.checksum:row.report_sha
      let bytes
      try {bytes=await media.get(row,type,length)}
      catch {requireThat(false,503,'Could not retrieve the recording file.')}
      requireThat(bytes.length===length && sha(bytes)===expected,503,'Recording file failed verification.')
      return bytes
    }
  }
}
