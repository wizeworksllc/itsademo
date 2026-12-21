import {randomBytes,randomUUID} from 'node:crypto'
import {row,transaction} from './database.mjs'
import {requireThat,sha} from './jobs.mjs'
import {browserDevices,onlineMs} from './browser-devices.mjs'
import {startupDetail} from './recorder-status.mjs'
import {sendVideo} from './video.mjs'
import {readTabDraft} from '../web/public/model.mjs'

const rights={
  list_scenarios:'read',get_scenario:'read',create_scenario:'edit',update_scenario:'edit',
  list_devices:'record',request_recording:'record',get_recording_status:'record',
  list_recordings:'videos',get_recording:'videos'
}
const phases={
  linking:'Open the website and link its tab using the extension.',
  confirming:'Review the steps and confirm recording in Workspace.',
  starting:'Waiting for the recorder to start.',
  recording:'Keep the linked tab in front and Workspace open.',
  private_sign_in:'Capture is off. Sign in privately, then resume in the extension.',
  finalizing:'The extension is preparing the video.',
  reviewing:'Review the local video and choose Upload and render.',
  uploading:'Keep the review and Workspace tabs open during private upload.',
  local_only:'Download the local video. This take cannot be uploaded by the extension.',
  declined:'The recording was declined on the device.',
  cancelled:'The recording or upload was stopped.',
  failed:'Check the recorder before starting another take.',
  disconnected:'The recording tab or Workspace closed. Check for a local video.'
}
const issues={
  target:'Check the target or dropdown option for this step.',
  sign_in:'Sign-in or verification interrupted playback. Sign in privately.',
  viewport:'Keep the linked tab visible and its size steady.',
  link:'Check the linked tab, extension and Workspace connection.',
  recorder_disconnected:'The recorder disconnected. Check the review tab. Recorder 0.6.1 or later can identify the startup stage.',
  capture:'The browser could not capture the video. Check the recorder tab.',
  format:'A separate MP4 for private upload could not be created. Save the local copy.',
  storage:'Check available Workspace storage and video size.',
  upload:'Check the upload in the review tab before retrying.',
  action:'Playback stopped. Check the last reported step before retrying.'
}
function progress(r){
  if(!r.opened)return {}
  const lastUpdate=Number(r.observed??r.opened)
  const phase=r.phase??'opened'
  const stalled=Date.now()-lastUpdate>90000&&['opened','starting','recording','finalizing','uploading'].includes(phase)
  const startup=startupDetail(r.issue)
  const issue=startup&&!startup.startupFailure?null:r.issue
  return {phase,lastUpdate,...(r.step_index?{step:r.step_index,totalSteps:r.step_total}:{}),
    ...(issue?{issue}:{}),stalled,...startup,
    instructions:startup?.instructions??issues[r.issue]??(stalled?'No recent update. Check the original browser and Workspace before retrying.':
      phases[phase]??'Open the website in the paired browser. Refresh Workspace before the next request for detailed status.')}
}
const day=86400000
const partBytes=512*1024
const cliBusy=`EXISTS(SELECT 1 FROM jobs j WHERE j.workspace=d.workspace AND j.device=d.id
  AND (j.state='queued' OR j.lease IS NOT NULL))`
const valid=id=>typeof id==='string'&&/^[a-f0-9-]{36}$/.test(id)
const fields='id,name,permissions,expires::float8 AS expires,last_used::float8 AS "lastUsed",client IS NOT NULL AS oauth,keep_connected AS "keepConnected"'

// An OAuth grant waits this long on the consent page for its consent.
export const pendingMs=10*60000
// An OAuth grant counts once Better Auth has tied a consent to it.
export const consented=`(c.client IS NULL OR EXISTS(SELECT 1 FROM "oauthConsent" k WHERE k."referenceId"=c.id))`

// A password reset ends every earlier connection. The reset time itself is the
// cut-off, so it holds even when the cleanup after a reset fails.
export const sinceReset=`NOT EXISTS(SELECT 1 FROM account a WHERE a."userId"=c.owner_id
  AND a."providerId"='credential' AND a."updatedAt">to_timestamp(c.created/1000.0))`
// An older grant of the same client in the same workspace, once a newer one
// has its consent. Clients named by a metadata address share one id on every
// computer, so other workspaces keep theirs.
export const replaced=`(c.client IS NOT NULL AND EXISTS(SELECT 1 FROM mcp_connections n JOIN "oauthConsent" k ON k."referenceId"=n.id
  WHERE n.owner_id=c.owner_id AND n.workspace=c.workspace AND n.client=c.client AND (n.created,n.id)>(c.created,c.id)))`

