import { setTimeout as wait } from 'node:timers/promises'

// A completed cloud recording can finish after the author closes Studio.
// Keep unsuccessful private previews quiet and never publish their frames.
// Each API instance sweeps; the notified flag and SKIP LOCKED keep one email
// per job. A result older than a day is marked but not sent, so an outage
// never mails stale news. A cancelled job sends nothing: the author chose that.
const day=24*60*60*1000
const ended=['completed','failed','interrupted']

// Only public, signed-out recordings may use a hosted preview URL.
export function notices(db,deliver,origin,{now=Date.now,picture=async()=>null,inline}={}) {
  async function still(job) {
    if (job.shared && !job.private_start) return picture(job.workspace,job.id).catch(()=>{
      console.warn('No public preview picture for this email.')
      return null
    })
    for (let attempt=0;;attempt++) {
      try {
        const image=await inline(job.workspace,job.id)
        if (!Buffer.isBuffer(image) || !image.length) throw Error('Missing inline still')
        return image
      } catch (error) {
        if (attempt>=2) throw error
        await wait(1000*2**attempt)
      }
    }
  }
  async function tell(job) {
    const image=job.state==='completed'?await still(job):null
    // Check membership after preparing the frame. Forwarded copies of an
    // inline attachment cannot be revoked once the message has been sent.
    const {rows:[who]}=await db.query(`SELECT u.email,u.name,p.name AS project FROM "user" u
      JOIN members m ON m.user_id=u.id AND m.workspace=$2
      JOIN projects p ON p.workspace=m.workspace AND p.id=$3 WHERE u.id=$1 AND u."emailVerified"`,[job.author,job.workspace,job.project_id])
    if (!who) throw Error('Missing recipient')
    const send=(kind,data)=>deliver(kind,who.email,data,'job/'+job.id)
    const path='#'+job.workspace+'/'+job.project_id
    const workspace=origin+'/workspace'+path
    const studio=workspace+'/edit'
    const data={name:who.name,project:who.project,finished:job.updated}
    if (job.state==='completed') {
      const shared={...data,seconds:job.seconds,url:workspace+'/review/'+job.id,image,
        visibility:job.shared?'Public · Anyone with the link':'Private · Workspace only'}
      return job.export?send('ready',shared):send('recording',{...shared,studio})
    }
    if (job.export) return send('failed',{...data,job:job.id,url:studio,
      reason:job.media_full?'storage':job.state,retry:job.media_full?workspace+'/recordings':workspace+'/assemble'+(job.edit_source?'/'+job.edit_source:'')})
    return send('recordingFailed',{...data,job:job.id,live:job.live,url:job.media_full?workspace+'/recordings':studio,
      reason:job.media_full?'storage':job.blocked?'blocked':job.state})
  }
  return async function sweep() {
    const {rows}=await db.query(`UPDATE jobs SET notified=true WHERE id IN (
        SELECT id FROM jobs WHERE NOT notified AND state=ANY($1)
          AND (assembly IS NOT NULL OR (target='managed' AND (controller IS NULL OR state='completed')))
        ORDER BY ordinal LIMIT 25 FOR UPDATE SKIP LOCKED)
      RETURNING id,workspace,project_id,author,state,seconds,media_full,edit_source,updated::float8,
        assembly IS NOT NULL AS export,controller IS NOT NULL AS private_start,share_id IS NOT NULL AS shared,
        (site_blocked OR live_blocked) AS blocked,live IS NOT NULL AS live`,[ended])
    for (const job of rows.sort((a,b)=>a.updated-b.updated)) {
      if (job.updated<now()-day) continue
      // The job is already marked. One failure must not stop the others.
      const result=await tell(job).then(()=>'accepted',()=>{
        console.error('Could not send a job email.')
        return 'failed'
      })
      await db.query('UPDATE jobs SET notice_result=$1 WHERE id=$2',[result,job.id])
    }
    return rows.length
  }
}
