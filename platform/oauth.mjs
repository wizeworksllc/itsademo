import { createCipheriv,createDecipheriv,hkdfSync,randomBytes } from 'node:crypto'
import { oauthProvider,getOAuthProviderApi,getOAuthProviderState,verifyOAuthQueryParams } from '@better-auth/oauth-provider'
import { cimd } from '@better-auth/cimd'
import { fetchClientMetadataResource } from '@better-auth/cimd/node'
import { APIError,createAuthEndpoint,createAuthMiddleware,getSessionFromCtx,isAPIError,sessionMiddleware } from 'better-auth/api'
import { row,transaction } from './database.mjs'
import { addConnection,consented,dropConnections,pendingMs,replaced,sinceReset,spent } from './workspace-mcp.mjs'

// OAuth for MCP clients, the same setup as WizeLens: Better Auth's OAuth
// provider (open dynamic registration, PKCE, opaque tokens) plus CIMD. Each
// consent is tied to a grant: one ordinary connection in Workspace Settings
// with a workspace, permissions and an expiry.
export const MCP_SCOPE='itsademo:workspace'
export const OFFLINE_SCOPE='offline_access'
export const OAUTH_SCOPES=[MCP_SCOPE,OFFLINE_SCOPE]
const GRANT_CLAIM='iad_grant',ACCESS_PREFIX='iad_at_'
// Better Auth appends the signed query, so it rides in the fragment and
// never reaches a server log.
const LOGIN_PAGE='/workspace#oauth'
const CONSENT_PAGE='/workspace#oauth-consent'
const extra=['edit','record','videos']
const HOUR=3600,DAY=24*HOUR
// The hosted endpoint has its own host, with sign-in on the Studio host. A local
// preview has one origin and serves it at /mcp. People get the first address.
// Clients may also name the others (RFC 8707), and URL parsers add the slash.
export const mcpAddresses=(origin,mcpOrigin=origin)=>mcpOrigin===origin?[origin+'/mcp']:
  [mcpOrigin,mcpOrigin+'/',mcpOrigin+'/mcp']

const bad=message=>new APIError('BAD_REQUEST',{message})
const words=value=>typeof value==='string'?value.split(' ').filter(Boolean):[]
const where=uri=>{
  const url=URL.parse(uri??'')
  if(!url)return {kind:'app',name:String(uri)}
  if(url.protocol==='https:')return {kind:'web',name:url.host}
  if(url.protocol==='http:')return {kind:'local',name:url.host}
  return {kind:'app',name:url.protocol.slice(0,-1)}
}

// The page keeps a waiting request in its tab, so a reload does not lose it. It
// only gets this encrypted form, which opens for the same person alone.
const sealKey=secret=>Buffer.from(hkdfSync('sha256',secret,'','itsademo/assistant-request/v1',32))
function seal(secret,person,query){
  const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',sealKey(secret),iv).setAAD(Buffer.from(person))
  const text=Buffer.concat([cipher.update(query,'utf8'),cipher.final()])
  return Buffer.concat([iv,cipher.getAuthTag(),text]).toString('base64url')
}
function unseal(secret,person,sealed){
  try{
    const data=Buffer.from(sealed,'base64url')
    const cipher=createDecipheriv('aes-256-gcm',sealKey(secret),data.subarray(0,12),{authTagLength:16})
      .setAAD(Buffer.from(person)).setAuthTag(data.subarray(12,28))
    return Buffer.concat([cipher.update(data.subarray(28)),cipher.final()]).toString('utf8')
  }catch{throw bad('This sign-in link is not valid any more. Connect the assistant again.')}
}

// The client of a signed query from the consent page. Throws when the
// signature or its time is off.
async function clientOf(ctx,query){
  if(typeof query!=='string'||query.length>16384||!await verifyOAuthQueryParams(query,ctx.context.secret))
    throw bad('This sign-in link is not valid any more. Connect the assistant again.')
  const params=new URLSearchParams(query),id=params.get('client_id')
  const client=id&&await ctx.context.adapter.findOne({model:'oauthClient',where:[{field:'clientId',value:id}]})
  if(!client||client.disabled)throw bad('This assistant is not registered any more. Connect it again.')
  return {client,redirect:params.get('redirect_uri'),issued:Number(params.get('ba_iat'))}
}

