import { oauthProvider,getOAuthProviderApi,verifyOAuthQueryParams } from '@better-auth/oauth-provider'
import { cimd } from '@better-auth/cimd'
import { fetchClientMetadataResource } from '@better-auth/cimd/node'
import { APIError,createAuthEndpoint,createAuthMiddleware,isAPIError,sessionMiddleware } from 'better-auth/api'
import { row,transaction } from './database.mjs'
import { addConnection,dropConnections,pendingMs } from './workspace-mcp.mjs'

// OAuth for MCP clients, the same setup as WizeLens: Better Auth's OAuth
// provider (open dynamic registration, PKCE, opaque tokens) plus CIMD. Each
// consent is tied to a grant: one ordinary connection in Workspace Settings
// with a workspace, permissions and an expiry.
export const MCP_SCOPE='itsademo:workspace'
export const OFFLINE_SCOPE='offline_access'
export const OAUTH_SCOPES=[MCP_SCOPE,OFFLINE_SCOPE]
const GRANT_CLAIM='iad_grant'
// Better Auth appends the signed query, so it rides in the fragment and
// never reaches a server log.
const LOGIN_PAGE='/workspace#oauth'
const CONSENT_PAGE='/workspace#oauth-consent'
const extra=['edit','record','videos']
const HOUR=3600,DAY=24*HOUR
export const mcpResource=origin=>origin+'/mcp'

const bad=message=>new APIError('BAD_REQUEST',{message})
const where=uri=>{
  const url=URL.parse(uri??'')
  if(!url)return {kind:'app',name:String(uri)}
  if(url.protocol==='https:')return {kind:'web',name:url.host}
  if(url.protocol==='http:')return {kind:'local',name:url.host}
  return {kind:'app',name:url.protocol.slice(0,-1)}
}

// The client of a signed query from the consent page. Throws when the
// signature or its time is off.
async function clientOf(ctx,query){
  if(typeof query!=='string'||query.length>16384||!await verifyOAuthQueryParams(query,ctx.context.secret))
    throw bad('This sign-in link is not valid any more. Connect the assistant again.')
  const params=new URLSearchParams(query),id=params.get('client_id')
  const client=id&&await ctx.context.adapter.findOne({model:'oauthClient',where:[{field:'clientId',value:id}]})
  if(!client||client.disabled)throw bad('This assistant is not registered any more. Connect it again.')
  return {client,redirect:params.get('redirect_uri')}
}

// The grant the session just chose on the consent page.
const pendingGrant=async(db,session,now)=>(await row(db,`SELECT id FROM mcp_connections
  WHERE session_id=$1 AND client IS NOT NULL AND created>$2 ORDER BY created DESC LIMIT 1`,session,now-pendingMs))?.id

function grantPlugin(db){
  // POST /itsademo/oauth-review: the assistant's name and return address.
  const review=createAuthEndpoint('/itsademo/oauth-review',{method:'POST',use:[sessionMiddleware]},async ctx=>{
    const {client,redirect}=await clientOf(ctx,ctx.body?.oauth_query)
    return ctx.json({name:client.name||'An MCP client',destination:where(redirect)})
  })
  // POST /itsademo/oauth-grant: the owner's choice, saved before the consent.
  // An older grant of this person to this client ends with its tokens.
  const grant=createAuthEndpoint('/itsademo/oauth-grant',{method:'POST',use:[sessionMiddleware]},async ctx=>{
    const body=ctx.body??{}
    const {client}=await clientOf(ctx,body.oauth_query)
    const {user,session}=ctx.context.session
    if(!user.emailVerified)throw bad('Verify your email first.')
    const permissions=body.permissions
    if(!Array.isArray(permissions)||permissions.length>3||!permissions.every(p=>extra.includes(p))||![7,30,90].includes(body.days))
      throw bad('Choose permissions and an expiry.')
    const owner=typeof body.workspace==='string'&&await row(db,`SELECT 1 FROM members WHERE workspace=$1 AND user_id=$2 AND role='owner'`,body.workspace,user.id)
    if(!owner)throw new APIError('FORBIDDEN',{message:'Only a workspace owner can connect an assistant.'})
    const now=Date.now()
    try{
      const connection=await transaction(db,async q=>{
        await dropConnections(q,'c.owner_id=$1 AND c.client=$2',[user.id,client.clientId])
        await q.query('UPDATE "oauthClient" SET last_grant=$2 WHERE "clientId"=$1',[client.clientId,now])
        return addConnection(q,{workspace:body.workspace,owner:user.id,name:(client.name||'MCP client').slice(0,60),
          permissions:[...new Set(permissions)],days:body.days,now,oauth:{client:client.clientId,session:session.id}})
      })
      return ctx.json({id:connection.id})
    }catch(error){
      if(error.status===409)throw bad('Revoke an old connection in Settings, then connect again.')
      throw error
    }
  })
  // Server only: the active access token's claims, or null. /mcp calls it.
  // Other failures, such as a lost database, must not look like a bad token:
  // the assistant would throw its tokens away.
  const verify=createAuthEndpoint('/itsademo/oauth-verify',{method:'POST',metadata:{SERVER_ONLY:true}},async ctx=>{
    const token=ctx.body?.token
    const opts=ctx.context.getPlugin('oauth-provider')?.options
    if(typeof token!=='string'||!opts)return ctx.json(null)
    try{return ctx.json(await getOAuthProviderApi(ctx,opts).requireActiveAccessToken(token))}
    catch(error){if(isAPIError(error))return ctx.json(null);throw error}
  })
  // Every authorization asks for refresh tokens, so an assistant keeps access
  // until the owner ends it or the grant expires. It also always shows the
  // consent page: without that, a second sign-in within pendingMs reuses the
  // last choice, and the owner cannot pick another workspace.
  const ask={
    matcher:ctx=>ctx.path==='/oauth2/authorize',
    handler:createAuthMiddleware(async ctx=>{
      const query={...ctx.query}
      const words=value=>typeof value==='string'?value.split(' ').filter(Boolean):[]
      const scope=words(query.scope),prompt=words(query.prompt)
      if(scope.length&&!scope.includes(OFFLINE_SCOPE))query.scope=[...scope,OFFLINE_SCOPE].join(' ')
      // Better Auth runs this again inside the consent POST. Only the browser's
      // own GET asks, or the consent page would never end.
      if(ctx.request?.method==='GET'&&!prompt.includes('none')&&!prompt.includes('consent'))query.prompt=[...prompt,'consent'].join(' ')
      return {context:{query}}
    })
  }
  return {id:'itsademo-oauth',endpoints:{itsademoOAuthReview:review,itsademoOAuthGrant:grant,itsademoOAuthVerify:verify},hooks:{before:[ask]}}
}

