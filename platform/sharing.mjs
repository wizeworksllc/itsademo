import { createHmac,randomUUID,timingSafeEqual } from 'node:crypto'
import { row } from './database.mjs'
import { requireThat } from './jobs.mjs'

// The URL fragment stays out of access logs. Exchange it for a scoped
// playback cookie so native video Range requests can be checked one by one.
const idPattern=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/
export function sharing(db,key,origin) {
  const sign=(purpose,id)=>createHmac('sha256',key).update(purpose+'/'+id).digest('base64url')
  const check=(purpose,id,proof)=>requireThat(idPattern.test(id) && /^[A-Za-z0-9_-]{43}$/.test(proof) &&
    timingSafeEqual(Buffer.from(proof),Buffer.from(sign(purpose,id))),404,'Video unavailable.')
  const find=async id=>{
    const job=await row(db,"SELECT id,workspace FROM jobs WHERE share_id=$1 AND state='completed' AND media_id IS NOT NULL",id)
    requireThat(job,404,'Video unavailable.')
    return job
  }
  return {
    async settings({workspace,project,id:owner},job,visibility) {
      requireThat([undefined,'private','public'].includes(visibility))
      const permission=`WHERE workspace=$1 AND project_id=$2 AND id=$3 AND state='completed'
        AND EXISTS (SELECT 1 FROM members WHERE workspace=$1 AND user_id=$4 AND role='owner')`
      const args=[workspace,project,job,owner]
      const result=visibility===undefined?
        await row(db,'SELECT share_id FROM jobs '+permission,...args):
        await row(db,'UPDATE jobs SET share_id=CASE WHEN $5::uuid IS NULL THEN NULL ELSE coalesce(share_id,$5) END '+
          permission+' RETURNING share_id',...args,visibility==='public'?randomUUID():null)
      requireThat(result,404,'Video unavailable.')
      const id=result.share_id
      return id?{visibility:'public',url:origin+'/watch#'+id+'.'+sign('link',id)}:{visibility:'private'}
    },
    async open(token) {
      requireThat(typeof token==='string' && token.length===80 && token[36]==='.',404)
      const id=token.slice(0,36)
      check('link',id,token.slice(37))
      await find(id)
      const path='/v1/watch/'+id
      return {path,cookie:'watch='+sign('view',id)+'; Path='+path+'; HttpOnly; SameSite=Strict'+
        (origin.startsWith('https:')?'; Secure':'')}
    },
    async resolve(id,cookie) {
      check('view',id,/(?:^|;\s*)watch=([^;]+)/.exec(cookie)?.[1])
      return find(id)
    }
  }
}
