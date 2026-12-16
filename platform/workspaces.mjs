import { randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { requireThat } from './jobs.mjs'
import { forma } from './forma.mjs'
import { readEditable } from '../web/public/model.mjs'

// A null draft represents the original, strictly reconstructed runner sample.
// Studio projects may be incomplete and must never fall back to running Forma.
function studioFields(input,origin) {
  let draft
  try {draft=readEditable(input)}
  catch (error) {requireThat(false,400,error.message)}
  const address=URL.parse(draft.url)
  requireThat(!address?.username && !address?.password,400,'Remove credentials from the starting URL.')
  const json=JSON.stringify(draft)
  requireThat(Buffer.byteLength(json)<=2_000_000,413,'Keep workspace drafts under 2 MB.')
  const example=draft.scenes[1]?.steps[2]?.input
  if (example) {
    try {
      const expected=forma(origin,draft.name,example)
      if (JSON.stringify(expected.draft)===json) return {name:draft.name,example,json:null}
    } catch (error) {if (error.status!==400) throw error}
  }
  return {name:draft.name.trim() || 'Untitled demo',example:'',json}
}

export function workspaces(path,origin) {
  const db=new DatabaseSync(path)
  db.exec(`PRAGMA foreign_keys=ON;
    PRAGMA busy_timeout=3000;
    CREATE TABLE IF NOT EXISTS workspaces (id TEXT PRIMARY KEY,name TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS members (
      workspace TEXT REFERENCES workspaces(id),user TEXT NOT NULL,role TEXT NOT NULL,
      PRIMARY KEY(workspace,user));
    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,workspace TEXT NOT NULL REFERENCES workspaces(id),name TEXT NOT NULL,
      example TEXT NOT NULL,version INTEGER NOT NULL DEFAULT 1);
    CREATE INDEX IF NOT EXISTS by_user ON members(user);
    CREATE INDEX IF NOT EXISTS by_workspace ON projects(workspace);`)
  if (!db.prepare('PRAGMA table_info(projects)').all().some(c=>c.name==='draft'))
    db.exec('ALTER TABLE projects ADD COLUMN draft TEXT')
  const list=user=>db.prepare(`SELECT w.id,w.name,m.role FROM members m JOIN workspaces w ON w.id=m.workspace
    WHERE m.user=? ORDER BY m.rowid`).all(user)
  function create(user,name) {
    requireThat(typeof name==='string' && name.trim() && name.length<=60,400,'Choose a workspace name up to 60 characters.')
    const workspace=randomUUID()
    db.exec('BEGIN IMMEDIATE')
    try {
      db.prepare('INSERT INTO workspaces VALUES(?,?)').run(workspace,name.trim())
      db.prepare("INSERT INTO members VALUES(?,?,'owner')").run(workspace,user)
      db.prepare("INSERT INTO projects(id,workspace,name,example) VALUES(?,?,'Create a project','Brand refresh')").run(randomUUID(),workspace)
      db.exec('COMMIT')
      return {workspace}
    } catch (e) {db.exec('ROLLBACK');throw e}
  }
  function resolve(account,workspace,project) {
    let spaces=list(account.id)
    if (!spaces.length && !workspace) {
      create(account.id,'Personal workspace')
      spaces=list(account.id)
    }
    const active=workspace?spaces.find(w=>w.id===workspace):spaces[0]
    requireThat(active,404,'Workspace unavailable.')
    const projects=db.prepare('SELECT id,name,example,version,draft IS NOT NULL AS custom FROM projects WHERE workspace=? ORDER BY rowid').all(active.id)
    const selected=project?projects.find(p=>p.id===project):projects[0]
    requireThat(selected,404,'Project unavailable.')
    const revision=selected.custom?null:forma(origin,selected.name,selected.example)
    return {spaces,projects,active,selected,revision}
  }
  function read({active,selected,revision}) {
    if (revision) return revision.draft
    return JSON.parse(db.prepare('SELECT draft FROM projects WHERE workspace=? AND id=?').get(active.id,selected.id).draft)
  }
  function write(scope,body,edit) {
    const {selected,active}=scope
    requireThat(active.role==='owner',403)
    let {name,example}=body,json=null
    if ('draft' in body) {
      const fields=studioFields(body.draft,origin)
      name=fields.name
      example=fields.example
      json=fields.json
    } else {
      requireThat(!edit || !selected.custom,409,'Open Studio to edit this draft.')
      requireThat(typeof name==='string' && typeof example==='string')
      forma(origin,name,example)
    }
    const id=edit?selected.id:randomUUID()
    if (edit) {
      requireThat(body.version===selected.version,409,'This project has changed. Reload before saving.')
      const result=db.prepare('UPDATE projects SET name=?,example=?,draft=?,version=version+1 WHERE id=? AND workspace=? AND version=?')
        .run(name,example,json,id,active.id,body.version)
      requireThat(result.changes===1,409,'This project has changed. Reload before saving.')
    } else db.prepare('INSERT INTO projects(id,workspace,name,example,draft) VALUES(?,?,?,?,?)').run(id,active.id,name,example,json)
    return {project:id,version:edit?selected.version+1:1,recordable:json===null}
  }
  return {create,resolve,read,write,close:()=>db.close()}
}
