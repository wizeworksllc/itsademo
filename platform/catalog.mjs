import { requireThat } from './jobs.mjs'
import { row } from './database.mjs'

// All reads use the workspace resolved from the signed-in member. Summary
// rows never include typed input, URL paths, controller keys or watch links.
export async function catalog(db,scope,action,body) {
  const {active,selected}=scope
  const space=active.id
  if (action==='site') {
    requireThat(active.role==='owner',403)
    const {name,environment,url}=body
    const site=typeof url==='string' && URL.parse(url)
    requireThat(site && !site.username && !site.password && site.origin.length<=500 &&
      (site.protocol==='https:' || (site.protocol==='http:' && ['localhost','127.0.0.1','[::1]'].includes(site.hostname))),
      400,'Use an HTTPS origin or a local development server without credentials.')
    requireThat(typeof name==='string' && name.trim() && name.length<=60 &&
      ['Production','Staging','Local development'].includes(environment),400,'Enter an application and environment.')
    await db.query(`INSERT INTO studio_sites(workspace,origin,name,environment) VALUES($1,$2,$3,$4)
      ON CONFLICT(workspace,origin) DO UPDATE SET name=excluded.name,environment=excluded.environment`,
      [space,site.origin,name.trim(),environment])
    return {origin:site.origin}
  }
  if (action==='versions') {
    return (await db.query(`SELECT version,saved_at AS date FROM studio_versions
      WHERE workspace=$1 AND project=$2 ORDER BY version DESC`,[space,selected.id])).rows
  }
  if (action==='version') {
    requireThat(Number.isSafeInteger(body.version))
    const result=await row(db,'SELECT draft FROM studio_versions WHERE workspace=$1 AND project=$2 AND version=$3',space,selected.id,body.version)
    requireThat(result,404,'Version unavailable.')
    return result
  }
  requireThat(action==='list',404)
  const sites=(await db.query('SELECT origin,name,environment FROM studio_sites WHERE workspace=$1 ORDER BY name,environment',[space])).rows
  const items=(await db.query(`SELECT p.id,p.name,p.version,p.draft IS NULL AS sample,p.draft->>'url' AS url,
    coalesce((SELECT sum(json_array_length(s->'steps')) FROM json_array_elements(p.draft->'scenes') s),0)::int AS steps,
    (SELECT max(saved_at) FROM studio_versions WHERE workspace=p.workspace AND project=p.id) AS edited
    FROM projects p WHERE p.workspace=$1 ORDER BY edited DESC NULLS LAST,p.ordinal DESC`,[space])).rows
  for(const item of items) {
    item.origin=item.sample?'forma':URL.parse(item.url)?.origin??''
    if(item.sample)item.steps=11
    delete item.url
  }
  const runs=(await db.query(`SELECT id,project_id AS project,updated::float8 AS time,seconds,scene,state,runner,
    assembly IS NOT NULL AS assembled,share_id IS NOT NULL AS shared,checksum,target,storage,
    (site_blocked OR live_blocked) AS blocked,media_full AS "mediaFull",controller IS NOT NULL AS interactive,
    CASE WHEN state='uploading' THEN
      (SELECT (least(movie_bytes,cardinality(block_hashes)*block_size)::bigint*100/movie_bytes)::int
       FROM recording_files WHERE job=j.id AND block_size IS NOT NULL)
    END AS progress,
    CASE WHEN state='recording' AND scene IS NOT NULL THEN
      (SELECT json_array_length(r.draft->'scenes') FROM revisions r WHERE r.workspace=j.workspace AND r.id=j.revision)
    END AS "sceneCount"
    FROM jobs j WHERE workspace=$1 AND state NOT IN ('trashed','deleted') ORDER BY ordinal DESC LIMIT 500`,[space])).rows
  return {items,sites,runs}
}
