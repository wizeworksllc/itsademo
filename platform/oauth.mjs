import {createHash,randomBytes,randomUUID,timingSafeEqual} from 'node:crypto'
import {row,transaction} from './database.mjs'
import {requireThat,sha} from './jobs.mjs'
import {addConnection,dropConnections} from './workspace-mcp.mjs'

// OAuth 2.1 sign-in for the Workspace MCP endpoint: authorization code with
// PKCE (S256), dynamic client registration (RFC 7591), protected resource
// metadata (RFC 9728), server metadata (RFC 8414) and revocation (RFC 7009).
// Each approved sign-in becomes an ordinary MCP connection in Settings.
export const scopes=['read','edit','record','videos']
const extra=['edit','record','videos']
const minute=60000,hour=3600000
const valid=id=>typeof id==='string'&&/^[a-f0-9-]{36}$/.test(id)
const random=(prefix='')=>prefix+randomBytes(32).toString('hex')
const same=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.length===b.length&&timingSafeEqual(Buffer.from(a),Buffer.from(b))
const loopback=host=>['127.0.0.1','[::1]','localhost'].includes(host)
// Native apps may use their own scheme (RFC 8252). Never script or file URLs.
const blocked=new Set(['javascript:','data:','file:','vbscript:','blob:','about:','filesystem:','ftp:','ws:','wss:','mailto:','tel:'])

class OAuthError extends Error {
  constructor(code,description,status=400){super(description??code);this.code=code;this.status=status}
}
const check=(condition,code,description,status)=>{if(!condition)throw new OAuthError(code,description,status)}

export function redirectAllowed(value){
  const url=typeof value==='string'&&value.length<=2000&&!value.includes('#')?URL.parse(value):null
  if(!url||url.username||url.password)return false
  if(url.protocol==='https:')return !!url.hostname
  if(url.protocol==='http:')return loopback(url.hostname)
  return /^[a-z][a-z0-9+.-]*:$/.test(url.protocol)&&!blocked.has(url.protocol)
}
// Loopback redirects may use any port at sign-in time (RFC 8252 section 7.3).
export function redirectMatches(registered,given){
  if(registered===given)return true
  const a=URL.parse(registered),b=typeof given==='string'?URL.parse(given):null
  return !!(a&&b&&a.protocol==='http:'&&b.protocol==='http:'&&loopback(a.hostname)&&a.hostname===b.hostname&&
    a.pathname===b.pathname&&a.search===b.search&&!given.includes('#')&&!b.username&&!b.password)
}
function destination(uri){
  const url=new URL(uri)
  if(url.protocol==='https:')return {kind:'web',name:url.host}
  if(url.protocol==='http:')return {kind:'local',name:url.host}
  return {kind:'app',name:url.protocol.slice(0,-1)}
}
const label=value=>typeof value==='string'?value.replace(/[\p{Cc}\p{Cf}]/gu,'').trim().slice(0,60):''

function limiter(max,windowMs){
  const hits=new Map()
  return key=>{
    const now=Date.now()
    if(hits.size>20000)for(const [k,v] of hits)if(v.reset<=now)hits.delete(k)
    let entry=hits.get(key)
    if(!entry||entry.reset<=now)hits.set(key,entry={count:0,reset:now+windowMs})
    return ++entry.count<=max
  }
}

