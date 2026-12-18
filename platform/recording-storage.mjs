import { row,transaction } from './database.mjs'
import { requireThat,sha } from './jobs.mjs'

const day=86400000
const pageSize=20

// A saved timeline can differ from every published export. Recoverable
// exports also pin their original takes until their own deletion is final.
async function protectSources(client,workspace,project,id) {
  const take=sha(id)
  const saved=await row(client,`SELECT 1 FROM project_cuts c,
    json_array_elements(c.plan->'clips') clip WHERE c.workspace=$1 AND c.project=$2
    AND clip->>'take'=$3 LIMIT 1`,workspace,project,take)
  requireThat(!saved,409,'This recording is in a saved assembly or video edit. Remove it from the timeline and save the changes first.')
  const used=await row(client,`SELECT j.state FROM jobs j,
    json_array_elements(j.assembly->'clips') clip WHERE j.workspace=$1 AND j.project_id=$2
    AND j.assembly IS NOT NULL AND (j.state IN ('completed','trashed','queued') OR j.lease IS NOT NULL)
    AND clip->>'take'=$3 LIMIT 1`,workspace,project,take)
  requireThat(!used,409,used?.state==='trashed'?'An export in Trash still uses this recording. It stays protected until that export is permanently deleted.':
    used?.state==='completed'?'A saved export still uses this recording. Keep the recording while you need that export.':
    'An export in progress uses this recording. Wait for it to finish or cancel it first.')
}

export function recordingStorage(db,jobs,now=Date.now) {
  async function list({workspace},{trash=false,before=null}) {
    requireThat(typeof trash==='boolean' && (before===null || typeof before==='string' && /^[1-9]\d{0,17}$/.test(before)))
    const totals=await row(db,`SELECT w.trash_days AS days,
      coalesce(sum(f.movie_bytes+f.report_bytes),0)::float8 AS bytes,
      coalesce(sum(f.movie_bytes+f.report_bytes) FILTER (WHERE j.state='trashed'),0)::float8 AS "trashBytes",
      coalesce(sum(f.movie_bytes+f.report_bytes) FILTER (WHERE j.media_id IS DISTINCT FROM f.id),0)::float8 AS pending,
      count(*) FILTER (WHERE j.state='trashed')::int AS trash,
      count(*) FILTER (WHERE j.state='completed')::int AS active
      FROM workspaces w LEFT JOIN recording_files f ON f.workspace=w.id
      LEFT JOIN jobs j ON j.id=f.job AND j.media_id=f.id WHERE w.id=$1 GROUP BY w.id`,workspace)
    const {rows}=await db.query(`SELECT j.id,j.project_id AS project,p.name,j.ordinal::text AS cursor,
      j.media_version AS version,j.updated::float8 AS finished,j.purge_at::float8 AS deadline,
      j.assembly IS NOT NULL AS assembled,j.share_id IS NOT NULL AS shared,j.seconds,f.movie_bytes+f.report_bytes AS bytes
      FROM jobs j JOIN recording_files f ON f.id=j.media_id JOIN projects p ON p.id=j.project_id
      WHERE j.workspace=$1 AND j.state=$2 AND ($3::bigint IS NULL OR j.ordinal<$3)
      ORDER BY j.ordinal DESC LIMIT $4`,[workspace,trash?'trashed':'completed',before,pageSize+1])
    const items=rows.slice(0,pageSize)
    return {...totals,limit:jobs.byteLimit,items,next:rows.length>pageSize?items.at(-1).cursor:null}
  }
  async function change(user,action,body) {
    const {workspace}=user
    const {project,id,version,days}=body
    const result=await transaction(db,async client=>{
      const settings=await row(client,`SELECT w.trash_days AS days FROM workspaces w JOIN members m ON m.workspace=w.id
        WHERE w.id=$1 AND m.user_id=$2 AND m.role='owner' FOR UPDATE OF w FOR SHARE OF m`,workspace,user.id)
      requireThat(settings,403)
      if (action==='policy') {
        requireThat([7,30,90].includes(days))
        requireThat(settings.days===body.previous,409,'Trash settings changed. Reopen storage to review them.')
        await client.query('UPDATE workspaces SET trash_days=$2 WHERE id=$1',[workspace,days])
        return {days}
      }
      requireThat(['trash','restore','delete'].includes(action) && typeof project==='string' &&
        typeof id==='string' && Number.isSafeInteger(version))
      if (action==='trash')
        await client.query('SELECT id FROM projects WHERE workspace=$1 AND id=$2 FOR UPDATE',[workspace,project])
      const file=await row(client,`SELECT state,media_version,purge_at,assembly IS NOT NULL AS assembled
        FROM jobs WHERE workspace=$1 AND project_id=$2 AND id=$3 AND media_id IS NOT NULL FOR UPDATE`,workspace,project,id)
      requireThat(file,404,'This video is no longer available.')
      requireThat(file.media_version===version,409,'This video changed. Reopen storage and try again.')
      let state,deadline=null
      if (action==='trash') {
        requireThat(file.state==='completed' && days===settings.days,409,'The video or trash settings changed. Reopen storage and try again.')
        if (!file.assembled) await protectSources(client,workspace,project,id)
        state='trashed'
        deadline=now()+days*day
      } else {
        requireThat(file.state==='trashed',409,'This video is no longer in Trash.')
        if (action==='restore') requireThat(file.purge_at>now(),410,'The recovery period has ended.')
        state=action==='restore'?'completed':'deleted'
      }
      await client.query(`UPDATE jobs SET state=$2,purge_at=$3,media_version=media_version+1,
        media_id=CASE WHEN $2='deleted' THEN NULL ELSE media_id END WHERE id=$1`,[id,state,deadline])
      return {state,deadline}
    })
    if (result.state==='deleted') await jobs.cleanup(id).catch(()=>console.warn('Video removal pending cleanup.'))
    return result
  }
  return {list,change}
}
