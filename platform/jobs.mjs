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
export function queue(path,now=Date.now) {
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
    CREATE INDEX IF NOT EXISTS pending ON jobs(workspace,target,state,created);
    CREATE UNIQUE INDEX IF NOT EXISTS running ON jobs(workspace,runner) WHERE lease IS NOT NULL;`)
  if (!db.prepare('PRAGMA table_info(jobs)').all().some(c=>c.name==='project_id'))
    db.exec('ALTER TABLE jobs ADD COLUMN project_id TEXT')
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
      // A cancellation or expired lease during asynchronous checks wins.
      const change=db.prepare(`UPDATE jobs SET state='completed',updated=?,report=?,movie=?,seconds=?,checksum=?,lease=NULL,expires=NULL
        WHERE workspace=? AND id=? AND runner=? AND lease=? AND expires>? AND state='uploading'`)
        .run(now(),JSON.stringify(report),movie,report.output.seconds,report.output.sha256,agent.workspace,id,agent.id,lease,now())
      requireThat(change.changes,409,'The recording stopped before upload completed.')
      return get(agent.workspace,id)
    },
    artifact(workspace,id,type) {
      requireThat(['movie','report'].includes(type))
      const row=db.prepare("SELECT "+type+" AS data FROM jobs WHERE workspace=? AND id=? AND state='completed'").get(workspace,id)
      requireThat(row,404,'File unavailable.')
      return Buffer.from(row.data)
    }
  }
}