// A grant whose tokens all ended, such as after a stolen refresh token. The
// assistant must sign in again, so Settings must not call it connected. A
// refresh first revokes the old token and then saves the new one, so a token
// counts for five more minutes.
export const spent=`(c.client IS NOT NULL${['oauthAccessToken','oauthRefreshToken'].map(table=>
  ` AND NOT EXISTS(SELECT 1 FROM "${table}" t WHERE t."referenceId"=c.id AND t."expiresAt">now()
    AND (t.revoked IS NULL OR t.revoked>now()-interval '5 minutes'))`).join('')})`

// Keys and OAuth grants share one limit of ten per member and workspace.
// A key has a fingerprint. An OAuth grant has a client and only gets tokens.
export async function addConnection(client,{workspace,owner,name,permissions,days,fingerprint=null,now,oauth}){
  await client.query('SELECT pg_advisory_xact_lock(12,hashtext($1))',[owner])
  await dropConnections(client,`c.owner_id=$1 AND (c.expires<=$2 OR NOT ${consented} AND c.created<=$3)`,[owner,now,now-pendingMs])
  // A new sign-in of the same client takes the place of its older grant, and
  // of a choice in this session that never got its consent. Another computer
  // may be about to approve its own.
  if(oauth)await dropConnections(client,`c.owner_id=$1 AND c.workspace=$2 AND c.client=$3 AND c.session_id=$4 AND NOT ${consented}`,
    [owner,workspace,oauth.client,oauth.session])
  requireThat(!await row(client,`SELECT id FROM mcp_connections WHERE owner_id=$1 AND workspace=$2
    AND ($3::text IS NULL OR client IS DISTINCT FROM $3) OFFSET 9`,owner,workspace,oauth?.client??null),
    409,'Revoke an old connection before creating another.')
  return row(client,`INSERT INTO mcp_connections
    (id,workspace,owner_id,name,fingerprint,permissions,created,expires,client,session_id,keep_connected)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING ${fields}`,
    randomUUID(),workspace,owner,name,fingerprint,[...new Set(['read',...permissions])],now,now+days*day,
    oauth?.client??null,oauth?.session??null,oauth?.keepConnected===true)
}

// Revocation clears pending browser invitations, and for an OAuth grant its
// consent and tokens, so the assistant must ask again.
export async function dropConnections(client,where,params){
  const ids=(await client.query(`SELECT c.id FROM mcp_connections c WHERE ${where} FOR UPDATE OF c`,params)).rows.map(r=>r.id)
  if(!ids.length)return 0
  await client.query(`UPDATE browser_devices b SET request_id=NULL,project=NULL,version=NULL,expires=NULL
    FROM mcp_requests r WHERE r.connection=ANY($1) AND b.workspace=r.workspace AND b.request_id=r.ticket`,[ids])
  for(const table of ['oauthAccessToken','oauthRefreshToken','oauthConsent'])
    await client.query(`DELETE FROM "${table}" WHERE "referenceId"=ANY($1)`,[ids])
  await client.query('DELETE FROM mcp_connections WHERE id=ANY($1)',[ids])
  return ids.length
}