// The grant the session just chose on the consent page for this client. Two
// assistants may ask at once, in two tabs of one session.
async function pendingGrant(db,session,now){
  const query=new URLSearchParams((await getOAuthProviderState())?.query),client=query.get('client_id')
  // prompt=none asks for no page. It gets no grant, so it ends as consent_required.
  if(words(query.get('prompt')).includes('none'))return
  return client&&(await row(db,`SELECT id FROM mcp_connections
    WHERE session_id=$1 AND client=$2 AND created>$3 ORDER BY created DESC LIMIT 1`,session,client,now-pendingMs))?.id
}

function grantPlugin(db){
  // POST /itsademo/oauth-review: the assistant's name and return address, the
  // workspaces it already has, and if the sign-in is newer than the request.
  // Takes the signed query, or its sealed form after a reload. Answers both.
  const review=createAuthEndpoint('/itsademo/oauth-review',{method:'POST',use:[sessionMiddleware]},async ctx=>{
    const {user,session}=ctx.context.session,{secret}=ctx.context
    const query=typeof ctx.body?.sealed==='string'?unseal(secret,user.id,ctx.body.sealed):ctx.body?.oauth_query
    const {client,redirect,issued}=await clientOf(ctx,query)
    const {rows}=await db.query(`SELECT DISTINCT c.workspace FROM mcp_connections c
      WHERE c.owner_id=$1 AND c.client=$2 AND c.expires>$3 AND ${consented}`,[user.id,client.clientId,Date.now()])
    return ctx.json({query,sealed:seal(secret,user.id,query),name:client.name||'An MCP client',destination:where(redirect),
      connected:rows.map(r=>r.workspace),fresh:!(new Date(session.createdAt).getTime()<issued)})
  })
  // POST /itsademo/oauth-grant: the owner's choice, saved before the consent.
  // The older grant it replaces ends only after the new consent (settle).
  const grant=createAuthEndpoint('/itsademo/oauth-grant',{method:'POST',use:[sessionMiddleware]},async ctx=>{
    const body=ctx.body??{}
    const {client}=await clientOf(ctx,body.oauth_query)
    const {user,session}=ctx.context.session
    if(!user.emailVerified)throw bad('Verify your email first.')
    const permissions=body.permissions
    const keepConnected=body.days==='active'
    if(!Array.isArray(permissions)||permissions.length>3||!permissions.every(p=>extra.includes(p))||(!keepConnected&&![7,30,90].includes(body.days)))
      throw bad('Choose permissions and an expiry.')
    const owner=typeof body.workspace==='string'&&await row(db,`SELECT 1 FROM members WHERE workspace=$1 AND user_id=$2 AND role='owner'`,body.workspace,user.id)
    if(!owner)throw new APIError('FORBIDDEN',{message:'Only a workspace owner can connect an assistant.'})
    const now=Date.now()
    try{
      const connection=await transaction(db,async q=>{
        await q.query('UPDATE "oauthClient" SET last_grant=$2 WHERE "clientId"=$1',[client.clientId,now])
        return addConnection(q,{workspace:body.workspace,owner:user.id,name:(client.name||'MCP client').slice(0,60),
          permissions:[...new Set(permissions)],days:keepConnected?90:body.days,now,
          oauth:{client:client.clientId,session:session.id,keepConnected}})
      })
      return ctx.json({id:connection.id})
    }catch(error){
      if(error.status===409)throw bad('Revoke an old connection in Settings, then connect again.')
      throw error
    }
  })
  // Server only: the active access token's claims, or null. /mcp calls it.
  // Other failures, such as a lost database, must not look like a bad token:
  // the assistant would throw its tokens away. Better Auth also says "invalid"
  // when it could not read the client's document, so look the client up again.
  const verify=createAuthEndpoint('/itsademo/oauth-verify',{method:'POST',metadata:{SERVER_ONLY:true}},async ctx=>{
    const token=ctx.body?.token
    const opts=ctx.context.getPlugin('oauth-provider')?.options
    if(typeof token!=='string'||!opts)return ctx.json(null)
    const provider=getOAuthProviderApi(ctx,opts)
    try{return ctx.json(await provider.requireActiveAccessToken(token))}
    catch(error){if(!isAPIError(error))throw error}
    const hash=token.startsWith(ACCESS_PREFIX)&&await provider.hashToken(token.slice(ACCESS_PREFIX.length),'access_token')
    const client=hash&&(await row(db,'SELECT "clientId" AS id FROM "oauthAccessToken" WHERE token=$1',hash))?.id
    if(client)try{await provider.getClient(client)}
    catch(error){throw Object.assign(Error('Unable to check this assistant now. Try again.',{cause:error}),{status:503})}
    return ctx.json(null)
  })
  // Every authorization asks for both scopes: without ours, /mcp refuses the
  // token, and without refresh tokens an assistant loses access in an hour. It
  // also always shows the consent page: without that, a second sign-in within
  // pendingMs reuses the last choice, and the owner cannot pick another
  // workspace. There is no page to select an account, so that prompt goes.
  const ask={
    matcher:ctx=>ctx.path==='/oauth2/authorize',
    handler:createAuthMiddleware(async ctx=>{
      const query={...ctx.query}
      const prompt=words(query.prompt)
      query.scope=[...new Set([...words(query.scope),...OAUTH_SCOPES])].join(' ')
      // Better Auth runs this again inside the consent POST. Only the browser's
      // own GET asks, or the consent page would never end.
      if(ctx.request?.method==='GET'&&!prompt.includes('none'))
        query.prompt=[...new Set([...prompt.filter(p=>p!=='select_account'),'consent'])].join(' ')
      return {context:{query}}
    })
  }
  // A client that registers for fewer scopes could not ask for both later.
  const register={
    matcher:ctx=>ctx.path==='/oauth2/register',
    handler:createAuthMiddleware(async ctx=>{
      if(typeof ctx.body?.scope!=='string')return
      const scope=[...new Set([...ctx.body.scope.split(' ').filter(Boolean),...OAUTH_SCOPES])].join(' ')
      return {context:{body:{...ctx.body,scope}}}
    })
  }
  // The new consent exists now, so the grant it replaces ends. If this fails,
  // cleanGrants does it within a minute.
  const settle={
    matcher:ctx=>ctx.path==='/oauth2/consent',
    handler:createAuthMiddleware(async ctx=>{
      try{
        const user=(await getSessionFromCtx(ctx))?.user
        if(user)await transaction(db,q=>dropConnections(q,'c.owner_id=$1 AND '+replaced,[user.id]))
      }catch{console.error('Could not end a replaced assistant connection. Will retry.')}
    })
  }
  return {id:'itsademo-oauth',endpoints:{itsademoOAuthReview:review,itsademoOAuthGrant:grant,itsademoOAuthVerify:verify},hooks:{before:[ask,register],after:[settle]}}
}

