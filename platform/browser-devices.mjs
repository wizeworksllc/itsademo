import {validDeviceName,deviceNameHint} from './recorder-status.mjs'
import {randomUUID} from 'node:crypto'
import {row,transaction} from './database.mjs'
import {requireThat,sha} from './jobs.mjs'

const valid=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value)
export const onlineMs=95000
const clear='request_id=NULL,project=NULL,version=NULL,expires=NULL'

// This key proves presence only. Reading a request, viewing a scenario and
// uploading still require a signed-in workspace member.
export async function browserPulse(db,key,now=Date.now()){
  requireThat(valid(key),403)
  const seen=await row(db,`UPDATE browser_devices SET last_seen=$1 WHERE token_hash=$2
    RETURNING coalesce(expires>$1,false) AS pending`,now,sha(key))
  requireThat(seen,404)
  return seen
}

// CLI grants are separate from browser presence keys. Hold the grant until
// the operation commits so revocation and dispatch have a definite order.
export async function cliBrowsers(db,token,action,body,now=Date.now()){
  requireThat(valid(token),403)
  return transaction(db,async client=>{
    const owner=await row(client,`SELECT d.workspace,d.owner_id AS id
      FROM device_links d JOIN members m ON m.workspace=d.workspace AND m.user_id=d.owner_id
      WHERE d.token_hash=$1 AND d.dispatch AND NOT d.revoked AND m.role='owner'
      FOR SHARE OF d,m`,sha(token))
    requireThat(owner&&owner.workspace===body.workspace,403)
    if(action==='browsers'){
      const devices=await browserDevices(client,owner,'list',{},now)
      const {rows:scenarios}=await client.query(`SELECT id,name,version FROM projects
        WHERE workspace=$1 AND draft IS NOT NULL ORDER BY name,id`,[owner.workspace])
      return {browsers:devices.map(({id,name,online,request})=>({id,name,online,busy:!!request})),scenarios}
    }
    requireThat(action==='request'&&typeof body.project==='string'&&Number.isSafeInteger(body.version)&&body.version>0)
    const {project,version}=body
    const {request}=await browserDevices(client,{...owner,project,version},'send',{id:body.id,version},now)
    return {request,expires:now+600000}
  })
}

export async function browserDevices(db,user,action,body,now=Date.now()){
  const {workspace,id:owner,project,version}=user
  const scope=[workspace,owner]
  const unavailable='This browser is offline, busy or no longer paired. Refresh recording devices.'
  if(action==='list'){
    return (await db.query(`SELECT id,name,last_seen::float8 AS seen,last_seen>$3 AS online,
      CASE WHEN expires>$4 THEN json_build_object('id',request_id,'project',project,'version',version,'expires',expires,
        'tracked',EXISTS(SELECT 1 FROM mcp_requests WHERE ticket=request_id)) END AS request
      FROM browser_devices WHERE workspace=$1 AND owner_id=$2 ORDER BY name,id`,[...scope,now-onlineMs,now])).rows
  }
  if(action==='pair'){
    const {name,hash}=body
    requireThat(valid(hash)&&validDeviceName(name),400,deviceNameHint)
    return transaction(db,async client=>{
      await client.query('SELECT pg_advisory_xact_lock(7,hashtext($1))',[workspace])
      const existing=await row(client,'SELECT id FROM browser_devices WHERE workspace=$1 AND owner_id=$2 AND token_hash=$3',...scope,hash)
      if(existing)return existing
      requireThat(!await row(client,'SELECT 1 FROM browser_devices WHERE workspace=$1 AND owner_id=$2 OFFSET 19',...scope),409,'Remove an old browser before pairing another.')
      const created=await row(client,`INSERT INTO browser_devices(workspace,owner_id,id,name,token_hash,last_seen)
        VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING RETURNING id`,...scope,randomUUID(),name,hash,now)
      requireThat(created,409)
      return created
    })
  }
  const {id,request}=body
  requireThat(typeof id==='string'&&id.length===36)
  if(action==='presence'){
    requireThat(valid(body.key),403)
    const seen=await row(db,`UPDATE browser_devices SET last_seen=GREATEST(last_seen,$5)
      WHERE workspace=$1 AND owner_id=$2 AND id=$3 AND token_hash=$4 RETURNING id`,
      ...scope,id,sha(body.key),now)
    requireThat(seen,403)
    return {online:true}
  }
  if(action==='send'){
    requireThat(body.version===version,409,'The scenario changed. Reopen it before sending.')
    const sent=await row(db,`UPDATE browser_devices SET request_id=$4,project=$5,version=$6,expires=$7
      WHERE workspace=$1 AND owner_id=$2 AND id=$3 AND last_seen>$8 AND (expires IS NULL OR expires<=$9)
      AND EXISTS (SELECT 1 FROM projects WHERE workspace=$1 AND projects.id=$5 AND projects.version=$6 AND draft IS NOT NULL)
      RETURNING request_id AS request`,...scope,id,randomUUID(),project,version,now+600000,now-onlineMs,now)
    requireThat(sent,409,unavailable)
    return sent
  }
  if(action==='revoke'){
    requireThat(await row(db,'DELETE FROM browser_devices WHERE workspace=$1 AND owner_id=$2 AND id=$3 RETURNING id',...scope,id),404)
    return {revoked:true}
  }
  if(action==='cancel'||action==='open'){
    requireThat(typeof request==='string'&&request.length===36)
    const proof=action==='open'
    if(proof)requireThat(valid(body.key),403)
    const result=await row(db,`WITH changed AS (UPDATE browser_devices SET ${clear} WHERE workspace=$1 AND owner_id=$2 AND id=$3
      AND request_id=$4 AND expires>$5`+(proof?' AND token_hash=$6 AND project=$7 AND version=$8':'')+` RETURNING id),
      tracked AS (UPDATE mcp_requests SET ${proof?'opened=$5':'cancelled=true'}
        WHERE ticket=$4 AND device IN (SELECT id FROM changed) AND workspace=$1)
      SELECT id FROM changed`,
      ...scope,id,request,now,...(proof?[sha(body.key),project,version]:[]))
    requireThat(result,409,'Request expired, changed or opened elsewhere. Send it again if needed.')
    return result
  }
  requireThat(false,404)
}