export function oauthPlugins(db,origin,clientMetadata=fetchClientMetadataResource){
  const resources=[mcpResource(origin)]
  return [
    oauthProvider({
      scopes:OAUTH_SCOPES,loginPage:LOGIN_PAGE,consentPage:CONSENT_PAGE,disableJwtPlugin:true,
      grantTypes:['authorization_code','refresh_token'],
      allowDynamicClientRegistration:true,allowUnauthenticatedClientRegistration:true,
      clientRegistrationDefaultApplicationType:'infer',clientRegistrationDefaultResources:resources,
      resources:resources.map(identifier=>({identifier,name:'ItsaDemo! Workspace',allowedScopes:OAUTH_SCOPES})),
      resourceSeedMode:'merge',
      accessTokenExpiresIn:HOUR,refreshTokenExpiresIn:90*DAY,
      clientPrivileges:()=>false,
      postLogin:{page:CONSENT_PAGE,shouldRedirect:()=>false,consentReferenceId:({session})=>pendingGrant(db,session.id,Date.now())},
      customAccessTokenClaims:({referenceId})=>referenceId?{[GRANT_CLAIM]:referenceId}:{},
      prefix:{opaqueAccessToken:'iad_at_',refreshToken:'iad_rt_'},
      // Claude and other hosted assistants share a few addresses.
      rateLimit:{token:{window:60,max:600},register:{window:60,max:60},authorize:{window:60,max:60}}
    }),
    // CIMD: a client names itself by an HTTPS address instead of registering.
    // The fetch resolves DNS once, refuses private addresses and never redirects.
    cimd({fetchClientMetadataResource:clientMetadata,metadataRevalidationInterval:'60m'}),
    grantPlugin(db)
  ]
}

// The grant behind an access token that names this MCP endpoint, or null.
export async function tokenGrant(api,origin,token){
  const claims=await api.itsademoOAuthVerify({body:{token}})
  if(!claims)return null
  const scopes=typeof claims.scope==='string'?claims.scope.split(' '):[]
  const aud=claims.aud===undefined?[]:[claims.aud].flat()
  if(!scopes.includes(MCP_SCOPE)||!aud.every(a=>a===mcpResource(origin))||typeof claims[GRANT_CLAIM]!=='string'||
     typeof claims.sub!=='string'||typeof claims.client_id!=='string')return null
  return {grant:claims[GRANT_CLAIM],user:claims.sub,client:claims.client_id}
}

// RFC 9728: where a client that got a 401 finds how to sign in.
export const resourceMetadata=origin=>({resource:mcpResource(origin),authorization_servers:[origin+'/api/auth'],
  scopes_supported:OAUTH_SCOPES,bearer_methods_supported:['header'],resource_name:'ItsaDemo! Workspace'})

// A password reset ends every assistant connection, token and consent of that person.
export const forgetAssistants=(db,owner)=>transaction(db,async q=>{
  await dropConnections(q,'c.owner_id=$1',[owner])
  for(const table of ['oauthAccessToken','oauthRefreshToken','oauthConsent'])
    await q.query(`DELETE FROM "${table}" WHERE "userId"=$1`,[owner])
})

// Ended and never-consented grants, expired tokens, and clients that nobody
// connected. Anyone may register, so unused clients go after a day. A client a
// person once connected stays 90 days, so the assistant can ask again.
export async function cleanGrants(db){
  const now=Date.now()
  await transaction(db,q=>dropConnections(q,`c.client IS NOT NULL AND (c.expires<=$1 OR c.created<$2
    AND NOT EXISTS(SELECT 1 FROM "oauthConsent" k WHERE k."referenceId"=c.id))`,[now,now-pendingMs]))
  for(const table of ['oauthAccessToken','oauthRefreshToken','oauthClientAssertion'])
    await db.query(`DELETE FROM "${table}" WHERE "expiresAt"<$1`,[new Date(now)])
  await db.query(`DELETE FROM "oauthClient" c WHERE c."createdAt"<$1 AND (c.last_grant IS NULL OR c.last_grant<$2)
    AND NOT EXISTS(SELECT 1 FROM mcp_connections m WHERE m.client=c."clientId")`,[new Date(now-DAY*1000),now-90*DAY*1000])
}