// These operations are only mounted behind the ordinary same-origin, verified
// Workspace session. An assistant cannot issue or upgrade its own credentials.
export async function manageMcp(db,user,action,body){
  const {workspace,id,project,version}=user
  const now=Date.now()
  if(action==='list')return (await db.query(`SELECT ${fields} FROM mcp_connections c
    WHERE workspace=$1 AND owner_id=$2 AND expires>$3 AND ${consented} AND ${sinceReset} ORDER BY created DESC`,[workspace,id,now])).rows
  if(action==='create'){
    const {name,permissions,days}=body
    requireThat(typeof name==='string'&&name.trim()&&name.length<=60&&[7,30,90].includes(days))
    requireThat(Array.isArray(permissions)&&permissions.length<=3&&permissions.every(p=>['edit','record','videos'].includes(p)))
    const key='iad_mcp_'+randomBytes(32).toString('hex')
    return transaction(db,async client=>({...await addConnection(client,{workspace,owner:id,name:name.trim(),
      permissions,days,fingerprint:sha(key),now}),key}))
  }
  if(action==='revoke'){
    requireThat(valid(body.id))
    return transaction(db,async client=>{
      requireThat(await dropConnections(client,'c.workspace=$1 AND c.owner_id=$2 AND c.id=$3',[workspace,id,body.id]),404)
      return {revoked:true}
    })
  }
  if(action==='progress'){
    const {ticket,phase,issue=null,step=null,total=null,sequence}=body
    const startup=startupDetail(issue)
    requireThat(valid(ticket)&&typeof phase==='string'&&Object.hasOwn(phases,phase)&&
      (issue===null||typeof issue==='string'&&Object.hasOwn(issues,issue)||
       startup&&phase===(startup.startupFailure?'failed':'starting'))&&
      Number.isInteger(sequence)&&sequence>0&&sequence<=1000000&&
      (step===null&&total===null||Number.isInteger(step)&&Number.isInteger(total)&&step>0&&total>=step&&total<=6000))
    // Keep newer observations even if an older HTTP request finishes late.
    await db.query(`UPDATE mcp_requests r SET phase=$7,issue=$8,step_index=$9,step_total=$10,
        sequence_no=$11,observed=$3 FROM mcp_connections c
      WHERE c.id=r.connection AND c.owner_id=$1 AND c.workspace=$2 AND c.expires>$3
        AND r.workspace=$2 AND r.ticket=$4 AND r.project=$5 AND r.version=$6
        AND r.kind='browser' AND r.opened>$3-7200000 AND r.sequence_no<$11 AND NOT r.cancelled
        AND (r.job IS NULL OR EXISTS(SELECT 1 FROM jobs WHERE id=r.job AND state='uploading'))`,
      [id,workspace,now,ticket,project,version,phase,issue,step,total,sequence])
    return {received:true}
  }
  if(action==='submitted'){
    requireThat(valid(body.ticket)&&valid(body.job))
    // Only the editor that opened the paired request reports its exact upload.
    // Media remains subject to the independent videos permission.
    await db.query(`UPDATE mcp_requests r SET job=j.id FROM jobs j, mcp_connections c
      WHERE c.id=r.connection AND c.owner_id=$1 AND c.workspace=$2 AND c.expires>$3
        AND r.workspace=$2 AND r.ticket=$4 AND r.project=$5 AND r.version=$6
        AND r.kind='browser' AND r.job IS NULL AND r.opened>$3-7200000
        AND j.workspace=r.workspace AND j.project_id=r.project AND j.author=$1 AND j.id=$7
        AND j.created>=r.opened AND j.target='managed' AND j.live IS NULL AND j.snapshot IS NULL
        AND (j.assembly->>'kind'='browser' OR (j.assembly IS NULL AND j.state='completed'))`,
      [id,workspace,now,body.ticket,project,version,body.job])
    return {received:true}
  }
  requireThat(false,404)
}

// A connection is usable only while its owner still owns the workspace.
const access=where=>`SELECT c.id AS connection,c.workspace,c.owner_id AS id,c.permissions,c.client,w.name
  FROM mcp_connections c JOIN members m ON (m.workspace,m.user_id)=(c.workspace,c.owner_id)
  JOIN "user" u ON u.id=c.owner_id JOIN workspaces w ON w.id=c.workspace
  WHERE ${where} AND c.expires>$2 AND ${sinceReset} AND m.role='owner' AND u."emailVerified"`

