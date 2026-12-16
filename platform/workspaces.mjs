import { randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { requireThat } from './jobs.mjs'
import { forma } from './forma.mjs'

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
    const projects=db.prepare('SELECT id,name,example,version FROM projects WHERE workspace=? ORDER BY rowid').all(active.id)
    const selected=project?projects.find(p=>p.id===project):projects[0]
    requireThat(selected,404,'Project unavailable.')
    return {spaces,projects,active,selected,revision:forma(origin,selected.name,selected.example)}
  }
  function write(scope,body,edit) {
    const {selected,active}=scope
    requireThat(active.role==='owner',403)
    const {name,example}=body
    requireThat(typeof name==='string' && typeof example==='string')
    forma(origin,name,example)
    const id=edit?selected.id:randomUUID()
    if (edit) {
      requireThat(body.version===selected.version,409,'This project has changed. Reload before saving.')
      const result=db.prepare('UPDATE projects SET name=?,example=?,version=version+1 WHERE id=? AND workspace=? AND version=?')
        .run(name,example,id,active.id,body.version)
      requireThat(result.changes===1,409,'This project has changed. Reload before saving.')
    } else db.prepare('INSERT INTO projects(id,workspace,name,example) VALUES(?,?,?,?)').run(id,active.id,name,example)
    return {project:id}
  }
  return {create,resolve,write,close:()=>db.close()}
}
