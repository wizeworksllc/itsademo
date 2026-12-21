import {randomUUID} from 'node:crypto'
import {row,transaction} from './database.mjs'
import {sha,requireThat} from './jobs.mjs'
import {readTabDraft} from '../web/public/model.mjs'

// Raw video is a private, temporary worker input. It is never the published
// media_id and cannot be fetched through review, sharing or library endpoints.
const blockSize=512*1024
const ttl=300000
const options=['embedded','zoom','highlights','captions']
function renderPlan(draft,body){
  // A native phone capture has no browser actions or synthetic step times.
  if(body.screen===true){
    requireThat(body.marks===undefined&&body.settings===undefined,422)
    return {kind:'browser',screen:true,scenes:[],settings:{embedded:false,zoom:false,highlights:false,captions:false}}
  }
  const {brand,...fields}=draft
  let saved
  try{saved=readTabDraft(fields)}catch{requireThat(false,422,'Save a valid scenario before recording.')}
  const {marks,settings}=body
  requireThat(settings&&options.every(k=>typeof settings[k]==='boolean')&&
    Array.isArray(marks)&&marks.length>0&&marks.length<=1000,422)
  let last=0,n=0
  const scenes=saved.scenes.map(scene=>{
    const steps=[]
    for(const s of scene.steps){
      if(s.action==='signIn')continue
      const {at,box}=marks[n++]??{}
      requireThat(Number.isInteger(at)&&at>=last&&at<=600000,422,'Check the video timing or shorten the scenario.')
      last=at
      if(box!==undefined)requireThat(Array.isArray(box)&&box.length===4&&box.every(v=>Number.isFinite(v)&&v>=0&&v<=1)&&
        box[2]>0&&box[3]>0&&box[0]+box[2]<=1.001&&box[1]+box[3]<=1.001,422)
      steps.push({action:s.action,at,box})
    }
    return {name:scene.name,line:settings.captions?scene.line:'',steps}
  }).filter(s=>s.steps.length)
  requireThat(n===marks.length,409,'The saved steps do not match this recording.')
  // Marks are starts. Keep the saved final wait plus the recorder's
  // 850 ms closing hold (extension/worker.js), never a client-supplied end.
  const final=saved.scenes.at(-1).steps.at(-1)
  const closingHoldMs=final.action==='pause'?final.duration+850:final.action==='wide'?850:0
  return {kind:'browser',brand:brand?.id,scenes,closingHoldMs,settings:Object.fromEntries(options.map(k=>[k,settings[k]]))}
}
export function browserUploads(db,jobs,media){
  async function begin(user,draft,body){
    const {id:author,workspace,project,version}=user
    const {bytes,checksum,request}=body
    requireThat(typeof request==='string'&&/^[a-f0-9-]{36}$/.test(request)&&
      Number.isSafeInteger(bytes)&&bytes>8&&bytes<=256*1024**2&&typeof checksum==='string'&&/^[a-f0-9]{64}$/.test(checksum),422)
    const plan=renderPlan(draft,body)
    // The draft already pins the hold. Keep the existing upload identity
    // so a request begun before this release can resume across the rollout.
    const {closingHoldMs,...identity}=plan
    const revision=sha('browser:'+JSON.stringify({draft,plan:identity,checksum}))
    return transaction(db,async client=>{
      await client.query('SELECT pg_advisory_xact_lock(5,hashtext($1))',[workspace])
      if(body.device!==undefined)requireThat(typeof body.device==='string'&&await row(client,
        'SELECT id FROM browser_devices WHERE workspace=$1 AND owner_id=$2 AND id=$3 FOR SHARE',workspace,author,body.device),
        409,'This pairing was removed. Review the video before uploading.')
      const existing=await row(client,'SELECT id,state,revision,project_id,assembly FROM jobs WHERE workspace=$1 AND author=$2 AND request=$3',workspace,author,request)
      if(existing){
        requireThat(existing.project_id===project&&existing.revision===revision,409,'Start a fresh recording for changed settings.')
        if(existing.state==='completed'||existing.state==='queued'||existing.state==='rendering'||existing.state==='uploading'&&existing.assembly?.source?.ready)
          return {id:existing.id,queued:true}
        requireThat(existing.state==='uploading',409,'This upload ended. Start a new upload.')
        const file=await row(client,'SELECT cardinality(block_hashes) AS next FROM recording_files WHERE id=$1',existing.assembly.source.id)
        return {id:existing.id,blockSize,next:file.next}
      }
      const current=await row(client,'SELECT version FROM projects WHERE workspace=$1 AND id=$2 FOR SHARE',workspace,project)
      requireThat(current?.version===version&&version===body.version,409,'The saved scenario changed. Record the new version before uploading.')
      requireThat(!await row(client,`SELECT 1 FROM jobs WHERE workspace=$1 AND assembly->>'kind'='browser'
        AND (lease IS NOT NULL OR state='queued') OFFSET 2`,workspace),409,'Finish another browser render first.')
      requireThat(await jobs.fits(client,workspace,bytes),413,'Not enough workspace storage for this video.')
      const id=randomUUID(),key=randomUUID(),now=Date.now()
      plan.source={id:key,checksum,bytes}
      await client.query(`INSERT INTO revisions(workspace,id,project,draft) VALUES($1,$2,'studio',$3) ON CONFLICT DO NOTHING`,
        [workspace,revision,JSON.stringify(draft)])
      await client.query(`INSERT INTO jobs(id,workspace,project_id,author,request,revision,target,state,created,updated,runner,lease,expires,assembly)
        VALUES($1,$2,$3,$4,$5,$6,'managed','uploading',$7,$7,$8,$9,$10,$11)`,
        [id,workspace,project,author,request,revision,now,'tab-'+id,randomUUID(),now+ttl,JSON.stringify(plan)])
      await client.query(`INSERT INTO recording_files(id,workspace,job,backend,movie_bytes,report_bytes,report_sha,block_size,movie_sha)
        VALUES($1,$2,$3,$4,$5,0,'',$6,$7)`,[key,workspace,id,media.id,bytes,blockSize,checksum])
      // Associate the exact upload atomically, before any chunks arrive. A missing,
      // expired or revoked assistant connection never blocks a normal private upload.
      if(typeof body.ticket==='string'&&/^[a-f0-9-]{36}$/.test(body.ticket)&&body.screen!==true){
        await client.query(`UPDATE mcp_requests r SET job=$7,phase='uploading',observed=$3,issue=NULL
          FROM mcp_connections c WHERE c.id=r.connection AND c.owner_id=$1 AND c.workspace=$2 AND c.expires>$3
          AND r.workspace=$2 AND r.ticket=$4 AND r.project=$5 AND r.version=$6
          AND r.kind='browser' AND r.opened>$3-7200000 AND NOT r.cancelled
          AND (r.job IS NULL OR EXISTS(SELECT 1 FROM jobs WHERE id=r.job AND state IN ('failed','interrupted','cancelled')))`,
          [author,workspace,now,body.ticket,project,version,id])
      }
      return {id,blockSize,next:0}
    })
  }
  return async function upload(user,draft,action,body,headers){
    if(action==='begin')return begin(user,draft,body)
    const id=headers['x-tab-job']
    requireThat(typeof id==='string'&&['part','finish','cancel'].includes(action))
    const {workspace,project,id:author}=user
    const job=await row(db,`UPDATE jobs SET expires=$1 WHERE id=$2 AND workspace=$3 AND project_id=$4 AND author=$5
      AND runner=$6 AND state='uploading' AND expires>$7 AND assembly->>'kind'='browser' RETURNING lease,assembly`,
      Date.now()+ttl,id,workspace,project,author,'tab-'+id,Date.now())
    requireThat(job,409,'Upload expired or already submitted. Check the production queue.')
    const agent={workspace,id:'tab-'+id,render:true}
    const key=job.assembly.source.id
    if(action==='part')return jobs.part(agent,id,job.lease,key,Number(headers['x-tab-part']),sha(body),body)
    if(action==='cancel'){
      await jobs.progress(agent,id,job.lease,{state:'failed'})
      return {}
    }
    const file=await row(db,'SELECT * FROM recording_files WHERE id=$1 AND job=$2 AND workspace=$3 AND backend=$4',key,id,workspace,media.id)
    requireThat(file&&file.block_hashes.length===Math.ceil(file.movie_bytes/blockSize),409,'Upload incomplete.')
    await media.commit(file)
    job.assembly.source.ready=true
    await transaction(db,async client=>{
      const changed=await row(client,`UPDATE jobs SET state='queued',runner=NULL,lease=NULL,expires=NULL,updated=$1,assembly=$2
        WHERE id=$3 AND lease=$4 AND state='uploading' AND expires>$1 RETURNING id`,Date.now(),JSON.stringify(job.assembly),id,job.lease)
      requireThat(changed,409)
      // Release the one active block upload slot for the rendered output.
      await client.query('UPDATE recording_files SET block_size=NULL WHERE id=$1',[key])
    })
    await media.clear?.(file).catch(()=>{})
    return {id,queued:true}
  }
}
