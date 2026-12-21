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
      return {browsers:devices.map(({id,name,online,request,approval})=>({id,name,online,busy:!!request||!!approval})),scenarios}
    }
    requireThat(action==='request'&&typeof body.project==='string'&&Number.isSafeInteger(body.version)&&body.version>0)
    const {project,version}=body
    const {request}=await browserDevices(client,{...owner,project,version},'send',{id:body.id,version},now)
    return {request,expires:now+600000}
  })
}

// An authenticated owner, a paired profile and an in-memory tab nonce
// are all needed. The MCP bearer can reserve a take but never arm a tab.
async function approval(db,user,action,body,now){
  const {workspace:w,id:owner,project:p,version:v}=user
  const {id,key,nonce,connection}=body
  requireThat(valid(key)&&typeof nonce==='string'&&/^[a-f0-9-]{36}$/.test(nonce),403)
  requireThat(typeof connection==='string'&&body.version===v,409,'Scenario changed. Review the saved steps again.')
  return transaction(db,async client=>{
    const grant=await row(client,`SELECT expires FROM mcp_connections WHERE id=$1 AND workspace=$2
      AND owner_id=$3 AND expires>$4 AND 'record'=ANY(permissions) FOR SHARE`,connection,w,owner,now)
    requireThat(grant,403,'Choose an active MCP connection with recording access.')
    const device=await row(client,`UPDATE browser_devices SET last_seen=GREATEST(last_seen,$5)
      WHERE workspace=$1 AND owner_id=$2 AND id=$3 AND token_hash=$4 RETURNING expires`,w,owner,id,sha(key),now)
    requireThat(device,403)
    const params=[id,connection,w,p,v,sha(nonce)]
    if(action==='disarm'){
      const old=await row(client,`DELETE FROM browser_approvals WHERE device=$1 AND nonce_hash=$2 RETURNING ticket`,id,sha(nonce))
      if(old?.ticket)await client.query('UPDATE mcp_requests SET cancelled=true WHERE ticket=$1',[old.ticket])
      return {stopped:true}
    }
    const anchor=await row(client,`SELECT draft->>'url' AS url FROM projects
      WHERE workspace=$1 AND id=$2 AND version=$3 AND draft IS NOT NULL FOR SHARE`,w,p,v)
    requireThat(Number(device.expires)<=now&&anchor,409,'Review the current version in an available browser.')
    if(action==='arm'){
      let trust,origin=null
      if(body.remember!==undefined){
        requireThat(['scenario','device'].includes(body.remember)&&!body.trust)
        const specific=body.remember==='scenario'
        // One explicit policy per browser. Replacement requires revoking the prior one.
        await client.query(`DELETE FROM browser_trust t WHERE device=$1 AND
          (NOT EXISTS(SELECT 1 FROM mcp_connections c WHERE c.id=t.connection AND c.expires>$2)
           OR (scope='scenario' AND NOT EXISTS(SELECT 1 FROM projects p WHERE p.workspace=t.workspace AND p.id=t.project AND p.version=t.version)))`,[id,now])
        trust=await row(client,`INSERT INTO browser_trust(id,device,connection,workspace,scope,project,version)
          VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(device) DO NOTHING RETURNING id,scope`,
          randomUUID(),id,connection,w,body.remember,specific?p:null,specific?v:null)
        requireThat(trust,409,'Remove existing trust in Recording devices before changing it.')
      }else if(body.trust!==undefined){
        requireThat(typeof body.trust==='string')
        trust=await row(client,`SELECT id,scope FROM browser_trust WHERE device=$1 AND connection=$2
          AND workspace=$3 AND id=$4 AND (scope='device' OR (project=$5 AND version=$6)) FOR SHARE`,
          id,connection,w,body.trust,p,v)
        requireThat(trust,409,'Saved trust ended. Review the recording again.')
      }
      if(trust?.scope==='device'){
        origin=URL.parse(anchor.url)?.origin
        requireThat(origin&&origin===body.origin,409,'Link the saved website again.')
      }
      const expires=trust?Number(grant.expires):Math.min(now+1800000,Number(grant.expires))
      requireThat(await row(client,`INSERT INTO browser_approvals(device,connection,workspace,project,version,nonce_hash,expires,seen,trust_id,linked_origin)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$10,$11)
        ON CONFLICT(device) DO UPDATE SET connection=$2,workspace=$3,project=$4,version=$5,nonce_hash=$6,expires=$7,seen=$8,ticket=NULL,trust_id=$10,linked_origin=$11
        WHERE browser_approvals.expires<=$8 OR browser_approvals.seen<=$9
          OR (browser_approvals.project=$4 AND browser_approvals.version<>$5)
          OR (browser_approvals.trust_id=$10 AND browser_approvals.ticket IS NULL)
        RETURNING device`,...params,expires,now,now-onlineMs,trust?.id??null,origin),409,'Cancel the existing preapproval in the original tab first.')
      return {expires,trust:trust?.id}
    }
    const a=await row(client,`UPDATE browser_approvals SET seen=$7
      WHERE device=$1 AND connection=$2 AND workspace=$3 AND project=$4 AND version=$5 AND nonce_hash=$6
      AND expires>$7 AND seen>$8 RETURNING ticket,linked_origin,trust_id`,...params,now,now-onlineMs)
    requireThat(a,409,'Preapproval expired or was cancelled.')
    if(!a.ticket)return {waiting:true}
    const take=await row(client,`UPDATE mcp_requests SET opened=$5,phase='starting',observed=$5
      WHERE device=$1 AND connection=$2 AND workspace=$3 AND ticket=$4
      AND unattended AND NOT cancelled AND opened IS NULL AND created>$6 RETURNING project,version`,
      id,connection,w,a.ticket,now,now-600000)
    requireThat(take,409,'Recording request expired.')
    if(!a.linked_origin)requireThat(take.project===p&&take.version===v,409)
    let draft
    if(a.trust_id){
      const target=await row(client,`SELECT draft FROM projects WHERE workspace=$1 AND id=$2 AND version=$3 FOR SHARE`,
        w,take.project,take.version)
      requireThat(target?.draft&&(!a.linked_origin||URL.parse(target.draft.url)?.origin===a.linked_origin),409,'Scenario changed. Link the website again.')
      const {brand,...saved}=target.draft
      draft=saved
    }
    await client.query('DELETE FROM browser_approvals WHERE device=$1',[id])
    return {ticket:a.ticket,...(draft?{...take,draft}:{})}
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
      ,(SELECT json_build_object('scenarioId',a.project,'version',a.version,'expires',a.expires,
          'connection',a.connection,'reserved',a.ticket IS NOT NULL,'origin',a.linked_origin,'trust',a.trust_id)
        FROM browser_approvals a JOIN projects p ON p.workspace=a.workspace AND p.id=a.project AND p.version=a.version
        WHERE a.device=b.id AND a.expires>$4 AND a.seen>$3) AS approval,
        (SELECT json_build_object('id',t.id,'scope',t.scope,'connection',t.connection,'name',c.name,
          'scenarioId',t.project,'version',t.version,'expires',c.expires,'keepConnected',c.keep_connected)
        FROM browser_trust t JOIN mcp_connections c ON c.id=t.connection
        WHERE t.device=b.id AND t.workspace=b.workspace AND c.owner_id=b.owner_id AND c.expires>$4
          AND (t.scope='device' OR EXISTS(SELECT 1 FROM projects p WHERE p.workspace=t.workspace AND p.id=t.project AND p.version=t.version))) AS trust
      FROM browser_devices b WHERE workspace=$1 AND owner_id=$2 ORDER BY name,id`,[...scope,now-onlineMs,now])).rows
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
  if(['arm','poll','disarm'].includes(action))return approval(db,user,action,body,now)
  if(action==='untrust'){
    requireThat(typeof body.trust==='string')
    return transaction(db,async client=>{
      requireThat(await row(client,'SELECT id FROM browser_devices WHERE workspace=$1 AND owner_id=$2 AND id=$3 FOR UPDATE',...scope,id),404)
      await client.query(`UPDATE mcp_requests SET cancelled=true WHERE opened IS NULL AND ticket IN
        (SELECT ticket FROM browser_approvals WHERE device=$1 AND trust_id=$2)`,[id,body.trust])
      requireThat(await row(client,'DELETE FROM browser_trust WHERE device=$1 AND id=$2 RETURNING id',id,body.trust),404)
      return {revoked:true}
    })
  }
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
    if(!db.release)return transaction(db,client=>browserDevices(client,user,action,body,now))
    // Serialize manual dispatch with the linked tab reserving this device.
    requireThat(await row(db,'SELECT id FROM browser_devices WHERE workspace=$1 AND owner_id=$2 AND id=$3 FOR UPDATE',...scope,id),409,unavailable)
    const sent=await row(db,`UPDATE browser_devices SET request_id=$4,project=$5,version=$6,expires=$7
      WHERE workspace=$1 AND owner_id=$2 AND id=$3 AND last_seen>$8 AND (expires IS NULL OR expires<=$9)
      AND NOT EXISTS (SELECT 1 FROM browser_approvals a JOIN projects p ON p.workspace=a.workspace AND p.id=a.project AND p.version=a.version
        WHERE a.device=$3 AND a.seen>$8 AND a.expires>$9)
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