// Every token check looks the client up, and VS Code's document says no-store:
// a fetch for each call, and refusals past Better Auth's limit of 30 a minute.
const keepAnHour=read=>async(...args)=>{
  const answer=await read(...args)
  if(answer.status!==200&&answer.status!==304)return answer
  const headers=new Headers(answer.headers)
  for(const name of ['age','date','expires','vary'])headers.delete(name)
  headers.set('cache-control','max-age='+HOUR)
  return new Response(answer.status===304?null:answer.body,{status:answer.status,headers})
}

export function oauthPlugins(db,resources,clientMetadata=fetchClientMetadataResource){
  return [
    oauthProvider({
      scopes:OAUTH_SCOPES,loginPage:LOGIN_PAGE,consentPage:CONSENT_PAGE,disableJwtPlugin:true,
      grantTypes:['authorization_code','refresh_token'],
      allowDynamicClientRegistration:true,allowUnauthenticatedClientRegistration:true,
      clientRegistrationDefaultApplicationType:'infer',clientRegistrationDefaultResources:resources,
      resources:resources.map(identifier=>({identifier,name:'ItsaDemo! Workspace',allowedScopes:OAUTH_SCOPES})),
      // Every address is this one endpoint. A client that signed in before an
      // address changed must be able to ask for the new one.
      resourceSeedMode:'merge',enforcePerClientResources:false,
      accessTokenExpiresIn:HOUR,refreshTokenExpiresIn:90*DAY,
      // A refresh whose answer got lost may be sent again and gets the same
      // answer. Later reuse is still theft.
      refreshTokenReuseInterval:30,
      clientPrivileges:()=>false,
      postLogin:{page:CONSENT_PAGE,shouldRedirect:()=>false,consentReferenceId:({session})=>pendingGrant(db,session.id,Date.now())},
      customAccessTokenClaims:({referenceId})=>referenceId?{[GRANT_CLAIM]:referenceId}:{},
      prefix:{opaqueAccessToken:ACCESS_PREFIX,refreshToken:'iad_rt_'},
      // Claude and other hosted assistants share a few addresses.
      rateLimit:{token:{window:60,max:600},register:{window:60,max:60},authorize:{window:60,max:60}}
    }),
    // CIMD: a client names itself by an HTTPS address instead of registering.
    // The fetch resolves DNS once, refuses private addresses and never redirects.
    // While that site is down, its last good document counts for a day.
    cimd({fetchClientMetadataResource:keepAnHour(clientMetadata),metadataRevalidationInterval:'60m',metadataStaleIfError:'24h'}),
    grantPlugin(db)
  ]
}

