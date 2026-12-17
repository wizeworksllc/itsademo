// Emails the author once when an export, or a cloud take nobody watched live,
// finishes or stops. A take watched live sends nothing: its author saw it.
// Each API instance sweeps; the notified flag and SKIP LOCKED keep one email
// per job. A result older than a day is marked but not sent, so an outage
// never mails stale news. A cancelled job sends nothing: the author chose that.
const day=24*60*60*1000
const ended=['completed','failed','interrupted']

// picture(workspace, id) returns a public preview picture link, or null.
export function notices(db,deliver,origin,{now=Date.now,picture=async()=>null}={}) {
  async function tell(job) {
    const {rows:[who]}=await db.query(`SELECT u.email,u.name,p.name AS project FROM "user" u
      JOIN projects p ON p.workspace=$2 AND p.id=$3 WHERE u.id=$1`,[job.author,job.workspace,job.project_id])
    if (!who) return
    const studio=origin+'/studio#'+job.workspace+'/'+job.project_id
    const data={name:who.name,project:who.project,finished:job.updated}
    if (job.state==='completed') {
      const image=await picture(job.workspace,job.id).catch(()=>{
        console.warn('No preview picture for this email. It shows a drawn screen.')
        return null
      })
      const shared={...data,seconds:job.seconds,url:studio+'/review/'+job.id,image}
      return job.export?deliver('ready',who.email,shared):deliver('recording',who.email,{...shared,studio})
    }
    if (job.export) return deliver('failed',who.email,{...data,job:job.id,url:studio,
      reason:job.media_full?'storage':job.state,retry:job.media_full?origin+'/studio':studio+'/assemble'})
    return deliver('recordingFailed',who.email,{...data,job:job.id,live:job.live,url:job.media_full?origin+'/studio':studio,
      reason:job.media_full?'storage':job.blocked?'blocked':job.state})
  }
  return async function sweep() {
    const {rows}=await db.query(`UPDATE jobs SET notified=true WHERE id IN (
        SELECT id FROM jobs WHERE NOT notified AND state=ANY($1)
          AND (assembly IS NOT NULL OR (target='managed' AND controller IS NULL))
        ORDER BY ordinal LIMIT 25 FOR UPDATE SKIP LOCKED)
      RETURNING id,workspace,project_id,author,state,seconds,media_full,updated::float8,
        assembly IS NOT NULL AS export,(site_blocked OR live_blocked) AS blocked,live IS NOT NULL AS live`,[ended])
    for (const job of rows.sort((a,b)=>a.updated-b.updated)) {
      if (job.updated<now()-day) continue
      // The job is already marked. One failure must not stop the others.
      await tell(job).catch(()=>console.error('Could not prepare a job email.'))
    }
    return rows.length
  }
}
