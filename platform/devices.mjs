import { randomBytes,randomInt,randomUUID } from 'node:crypto'
import { isIP } from 'node:net'
import { row,transaction } from './database.mjs'
import { requireThat,sha } from './jobs.mjs'

const letters='BCDFGHJKLMNPQRSTVWXZ'
const lifetime=300000
const unavailable='This code is invalid or expired. Start pairing again from the CLI.'
const digest=value=>{
  requireThat(typeof value==='string' && /^[a-f0-9]{64}$/.test(value),403)
  return sha(value)
}

export function devices(db,now=Date.now) {
  // Share the limit across replicas. Never store a raw network address.
  async function limit(key,max) {
    const at=now()
    const result=await row(db,`INSERT INTO pairing_limits AS p (bucket,until_ms,attempts) VALUES ($1,$2,1)
      ON CONFLICT (bucket) DO UPDATE SET
        attempts=CASE WHEN p.until_ms<=$3 THEN 1 ELSE p.attempts+1 END,
        until_ms=CASE WHEN p.until_ms<=$3 THEN $2 ELSE p.until_ms END
        WHERE p.until_ms<=$3 OR p.attempts<$4 RETURNING attempts`,sha(key),at+60000,at,max)
    requireThat(result,429,'Too many attempts. Wait a minute and try again.')
  }
  async function revoke(workspace,id) {
    return transaction(db,async client=>{
      const removed=await row(client,`UPDATE device_links SET token_hash=NULL,revoked=true,last_seen=NULL
        WHERE workspace=$1 AND id=$2 AND token_hash IS NOT NULL RETURNING id`,workspace,id)
      requireThat(removed,404,'Device unavailable.')
      await client.query(`UPDATE jobs SET state=CASE WHEN state='queued' THEN 'cancelled' ELSE 'interrupted' END,
        updated=$1,lease=NULL,expires=NULL WHERE workspace=$2 AND device=$3 AND (lease IS NOT NULL OR state='queued')`,
        [now(),workspace,id])
      return {revoked:true}
    })
  }
  return {
    async clean() {
      await db.query('DELETE FROM device_links WHERE poll_hash IS NOT NULL AND expires<=$1',[now()])
      await db.query('DELETE FROM pairing_limits WHERE until_ms<=$1',[now()])
    },
    async start(name,peer='127.0.0.1') {
      await limit('start:'+(isIP(peer)?peer:'unknown'),12)
      requireThat(typeof name==='string' && /^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,39}$/u.test(name) && name===name.trim(),
        400,'Use a computer name with 1 to 40 letters, numbers, spaces, dots, dashes or underscores.')
      const code=Array.from({length:10},()=>letters[randomInt(letters.length)]).join('')
      const poll=randomBytes(32).toString('hex')
      await db.query('INSERT INTO device_links(id,name,code_hash,poll_hash,expires) VALUES($1,$2,$3,$4,$5)',
        [randomUUID(),name,sha(code),sha(poll),now()+lifetime])
      return {code:code.slice(0,5)+'-'+code.slice(5),poll,expiresIn:lifetime}
    },
    async review(user,code) {
      await limit('review:'+user.id,8)
      requireThat(typeof code==='string')
      const link=await row(db,`SELECT id,name FROM device_links WHERE code_hash=$1 AND expires>$2`,
        sha(code.replace(/[\s-]/g,'').toUpperCase()),now())
      requireThat(link,404,unavailable)
      return link
    },
    async decide(user,id,approve,dispatch=false) {
      requireThat(typeof approve==='boolean' && typeof id==='string' && typeof dispatch==='boolean')
      const changed=approve?
        await row(db,`UPDATE device_links SET workspace=$1,owner_id=$2,code_hash=NULL,dispatch=$5
          WHERE id=$3 AND expires>$4 AND code_hash IS NOT NULL RETURNING id`,user.workspace,user.id,id,now(),dispatch):
        await row(db,'DELETE FROM device_links WHERE id=$1 AND expires>$2 AND code_hash IS NOT NULL RETURNING id',id,now())
      requireThat(changed,404,unavailable)
      return {approved:approve}
    },
    async poll(secret) {
      const link=await row(db,`SELECT d.id,d.workspace,w.name,d.dispatch FROM device_links d LEFT JOIN workspaces w ON w.id=d.workspace
        WHERE d.poll_hash=$1 AND d.expires>$2`,digest(secret),now())
      requireThat(link,403)
      return link.workspace?link:null
    },
    async activate(secret,workspace,hash) {
      requireThat(typeof hash==='string' && /^[a-f0-9]{64}$/.test(hash) && typeof workspace==='string')
      const link=await row(db,`UPDATE device_links SET token_hash=$1,poll_hash=NULL
        WHERE poll_hash=$2 AND expires>$3 AND workspace=$4 AND owner_id IS NOT NULL RETURNING id`,
        hash,digest(secret),now(),workspace)
      requireThat(link,403)
      return link
    },
    async authenticate(token,seen=false) {
      const hash=digest(token)
      const link=seen?await row(db,`UPDATE device_links SET last_seen=$2 WHERE token_hash=$1
        RETURNING id,workspace,name`,hash,now()):
        await row(db,'SELECT id,workspace,name FROM device_links WHERE token_hash=$1',hash)
      requireThat(link,403,'Device unavailable.')
      return {...link,target:'device',paired:true}
    },
    async list(workspace) {
      return (await db.query(`SELECT id,name,dispatch,'device' AS target,coalesce(last_seen>$2,false) AS online
        FROM device_links WHERE workspace=$1 AND token_hash IS NOT NULL ORDER BY name,id`,[workspace,now()-6000])).rows
    },
    revoke
  }
}