// The grant behind an access token that names this MCP endpoint, or null.
export async function tokenGrant(api,resources,token){
  const claims=await api.itsademoOAuthVerify({body:{token}})
  if(!claims)return null
  const scopes=typeof claims.scope==='string'?claims.scope.split(' '):[]
  const aud=claims.aud===undefined?[]:[claims.aud].flat()
  if(!scopes.includes(MCP_SCOPE)||!aud.every(a=>resources.includes(a))||typeof claims[GRANT_CLAIM]!=='string'||
     typeof claims.sub!=='string'||typeof claims.client_id!=='string')return null
  return {grant:claims[GRANT_CLAIM],user:claims.sub,client:claims.client_id}
}

// RFC 9728: where a client that got a 401 finds how to sign in.
export const resourceMetadata=(origin,resource)=>({resource,authorization_servers:[origin+'/api/auth'],
  scopes_supported:OAUTH_SCOPES,bearer_methods_supported:['header'],resource_name:'ItsaDemo! Workspace'})

// A password reset ends every assistant connection, token and consent of that
// person. The password is already changed here, so a failure must not fail the
// reset: sinceReset refuses the old connections, and cleanGrants removes them.
export const forgetAssistants=(db,owner)=>transaction(db,async q=>{
  await dropConnections(q,'c.owner_id=$1',[owner])
  for(const table of ['oauthAccessToken','oauthRefreshToken','oauthConsent'])
    await q.query(`DELETE FROM "${table}" WHERE "userId"=$1`,[owner])
}).catch(()=>console.error('Could not remove assistant connections after a password reset. Will retry.'))

// Ended, spent, replaced and never-consented grants, expired tokens, and clients that
// nobody connected. Anyone may register, so unused clients go after a day. A
// client a person once connected stays 90 days after its longest grant, so the
// assistant can ask again.
export async function cleanGrants(db){
  const now=Date.now()
  await transaction(db,q=>dropConnections(q,`c.client IS NOT NULL AND (c.expires<=$1 OR ${replaced} OR c.created<$2
    AND (NOT ${consented} OR ${spent}))`,[now,now-pendingMs]))
  await transaction(db,q=>dropConnections(q,'NOT '+sinceReset,[]))
  // The answer kept for a repeated refresh can be decrypted. Its time is over.
  await db.query(`UPDATE "oauthRefreshToken" SET "rotationReplayResponse"=NULL
    WHERE "rotationReplayResponse" IS NOT NULL AND "rotationReplayExpiresAt"<$1`,[new Date(now)])
  for(const table of ['oauthAccessToken','oauthRefreshToken','oauthClientAssertion'])
    await db.query(`DELETE FROM "${table}" WHERE "expiresAt"<$1`,[new Date(now)])
  await db.query(`DELETE FROM "oauthClient" c WHERE c."createdAt"<$1 AND (c.last_grant IS NULL OR c.last_grant<$2)
    AND NOT EXISTS(SELECT 1 FROM mcp_connections m WHERE m.client=c."clientId")`,[new Date(now-DAY*1000),now-180*DAY*1000])
}
