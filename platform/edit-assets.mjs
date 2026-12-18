import {row,transaction} from './database.mjs'
import {requireThat,sha} from './jobs.mjs'
import {assetsOf} from './render-plan.mjs'
import {randomUUID} from 'node:crypto'

const MiB=1024**2
export function editAssets(db,media){
 async function put({workspace,project},kind,data){
  requireThat(data.length>0 && data.length<=32*MiB,413,'Choose a shorter track.')
  if(kind==='audio')requireThat(data.length%4===0)
  else requireThat(kind==='image'&&data.length>=33&&data.length<=4*MiB&&
    data.subarray(0,16).toString('hex')==='89504e470d0a1a0a0000000d49484452'&&
    [16,20].every(i=>data.readUInt32BE(i)>0&&data.readUInt32BE(i)<=1920),422,'Choose a smaller image.')
  const digest=sha(data),ref={workspace,job:project,id:randomUUID()}
  let uploaded=false,expired=[]
  try{
  await transaction(db,async client=>{
   await client.query('SELECT id FROM projects WHERE workspace=$1 AND id=$2 FOR UPDATE',[workspace,project])
   const exists=await row(client,'UPDATE edit_assets SET added=now() WHERE workspace=$1 AND project=$2 AND kind=$3 AND digest=$4 RETURNING media_id',workspace,project,kind,digest)
   if(!exists){
    // Never reclaim a saved edit or an active export. Allow time for undo
    // and for an open editor to finish attaching an import.
    expired=(await client.query(`DELETE FROM edit_assets a WHERE workspace=$1 AND project=$2 AND added < now()-interval '24 hours'
      AND NOT EXISTS (SELECT 1 FROM project_cuts c WHERE c.workspace=$1 AND c.project=$2 AND strpos(c.plan::text,a.digest)>0)
      AND NOT EXISTS (SELECT 1 FROM jobs j WHERE j.workspace=$1 AND j.project_id=$2 AND j.assembly IS NOT NULL
        AND (j.state='queued' OR j.lease IS NOT NULL) AND strpos(j.assembly::text,a.digest)>0) RETURNING media_id`,[workspace,project])).rows
    const {used}=await row(client,'SELECT coalesce(sum(bytes),0)::int AS used FROM edit_assets WHERE workspace=$1 AND project=$2',workspace,project)
    requireThat(used+data.length<=128*MiB,413,'This scenario has reached its 128 MiB editing media limit. Remove unused tracks and retry tomorrow.')
    await media.put(ref,'edit',data)
    uploaded=true
    await client.query('INSERT INTO edit_assets(workspace,project,kind,digest,media_id,bytes) VALUES($1,$2,$3,$4,$5,$6)',[workspace,project,kind,digest,ref.id,data.length])
   }
  })
  }catch(error){
   if(uploaded)await media.remove(ref,'edit').catch(()=>{})
   throw error
  }
  for(const {media_id:id} of expired)await media.remove({...ref,id},'edit').catch(()=>console.warn('Failed to remove expired edit media.'))
  return {digest}
 }
 async function get({workspace,project},kind,digest){
  requireThat(typeof digest==='string'&&/^[0-9a-f]{64}$/.test(digest))
  const asset=await row(db,'SELECT media_id,bytes FROM edit_assets WHERE workspace=$1 AND project=$2 AND kind=$3 AND digest=$4',workspace,project,kind,digest)
  requireThat(asset,404,'Edit media unavailable in this scenario.')
  const data=await media.get({workspace,job:project,id:asset.media_id},'edit',asset.bytes)
  requireThat(sha(data)===digest,409,'Edit media changed. Add the file again.')
  return data
 }
 async function verify({workspace,project},plan,client=db){
  const refs=assetsOf(plan)
  if(!refs.length)return
  const {rows}=await client.query('SELECT digest,kind,bytes AS size FROM edit_assets WHERE workspace=$1 AND project=$2 AND digest=ANY($3::text[])',[workspace,project,refs.map(r=>r.digest)])
  for(const ref of refs)requireThat(rows.some(r=>r.digest===ref.digest&&r.kind===ref.kind&&(!ref.size||ref.size===r.size)),422,'Missing or invalid media. Add the file again.')
 }
 return {put,get,verify}
}