async function text(req,limit){
  const chunks=[]
  let size=0
  for await (const chunk of req){
    size+=chunk.length
    check(size<=limit,'invalid_request','The request is too large.',413)
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString()
}
const type=req=>req.headers['content-type']?.split(';')[0].trim().toLowerCase()
function single(params){
  for(const key of new Set(params.keys()))check(params.getAll(key).length===1,'invalid_request','Send each parameter once.')
  return params
}
async function form(req){
  check(type(req)==='application/x-www-form-urlencoded','invalid_request','Send a form-encoded body.')
  return single(new URLSearchParams(await text(req,8192)))
}

function send(res,status,data,headers={}){
  res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','Pragma':'no-cache',
    'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',...headers})
  res.end(data===undefined?'':JSON.stringify(data))
}
const esc=v=>String(v).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';')
function page(res,status,message){
  res.writeHead(status,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',
    'Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'none'"})
  res.end(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Connection problem · ItsaDemo!</title><link rel="icon" href="/favicon.png"><link rel="stylesheet" href="/base.css"><link rel="stylesheet" href="/style.css">
<header><img src="/logo.png" alt="ItsaDemo!"><span>Workspace</span></header>
<main id="access"><form><h1>Connection problem</h1><p>${esc(message)}</p></form></main></html>`)
}

// Password reset ends every assistant connection and unused code of that person.
export const forgetAssistants=(db,owner)=>transaction(db,async client=>{
  await dropConnections(client,'owner_id=$1',[owner])
  await client.query('DELETE FROM oauth_codes WHERE owner_id=$1',[owner])
})

export function oauthServer({db,origin,now=Date.now}){
  const resource=origin+'/mcp'
  const resourceAllowed=value=>value===null||[resource,resource+'/',origin,origin+'/'].includes(value)
  const methods=['none','client_secret_post','client_secret_basic']
  const resourceMetadata={resource,authorization_servers:[origin],scopes_supported:scopes,
    bearer_methods_supported:['header'],resource_name:'ItsaDemo! Workspace'}
  const serverMetadata={issuer:origin,authorization_endpoint:origin+'/oauth/authorize',token_endpoint:origin+'/oauth/token',
    registration_endpoint:origin+'/oauth/register',revocation_endpoint:origin+'/oauth/revoke',scopes_supported:scopes,
    response_types_supported:['code'],response_modes_supported:['query'],grant_types_supported:['authorization_code','refresh_token'],
    token_endpoint_auth_methods_supported:methods,revocation_endpoint_auth_methods_supported:methods,
    code_challenge_methods_supported:['S256'],authorization_response_iss_parameter_supported:true}
  const limits={register:limiter(20,hour),authorize:limiter(60,minute),token:limiter(120,minute)}

  function back(redirect,values){
    const url=new URL(redirect)
    for(const [key,value] of Object.entries(values))if(value!=null)url.searchParams.set(key,value)
    url.searchParams.set('iss',origin)
    return url.href
  }

  async function register(req){
    check(type(req)==='application/json','invalid_client_metadata','Send JSON client metadata.')
    let meta
    try{meta=JSON.parse(await text(req,16384))}catch(e){if(e instanceof OAuthError)throw e}
    check(meta&&typeof meta==='object'&&!Array.isArray(meta),'invalid_client_metadata','Send a JSON object.')
    const uris=meta.redirect_uris
    check(Array.isArray(uris)&&uris.length>=1&&uris.length<=10&&uris.every(redirectAllowed),'invalid_redirect_uri',
      'Use one to ten https, loopback http or app redirect addresses without fragments.')
    const method=meta.token_endpoint_auth_method??'client_secret_basic'
    check(methods.includes(method),'invalid_client_metadata','Use none, client_secret_post or client_secret_basic.')
    check(meta.grant_types===undefined||Array.isArray(meta.grant_types)&&meta.grant_types.includes('authorization_code')&&
      meta.grant_types.every(g=>['authorization_code','refresh_token'].includes(g)),'invalid_client_metadata','Use the authorization_code grant.')
    check(meta.response_types===undefined||Array.isArray(meta.response_types)&&meta.response_types.every(t=>t==='code'),
      'invalid_client_metadata','Use the code response type.')
    const count=await row(db,'SELECT count(*)::int AS n FROM oauth_clients')
    check(count.n<50000,'temporarily_unavailable','Registration is busy. Try again later.',503)
    const id=randomUUID(),secret=method==='none'?null:random('iad_mcs_'),name=label(meta.client_name)||'MCP client',time=now()
    await db.query(`INSERT INTO oauth_clients(id,name,redirect_uris,auth_method,secret_hash,created,last_used)
      VALUES($1,$2,$3,$4,$5,$6,$6)`,[id,name,[...new Set(uris)],method,secret&&sha(secret),time])
    return {client_id:id,client_id_issued_at:Math.floor(time/1000),client_name:name,redirect_uris:[...new Set(uris)],
      grant_types:['authorization_code','refresh_token'],response_types:['code'],token_endpoint_auth_method:method,
      ...(secret?{client_secret:secret,client_secret_expires_at:0}:{})}
  }

  async function client(params,req){
    let id=params.get('client_id'),secret=params.get('client_secret')
    const header=/^Basic ([A-Za-z0-9+/=]+)$/i.exec(req.headers.authorization??'')
    if(header){
      const decoded=Buffer.from(header[1],'base64').toString(),split=decoded.indexOf(':')
      check(split>0&&!secret,'invalid_client','Use one client authentication method.',401)
      let user,pass
      try{user=decodeURIComponent(decoded.slice(0,split));pass=decodeURIComponent(decoded.slice(split+1))}
      catch{throw new OAuthError('invalid_client','Unreadable client credentials.',401)}
      check(!id||id===user,'invalid_client','Client mismatch.',401)
      id=user;secret=pass
    }
    const found=valid(id)&&await row(db,'SELECT * FROM oauth_clients WHERE id=$1',id)
    check(found,'invalid_client','Unknown client. Register again.',401)
    if(found.auth_method==='none')check(!secret,'invalid_client','This client has no secret.',401)
    else check(secret&&same(sha(secret),found.secret_hash),'invalid_client','Client authentication failed.',401)
    return found
  }

  async function authorize(url,res){
    const params=url.searchParams
    try{single(params)}catch{return page(res,400,'This sign-in link is malformed. Start again from your assistant.')}
    const id=params.get('client_id')
    const found=valid(id)&&await row(db,'SELECT * FROM oauth_clients WHERE id=$1',id)
    if(!found)return page(res,400,'This assistant is not registered with ItsaDemo!. Remove the connector in your assistant and add it again.')
    let redirect=params.get('redirect_uri')
    if(redirect===null&&found.redirect_uris.length===1)redirect=found.redirect_uris[0]
    if(!redirect||!found.redirect_uris.some(r=>redirectMatches(r,redirect)))
      return page(res,400,'The return address does not match this assistant. Remove the connector in your assistant and add it again.')
    const state=params.get('state')
    // Anyone can register a client. Show request errors here, so this host
    // never forwards a browser to a registered address without consent.
    const fail=(error,description)=>page(res,400,description+' ('+error+') Remove the connector in your assistant and add it again.')
    if(params.get('response_type')!=='code')return fail('unsupported_response_type','Use response_type=code.')
    const challenge=params.get('code_challenge')
    if(params.get('code_challenge_method')!=='S256'||!/^[A-Za-z0-9_-]{43}$/.test(challenge??''))
      return fail('invalid_request','PKCE with S256 is required.')
    if(!resourceAllowed(params.get('resource')))return fail('invalid_target','Use '+resource+' as the resource.')
    const requested=(params.get('scope')??'').split(' ').filter(Boolean)
    if(!requested.every(s=>scopes.includes(s)))return fail('invalid_scope','Supported scopes: '+scopes.join(' ')+'.')
    if(state!==null&&state.length>2048)return fail('invalid_request','The state value is too long.')
    const time=now()
    const pending=await row(db,'SELECT count(*)::int AS n FROM oauth_requests WHERE expires>$1',time)
    if(pending.n>=5000)return fail('temporarily_unavailable','Sign-in is busy. Try again in a few minutes.')
    const request=randomUUID()
    await db.query(`INSERT INTO oauth_requests(id,client,redirect_uri,challenge,state,scope,expires) VALUES($1,$2,$3,$4,$5,$6,$7)`,
      [request,found.id,redirect,challenge,state,[...new Set(requested)],time+10*minute])
    await db.query('UPDATE oauth_clients SET last_used=$2 WHERE id=$1',[found.id,time])
    // Workspace signs the person in first. The fragment survives that redirect.
    res.writeHead(303,{Location:origin+'/workspace#authorize/'+request,'Cache-Control':'no-store','Referrer-Policy':'no-referrer'})
    res.end()
  }

  const member=(client,workspace,owner)=>row(client,`SELECT 1 FROM members m JOIN "user" u ON u.id=m.user_id
    WHERE m.workspace=$1 AND m.user_id=$2 AND m.role='owner' AND u."emailVerified" FOR SHARE OF m,u`,workspace,owner)
  const tokens=(access,refresh,connection,time)=>({access_token:access,token_type:'Bearer',
    expires_in:Math.max(1,Math.floor((Math.min(time+hour,Number(connection.expires))-time)/1000)),
    refresh_token:refresh,scope:connection.permissions.join(' ')})

  async function token(req){
    const params=await form(req)
    const found=await client(params,req)
    const grant=params.get('grant_type'),time=now()
    check(resourceAllowed(params.get('resource')),'invalid_target','Use '+resource+' as the resource.')
    if(grant==='authorization_code'){
      const code=params.get('code'),verifier=params.get('code_verifier')
      check(/^[a-f0-9]{64}$/.test(code??''),'invalid_grant','Unknown or expired code.')
      check(/^[A-Za-z0-9._~-]{43,128}$/.test(verifier??''),'invalid_grant','A PKCE code_verifier is required.')
      const access=random('iad_mcp_'),refresh=random('iad_mrt_')
      let connection
      try{
        connection=await transaction(db,async client=>{
          // Deleting first makes the code single use, even if a check below fails.
          const grant=await row(client,'DELETE FROM oauth_codes WHERE hash=$1 RETURNING *',sha(code))
          if(!grant||Number(grant.expires)<=time||grant.client!==found.id)return null
          if(params.has('redirect_uri')&&params.get('redirect_uri')!==grant.redirect_uri)return null
          if(createHash('sha256').update(verifier).digest('base64url')!==grant.challenge)return null
          if(!await member(client,grant.workspace,grant.owner_id))return null
          return addConnection(client,{workspace:grant.workspace,owner:grant.owner_id,name:found.name,
            permissions:grant.permissions.filter(p=>p!=='read'),days:grant.days,fingerprint:sha(access),now:time,
            oauth:{client:found.id,refresh:sha(refresh),accessExpires:time+hour}})
        })
      }catch(error){
        if(error.status===409)throw new OAuthError('invalid_grant','Revoke an old connection in Workspace Settings, then sign in again.')
        throw error
      }
      check(connection,'invalid_grant','Unknown or expired code.')
      await db.query('UPDATE oauth_clients SET last_used=$2 WHERE id=$1',[found.id,time])
      return tokens(access,refresh,connection,time)
    }
    if(grant==='refresh_token'){
      const presented=params.get('refresh_token')
      check(/^iad_mrt_[a-f0-9]{64}$/.test(presented??''),'invalid_grant','Unknown refresh token.')
      const hash=sha(presented),access=random('iad_mcp_'),refresh=random('iad_mrt_')
      const result=await transaction(db,async client=>{
        const connection=await row(client,'SELECT * FROM mcp_connections WHERE refresh_fingerprint=$1 FOR UPDATE',hash)
        if(!connection){
          // A rotated token came back. Someone may hold a copy: end the grant.
          await dropConnections(client,'previous_refresh=$1',[hash])
          return null
        }
        if(connection.client!==found.id||Number(connection.expires)<=time||
           !await member(client,connection.workspace,connection.owner_id))return null
        await client.query(`UPDATE mcp_connections SET fingerprint=$2,previous_refresh=refresh_fingerprint,
          refresh_fingerprint=$3,access_expires=$4 WHERE id=$1`,[connection.id,sha(access),sha(refresh),Math.min(time+hour,Number(connection.expires))])
        return connection
      })
      check(result,'invalid_grant','Sign in again from your assistant.')
      return tokens(access,refresh,result,time)
    }
    throw new OAuthError('unsupported_grant_type','Use authorization_code or refresh_token.')
  }

  async function revoke(req){
    const params=await form(req)
    const found=await client(params,req)
    const value=params.get('token')
    check(typeof value==='string'&&value.length<=200,'invalid_request','Send the token to revoke.')
    await transaction(db,client=>dropConnections(client,'client=$1 AND (fingerprint=$2 OR refresh_fingerprint=$2)',[found.id,sha(value)]))
  }

  return {
    async handle(req,res,ip){
      const url=new URL(req.url,origin),path=url.pathname
      const browser=path!=='/oauth/authorize'
      if(browser){
        // No cookies or ambient credentials are read on these routes.
        res.setHeader('Access-Control-Allow-Origin','*')
        if(req.method==='OPTIONS'){
          res.writeHead(204,{'Access-Control-Allow-Methods':'GET, POST','Access-Control-Allow-Headers':'Authorization, Content-Type, MCP-Protocol-Version',
            'Access-Control-Max-Age':'600'})
          return res.end()
        }
      }
      try{
        if(req.method==='GET'&&(path==='/.well-known/oauth-protected-resource'||path==='/.well-known/oauth-protected-resource/mcp'))
          return send(res,200,resourceMetadata,{'Cache-Control':'max-age=300'})
        if(req.method==='GET'&&path==='/.well-known/oauth-authorization-server')
          return send(res,200,serverMetadata,{'Cache-Control':'max-age=300'})
        if(req.method==='GET'&&path==='/oauth/authorize'){
          if(!limits.authorize(ip))return page(res,429,'Too many sign-in attempts. Wait a minute and try again.')
          return await authorize(url,res)
        }
        if(req.method==='POST'&&path==='/oauth/register'){
          check(limits.register(ip),'temporarily_unavailable','Too many registrations. Try again later.',429)
          return send(res,201,await register(req))
        }
        if(req.method==='POST'&&path==='/oauth/token'){
          check(limits.token(ip),'temporarily_unavailable','Too many requests. Try again in a minute.',429)
          return send(res,200,await token(req))
        }
        if(req.method==='POST'&&path==='/oauth/revoke'){
          check(limits.token(ip),'temporarily_unavailable','Too many requests. Try again in a minute.',429)
          await revoke(req)
          return send(res,200)
        }
        send(res,404,{error:'not_found'})
      }catch(error){
        if(!(error instanceof OAuthError)){
          console.error('OAuth request failed.')
          return send(res,500,{error:'server_error'})
        }
        send(res,error.status,{error:error.code,error_description:error.message},
          error.code==='invalid_client'&&req.headers.authorization?.startsWith('Basic ')?{'WWW-Authenticate':'Basic realm="ItsaDemo"'}:{})
      }
    },
    // Session routes. Workspace has already checked the signed-in owner.
    async consent(user,action,body){
      const {workspace,id:owner}=user,time=now()
      requireThat(valid(body.id),404,'This sign-in request expired. Start again from your assistant.')
      if(action==='review'){
        const request=await row(db,`SELECT r.scope,r.redirect_uri,c.name FROM oauth_requests r JOIN oauth_clients c ON c.id=r.client
          WHERE r.id=$1 AND r.expires>$2`,body.id,time)
        requireThat(request,404,'This sign-in request expired. Start again from your assistant.')
        return {client:request.name,destination:destination(request.redirect_uri),requested:request.scope.filter(s=>extra.includes(s))}
      }
      requireThat(action==='decide',404)
      const approve=body.approve===true
      if(approve)requireThat(Array.isArray(body.permissions)&&body.permissions.length<=3&&
        body.permissions.every(p=>extra.includes(p))&&[7,30,90].includes(body.days))
      return transaction(db,async client=>{
        const request=await row(client,'DELETE FROM oauth_requests WHERE id=$1 AND expires>$2 RETURNING *',body.id,time)
        requireThat(request,404,'This sign-in request expired. Start again from your assistant.')
        if(!approve)return {redirect:back(request.redirect_uri,{error:'access_denied',error_description:'The owner declined.',state:request.state})}
        requireThat(!await row(client,'SELECT id FROM mcp_connections WHERE owner_id=$1 AND workspace=$2 AND expires>$3 OFFSET 9',owner,workspace,time),
          409,'Revoke an old connection in Settings before connecting another assistant.')
        const code=random()
        await client.query(`INSERT INTO oauth_codes(hash,client,redirect_uri,challenge,workspace,owner_id,permissions,days,expires)
          VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`,[sha(code),request.client,request.redirect_uri,request.challenge,workspace,owner,
          [...new Set(body.permissions)],body.days,time+minute])
        return {redirect:back(request.redirect_uri,{code,state:request.state})}
      })
    },
    async clean(){
      const time=now()
      await db.query('DELETE FROM oauth_requests WHERE expires<=$1',[time])
      await db.query('DELETE FROM oauth_codes WHERE expires<=$1',[time])
      // Keep a registration while it has a grant or was used within 90 days.
      await db.query(`DELETE FROM oauth_clients c WHERE last_used<$1
        AND NOT EXISTS(SELECT 1 FROM mcp_connections WHERE client=c.id)`,[time-90*24*hour])
    }
  }
}
