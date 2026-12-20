import { randomUUID } from 'node:crypto'
import { row,transaction } from './database.mjs'
import { requireThat } from './jobs.mjs'
import { forma,presentation } from './forma.mjs'
import { customRevision,projectDraft } from './custom.mjs'
import { resourcePolicy } from './live-sites.mjs'

// A null draft represents the original, strictly reconstructed runner sample.
// Workspace projects may be incomplete and must never fall back to running Forma.
function studioFields(input,origin) {
  let draft
  try {draft=projectDraft(input)}
  catch (error) {requireThat(false,400,error.message)}
  const address=URL.parse(draft.url)
  requireThat(!address?.username && !address?.password,400,'Remove credentials from the starting URL.')
  const json=JSON.stringify(draft)
  requireThat(Buffer.byteLength(json)<=2_000_000,413,'Keep workspace drafts under 2 MB.')
  const example=draft.scenes[1]?.steps[2]?.input
  if (example) {
    try {
      const style=presentation(draft)
      const expected=forma(origin,draft.name,example,style)
      if (JSON.stringify(expected.draft)===json) return {name:draft.name,example,json:null,style,brand:draft.brand}
    } catch (error) {if (error.status!==400) throw error}
  }
  return {name:draft.name.trim() || 'Untitled demo',example:'',json,brand:draft.brand}
}

export function workspaces(db,origin,brands) {
  const list=async (client,user)=>(await client.query(`SELECT w.id,w.name,m.role
    FROM members m JOIN workspaces w ON w.id=m.workspace
    WHERE m.user_id=$1 ORDER BY m.ordinal`,[user])).rows

  async function insert(client,user,name) {
    requireThat(typeof name==='string' && name.trim() && name.length<=60,400,'Choose a workspace name up to 60 characters.')
    const workspace=randomUUID()
    await client.query('INSERT INTO workspaces(id,name) VALUES($1,$2)',[workspace,name.trim()])
    await client.query("INSERT INTO members(workspace,user_id,role) VALUES($1,$2,'owner')",[workspace,user])
    await client.query("INSERT INTO projects(id,workspace,name,example) VALUES($1,$2,'Create a project','Brand refresh')",[randomUUID(),workspace])
    return {workspace}
  }

  async function resolve(account,workspace,project) {
    let spaces=await list(db,account.id)
    if (!spaces.length && !workspace) {
      // Two first visits can arrive on different connections at the same time.
      spaces=await transaction(db,async client=>{
        await client.query('SELECT id FROM "user" WHERE id=$1 FOR UPDATE',[account.id])
        const existing=await list(client,account.id)
        if (existing.length) return existing
        await insert(client,account.id,'Personal workspace')
        return list(client,account.id)
      })
    }
    const active=workspace?spaces.find(w=>w.id===workspace):spaces[0]
    requireThat(active,404,'Workspace unavailable.')
    const {rows:projects}=await db.query(`SELECT id,name,example,version,presentation,resource_origins,draft IS NOT NULL AS custom,
      CASE WHEN id=coalesce($2,first_value(id) OVER (ORDER BY ordinal)) THEN draft END AS body
      FROM projects WHERE workspace=$1 ORDER BY ordinal`,[active.id,project??null])
    const selected=project?projects.find(p=>p.id===project):projects[0]
    requireThat(selected,404,'Project unavailable.')
    let revision,issue
    if (selected.custom) {
      try {revision=customRevision(selected.body)}
      catch (error) {issue=error.message}
    } else revision=forma(origin,selected.name,selected.example,selected.presentation)
    const draft=selected.body??revision.draft
    const resources=selected.resource_origins
    for (const p of projects) {delete p.body;delete p.presentation;delete p.resource_origins}
    return {spaces,projects,active,selected,revision,draft,issue,resources}
  }
  async function saveResources({active,selected,revision},{site,version,origins}) {
    requireThat(active.role==='owner',403)
    requireThat(revision?.plan && site===revision.plan.site && version===selected.version,409,
      'The project changed. Reopen site connections to review it.')
    let policy
    try {policy=resourcePolicy(site,origins)}
    catch {requireThat(false,400,'Use up to 15 different public sites starting with https://. Leave out private links and sign-in services.')}
    const result=await row(db,`UPDATE projects SET resource_origins=$1,version=version+1
      WHERE workspace=$2 AND id=$3 AND version=$4 AND draft IS NOT NULL RETURNING version`,
      origins.length?policy.origins:null,active.id,selected.id,version)
    requireThat(result,409,'The project changed. Reopen site connections to review it.')
    return result
  }
  async function write(scope,body,edit,tx) {
    const {selected,active}=scope
    requireThat(active.role==='owner',403)
    let {name,example}=body,json=null,style=null
    // Resolve the same presentation switches as the Style editor, without
    // sending the kit's artwork to the new-demo form or storing it in drafts.
    if ('brandId' in body) {
      requireThat(!edit && !('kit' in body) && !body.draft?.brand)
      const kit=await brands.get(active.id,body.brandId)
      style={...presentation(kit),brand:{id:body.brandId,name:kit.name}}
      if ('draft' in body) body.draft={...body.draft,...style}
    }
    if ('draft' in body) {
      if ('kit' in body) {
        requireThat(!edit && body.draft && !body.draft.brand)
        studioFields(body.draft,origin)
        body.draft.brand=await brands.store(active.id,body.kit)
      }
      const fields=studioFields(body.draft,origin)
      if (fields.brand) await brands.verify(active.id,fields.brand,tx)
      style=fields.style??null
      name=fields.name
      example=fields.example
      json=fields.json
    } else {
      requireThat(!edit || !selected.custom,409,'Open Workspace to edit this draft.')
      requireThat(typeof name==='string' && typeof example==='string')
      if (edit) style=presentation(scope.draft)
      forma(origin,name,example,style)
    }
    const id=edit?selected.id:randomUUID()
    if (edit) {
      requireThat(body.version===selected.version,409,'This project has changed. Reload before saving.')
      const site=json?URL.parse(JSON.parse(json).url)?.origin:null
      const update=async client=>{
        const saved=await row(client,`UPDATE projects SET name=$1,example=$2,draft=$3,version=version+1,presentation=$7,
        resource_origins=CASE WHEN resource_origins[1]=$8 THEN resource_origins END
        WHERE id=$4 AND workspace=$5 AND version=$6 RETURNING id`,name,example,json,id,active.id,body.version,style,site)
        requireThat(saved,409,'This project has changed. Reload before saving.')
        // Retain explicit editor checkpoints only. The existing autosave
        // path must not keep a copy of every intermediate keystroke.
        if (body.checkpoint===true) {
          await client.query('INSERT INTO studio_versions(workspace,project,version,draft) VALUES($1,$2,$3,$4)',
            [active.id,id,selected.version,JSON.stringify(scope.draft)])
          await client.query('DELETE FROM studio_versions WHERE workspace=$1 AND project=$2 AND version < $3',
            [active.id,id,selected.version-19])
        }
      }
      if (tx) await update(tx)
      else await transaction(db,update)
    } else await (tx??db).query('INSERT INTO projects(id,workspace,name,example,draft,presentation) VALUES($1,$2,$3,$4,$5,$6)',[id,active.id,name,example,json,style])
    let recordable=json===null
    if (json) {
      try {customRevision(JSON.parse(json));recordable=true} catch {}
    }
    return {project:id,version:edit?selected.version+1:1,recordable,custom:!!json}
  }
  return {create:(user,name)=>transaction(db,client=>insert(client,user,name)),resolve,write,saveResources}
}