export function workspaceMcp({db,origin,mcpOrigin=origin,library,jobs,validate,changed,oauthGrant,oauthScope}){
  const editLink=(w,p)=>origin+'/workspace#'+w+'/'+p+'/edit'
  const summary=(w,j)=>({
    recordingId:j.id,scenarioId:j.project_id,state:j.state,seconds:j.seconds,
    ...(j.state==='completed'?{checksum:j.checksum,
      reviewUrl:origin+'/workspace#'+w+'/'+j.project_id+'/review/'+j.id,
      downloadUrl:mcpOrigin+'/mcp/videos/'+j.id,
      downloadAuth:'Use the MCP bearer key in the Authorization header. For a signed-in human, open reviewUrl and choose Download.'}:{})
  })
  async function video(w,id){
    const job=await row(db,`SELECT id,project_id,state,seconds,checksum FROM jobs
      WHERE workspace=$1 AND id=$2 AND state='completed' AND media_id IS NOT NULL`,w,id)
    requireThat(job,404,'Finished video unavailable in this workspace.')
    return summary(w,job)
  }
  async function status(grant,requestId){
    const r=await row(db,`SELECT r.*,b.request_id AS pending,b.last_seen AS seen,p.version AS current_version,
      a.expires AS approval_expires,a.seen AS approval_seen
      FROM mcp_requests r JOIN projects p ON p.workspace=r.workspace AND p.id=r.project
      LEFT JOIN browser_devices b ON b.workspace=r.workspace AND b.id=r.device
      LEFT JOIN browser_approvals a ON a.ticket=r.ticket
      WHERE r.connection=$1 AND r.request=$2 AND r.workspace=$3`,grant.connection,requestId,grant.workspace)
    requireThat(r,404,'Recording request unavailable.')
    const info={requestId,scenarioId:r.project,version:r.version,deviceType:r.kind,deviceId:r.device,unattended:r.unattended}
    if(r.job){
      const job=await jobs.get(r.workspace,r.job)
      const browser=r.kind==='browser'
      const stalledUpload=browser&&job.state==='uploading'&&r.phase==='failed'&&Number(r.observed)>=job.updated
      return {...info,state:job.state,recordingId:r.job,
        ...(browser?{lastUpdate:Math.max(Number(r.observed||0),job.updated),
          ...(r.step_index?{step:r.step_index,totalSteps:r.step_total}:{}),
          ...(job.state==='uploading'?{stalled:stalledUpload||Date.now()-job.updated>90000,
            ...(stalledUpload?{issue:r.issue,instructions:issues[r.issue]}:{})}:{})}:{}),
        ...(r.kind==='cli'&&['queued','awaiting'].includes(job.state)?
          {instructions:'Review and approve the take in the terminal on the paired computer.'}:{}),
        ...(job.state==='completed'&&grant.permissions.includes('videos')?await video(r.workspace,r.job):{})}
    }
    if(r.cancelled)return {...info,state:'declined'}
    if(r.version!==r.current_version)return {...info,state:'scenario_changed'}
    if(r.opened){
      const detail=progress(r)
      if(Date.now()-Number(r.opened)>7200000&&!['failed','cancelled','declined','local_only','disconnected'].includes(detail.phase))
        return {...info,...detail,state:'no_upload',instructions:'No upload received. Check for a local copy on the device.'}
      return {...info,...detail,state:detail.phase}
    }
    const expires=Number(r.created)+600000
    if(r.unattended){
      const deadline=Math.min(expires,Number(r.approval_expires),Number(r.approval_seen)+onlineMs)
      return deadline>Date.now()?{...info,state:'dispatched',expires:deadline,
        instructions:'Waiting for the preapproved tab to pick up this take.'}:{...info,state:'expired'}
    }
    if(expires<=Date.now()||r.pending!==r.ticket)return {...info,state:'expired'}
    const deviceOnline=Number(r.seen)>Date.now()-onlineMs
    return {...info,state:'awaiting_approval',expires,deviceOnline,checkedInSinceRequest:Number(r.seen)>Number(r.created),reviewUrl:origin+'/workspace#devices/'+r.workspace,
      instructions:deviceOnline?'Review the request on the selected browser, confirm the actions and choose private upload.':
        'This browser has stopped checking in. Open Workspace in the paired profile before the invitation expires.'}
  }
  async function call(grant,tool,args){
    const {workspace:w,id,permissions,connection}=grant
    requireThat(Object.hasOwn(rights,tool)&&permissions.includes(rights[tool]),403,'Permission required.')
    // Serialize writes with revocation. The token never becomes a browser
    // session, a device credential or a cloud runner credential.
    const write=work=>transaction(db,async client=>{
      requireThat(await row(client,access('c.id=$1')+' FOR SHARE OF c,m,u',connection,Date.now()),403,'Reconnect in Workspace Settings.')
      return work(client)
    })
    const {scenarioId:p,deviceId,deviceType,requestId,version,offset}=args
    if(tool==='list_scenarios'||tool==='list_recordings'){
      const scenarios=tool==='list_scenarios'
      const {rows}=scenarios?await db.query(`SELECT id AS "scenarioId",name,version FROM projects
        WHERE workspace=$1 AND draft IS NOT NULL ORDER BY ordinal LIMIT 51 OFFSET $2`,[w,offset]):
        await db.query(`SELECT id,project_id,state,seconds,checksum FROM jobs
          WHERE workspace=$1 AND project_id=$2 AND state NOT IN ('trashed','deleted')
          ORDER BY ordinal DESC LIMIT 51 OFFSET $3`,[w,p,offset])
      return {workspace:grant.name,permissions,nextOffset:rows.length>50?offset+50:null,
        [scenarios?'scenarios':'recordings']:rows.slice(0,50).map(item=>scenarios?item:summary(w,item))}
    }
    if(tool==='get_recording'){
      const recording=await video(w,args.recordingId)
      const {length}=await jobs.movie(w,args.recordingId)
      return {...recording,bytes:length,partBytes,parts:Math.ceil(length/partBytes),
        resourceTemplate:'itsademo://recordings/'+args.recordingId+'/parts/{part}',firstPart:0}
    }
    if(tool==='get_recording_status')return status(grant,requestId)
    if(tool==='list_devices'){
      const browsers=await browserDevices(db,grant,'list',{})
      const {rows}=await db.query(`SELECT id,name,coalesce(last_seen>$3,false) AS online,${cliBusy} AS busy FROM device_links d
        WHERE workspace=$1 AND owner_id=$2 AND token_hash IS NOT NULL AND NOT revoked ORDER BY name,id`,[w,id,Date.now()-6000])
      return {workspace:grant.name,devices:[
        ...browsers.map(d=>({deviceId:d.id,deviceType:'browser',name:d.name,online:d.online,busy:!!d.request||!!d.approval,
          ...(d.approval?.connection===connection&&!d.approval.reserved?{preapproved:{
            scope:d.approval.origin?'device':d.approval.trust?'scenario':'once',
            ...(d.approval.origin?{origin:d.approval.origin}:{scenarioId:d.approval.scenarioId,version:d.approval.version}),
            expires:d.approval.expires}}:{})})),
        ...rows.map(d=>({deviceId:d.id,deviceType:'cli',name:d.name,online:d.online,busy:d.busy}))]}
    }
    const scope=await library.resolve({id},w,p)
    const {selected,revision,draft}=scope
    if(p)requireThat(selected.custom,409,'Choose a saved scenario instead of a built-in sample.')
    const {brand,...project}=draft
    if(tool==='get_scenario')return {scenarioId:p,version:selected.version,project,brand:brand?.name,editUrl:editLink(w,p)}
    if(tool==='create_scenario'||tool==='update_scenario'){
      const edit=tool==='update_scenario'
      let normalized
      try{normalized=readTabDraft(args.project)}catch(error){requireThat(false,422,error.message)}
      if(edit&&brand)normalized.brand=brand
      const saved=await write(client=>library.write(scope,{draft:normalized,version,checkpoint:edit},edit,client))
      if(edit)changed(w,p)
      return {scenarioId:saved.project,version:saved.version,editUrl:editLink(w,saved.project)}
    }
    requireThat(tool==='request_recording',404)
    const unattended=args.unattended===true
    requireThat(!unattended||deviceType==='browser',409,'Only linked browsers support preapproval.')
    const user={workspace:w,id,project:p,version}
    if(deviceType==='cli'&&revision&&version===selected.version)await validate(revision,w)
    await write(async client=>{
      await client.query('SELECT pg_advisory_xact_lock(13,hashtext($1))',[connection])
      const existing=await row(client,'SELECT * FROM mcp_requests WHERE connection=$1 AND request=$2',connection,requestId)
      if(existing){
        requireThat(existing.project===p&&existing.version===version&&existing.device===deviceId&&existing.kind===deviceType&&existing.unattended===unattended,
          409,'This request ID already refers to another take.')
        return
      }
      requireThat(version===selected.version,409,'Read the current scenario before recording.')
      const now=Date.now()
      let ticket,job
      if(deviceType==='browser'){
        try{readTabDraft(project)}catch{requireThat(false,422,'Finish the scenario before recording.')}
        if(unattended){
          requireThat(!project.scenes.some(s=>s.steps.some(step=>step.action==='signIn')),409,'Sign-in needs a supervised recording.')
          requireThat(await row(client,`SELECT id FROM browser_devices WHERE workspace=$1 AND owner_id=$2 AND id=$3
            AND (expires IS NULL OR expires<=$4) FOR UPDATE`,w,id,deviceId,now),409,'Browser unavailable.')
          ticket=randomUUID()
        }else ticket=(await browserDevices(client,user,'send',{id:deviceId,version},now)).request
      }else{
        requireThat(revision?.plan,422,'Choose a browser for sign-in steps or finish this scenario first.')
        requireThat(await row(client,`SELECT id FROM device_links WHERE workspace=$1 AND owner_id=$2
          AND id=$3 AND token_hash IS NOT NULL AND NOT revoked FOR UPDATE`,w,id,deviceId),404,'Computer unavailable.')
        requireThat(!await row(client,`SELECT id FROM device_links d WHERE d.id=$1 AND ${cliBusy}`,deviceId),
          409,'This computer is busy. Wait for the current request to finish.')
        ticket=randomUUID()
        await jobs.publish(w,revision,client)
        const input={target:'device',device:deviceId,revision:revision.id,request:ticket,storage:'workspace',profile:false}
        job=(await jobs.submit(user,input,revision.plan,{},client)).id
      }
      await client.query(`INSERT INTO mcp_requests(connection,request,workspace,project,version,device,kind,ticket,created,job,unattended)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,[connection,requestId,w,p,version,deviceId,deviceType,ticket,now,job,unattended])
      if(unattended)requireThat(await row(client,`UPDATE browser_approvals SET ticket=$6
        WHERE device=$1 AND connection=$2 AND workspace=$3
        AND ((linked_origin IS NULL AND project=$4 AND version=$5)
          OR (trust_id IS NOT NULL AND linked_origin=$9 AND EXISTS (SELECT 1 FROM projects a
            WHERE a.workspace=$3 AND a.id=browser_approvals.project AND a.version=browser_approvals.version)))
        AND ticket IS NULL AND expires>$7 AND seen>$8
        AND EXISTS (SELECT 1 FROM projects WHERE workspace=$3 AND id=$4 AND version=$5)
        RETURNING device`,deviceId,connection,w,p,version,ticket,now,now-onlineMs,new URL(project.url).origin),409,
        'No matching preapproval. Link the tab and preapprove this version for this connection in Workspace.')
    })
    return status(grant,requestId)
  }
  // A pasted key (iad_mcp_) or a Better Auth OAuth access token (iad_at_).
  async function authorize(req){
    const bearer=/^Bearer ([A-Za-z0-9_.~+/=-]{20,512})$/i.exec(req.headers.authorization??'')?.[1]
    if(!bearer)return null
    const now=Date.now()
    let grant
    if(/^iad_mcp_[a-f0-9]{64}$/.test(bearer))grant=await row(db,access('c.fingerprint=$1'),sha(bearer),now)
    else{
      const token=await oauthGrant?.(bearer)
      if(!token)return null
      grant=await row(db,access('c.id=$1')+' AND c.client=$3 AND c.owner_id=$4',token.grant,now,token.client,token.user)
    }
    if(!grant)return null
    // Only authenticated MCP use renews consent. A paired browser's heartbeat
    // and Workspace polling must not keep an idle assistant connected.
    await db.query(`WITH used AS (
        UPDATE mcp_connections SET last_used=$2,
          expires=CASE WHEN keep_connected THEN GREATEST(expires,$4) ELSE expires END
        WHERE id=$1 AND expires>$2 AND (last_used IS NULL OR last_used<$3)
        RETURNING id,expires,keep_connected
      ) UPDATE browser_approvals a SET expires=u.expires FROM used u
        WHERE u.keep_connected AND a.connection=u.id AND a.trust_id IS NOT NULL
          AND a.expires>$2 AND a.seen>$5`,
      [grant.connection,now,now-60000,now+90*day,now-onlineMs])
    return {...grant,call:(tool,args)=>call(grant,tool,args),
      async readPart(uri){
        const match=/^itsademo:\/\/recordings\/([a-f0-9-]{36})\/parts\/(0|[1-9]\d{0,5})$/.exec(uri)
        requireThat(match&&grant.permissions.includes('videos'),403)
        const file=await jobs.movie(grant.workspace,match[1])
        const start=Number(match[2])*partBytes
        requireThat(start<file.length,404)
        const blocks=await Array.fromAsync(file.read(start,Math.min(start+partBytes,file.length)-1))
        return Buffer.concat(blocks).toString('base64')
      }}
  }
  let handle
  return async(req,res)=>{
    if(req.url==='/mcp'||req.url==='/'){
      handle??=(await import('../mcp/server.mjs')).handler(new URL(mcpOrigin),authorize,oauthScope)
      return handle(req,res)
    }
    const match=/^\/mcp\/videos\/([a-f0-9-]{36})$/.exec(req.url)
    requireThat(match&&['GET','HEAD'].includes(req.method),404)
    requireThat(!req.headers.origin||req.headers.origin===mcpOrigin,403)
    const grant=await authorize(req)
    requireThat(grant,401)
    requireThat(grant.permissions.includes('videos'),403)
    const recording=await video(grant.workspace,match[1])
    return sendVideo(req,res,await jobs.movie(grant.workspace,recording.recordingId),'recording-'+match[1]+'.mp4')
  }
}
