// Emails an export's author once when the export finishes or stops. Each API
// instance sweeps; the notified flag and SKIP LOCKED keep one email per export.
// A result older than a day is marked but not sent, so an outage never mails
// stale news. A cancelled export sends nothing: the author chose that.
const day=24*60*60*1000
const ended=['completed','failed','interrupted']

export function exportNotices(db,deliver,origin,now=Date.now) {
  return async function sweep() {
    const {rows}=await db.query(`UPDATE jobs SET notified=true WHERE id IN (
        SELECT id FROM jobs WHERE NOT notified AND assembly IS NOT NULL AND state=ANY($1)
        ORDER BY ordinal LIMIT 25 FOR UPDATE SKIP LOCKED)
      RETURNING id,workspace,project_id,author,state,seconds,media_full,updated::float8`,[ended])
    for (const job of rows) {
      if (job.updated<now()-day) continue
      const {rows:[who]}=await db.query(`SELECT u.email,u.name,p.name AS project FROM "user" u
        JOIN projects p ON p.workspace=$2 AND p.id=$3 WHERE u.id=$1`,[job.author,job.workspace,job.project_id])
      if (!who) continue
      const studio=origin+'/studio#'+job.workspace+'/'+job.project_id
      const data={name:who.name,project:who.project,finished:job.updated}
      if (job.state==='completed')
        await deliver('ready',who.email,{...data,seconds:job.seconds,url:studio+'/review/'+job.id})
      else await deliver('failed',who.email,{...data,job:job.id,url:studio,
        reason:job.media_full?'storage':job.state,retry:job.media_full?origin+'/':studio+'/assemble'})
    }
    return rows.length
  }
}
