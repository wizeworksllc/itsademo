// OAuth sign-in for the Workspace MCP endpoint, driven by the real SDK client
// and a real browser: discovery, registration, sign-in, consent, PKCE,
// refresh rotation, revocation and the password reset cut-off.
import assert from 'node:assert/strict'
import {randomUUID,createHash,randomBytes} from 'node:crypto'
import {mkdtemp,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {chromium} from 'playwright'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import {UnauthorizedError} from '@modelcontextprotocol/sdk/client/auth.js'
import {start} from '../platform/dev.mjs'
import {fixture} from '../platform/fixtures.mjs'
import {submit} from '../platform/workspace-qa.mjs'

const folder=await mkdtemp(join(tmpdir(),'itsademo-mcp-oauth-'))
const {db,config,close}=await fixture()
const messages=[],sessions=[]
const callback='http://127.0.0.1:47999/callback'
let server,browser
class Provider {
  constructor(name){this.name=name;this.info=undefined;this.saved=undefined;this.verifier=undefined;this.authUrl=undefined}
  get redirectUrl(){return callback}
  get clientMetadata(){return {client_name:this.name,redirect_uris:[callback],grant_types:['authorization_code','refresh_token'],
    response_types:['code'],token_endpoint_auth_method:'none'}}
  state(){return 'check-state'}
  clientInformation(){return this.info}
  saveClientInformation(info){this.info=info}
  tokens(){return this.saved}
  saveTokens(tokens){this.saved=tokens}
  redirectToAuthorization(url){this.authUrl=url}
  saveCodeVerifier(value){this.verifier=value}
  codeVerifier(){return this.verifier}
  invalidateCredentials(){}
}
try{
  server=await start({folder,database:config,port:0,workers:false,authOptions:{send:async m=>messages.push(m)}})
  const {origin}=server,url=new URL(origin+'/mcp')
  const json=async(path,init)=>{const r=await fetch(origin+path,init);return {status:r.status,body:await r.json().catch(()=>null),headers:r.headers}}
  const post=(path,values,headers={})=>json(path,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded',...headers},body:new URLSearchParams(values)})

  const challenge=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})
  assert.equal(challenge.status,401)
  const pointer=/resource_metadata="([^"]+)"/.exec(challenge.headers.get('www-authenticate'))?.[1]
  assert.equal(pointer,origin+'/.well-known/oauth-protected-resource/mcp')
  const resource=await json(new URL(pointer).pathname)
  assert.deepEqual([resource.body.resource,resource.body.authorization_servers],[url.href,[origin]])
  assert.equal(resource.headers.get('access-control-allow-origin'),'*')
  const meta=(await json('/.well-known/oauth-authorization-server')).body
  assert.equal(meta.issuer,origin)
  assert.deepEqual(meta.code_challenge_methods_supported,['S256'])
  assert.match((await fetch(url,{method:'POST',headers:{Authorization:'Bearer iad_mcp_'+'0'.repeat(64)}})).headers.get('www-authenticate'),/error="invalid_token"/)
  console.log('Protected resource and authorization server metadata passed.')

  const register=body=>json('/oauth/register',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
  for(const uri of ['javascript:alert(1)','http://example.com/cb','https://example.com/cb#x','data:text/html,x'])
    assert.equal((await register({redirect_uris:[uri]})).body.error,'invalid_redirect_uri',uri)
  const confidential=(await register({client_name:'Secret\u0000 client',redirect_uris:['https://assistant.example/cb']})).body
  assert.equal(confidential.client_name,'Secret client')
  assert.ok(confidential.client_secret.startsWith('iad_mcs_'))
  assert.ok(!JSON.stringify((await db.query('SELECT * FROM oauth_clients')).rows).includes(confidential.client_secret))
  assert.equal((await post('/oauth/token',{grant_type:'refresh_token',refresh_token:'x',client_id:confidential.client_id,client_secret:'wrong'})).status,401)
  const native=(await register({redirect_uris:['cursor://anysphere.example/oauth','http://127.0.0.1/cb'],token_endpoint_auth_method:'none'})).body
  assert.equal(native.client_secret,undefined)
  console.log('Dynamic client registration and client authentication passed.')

  // Sign in through the assistant's own link, starting signed out.
  const email='oauth-owner@example.com',password=randomUUID()
  browser=await chromium.launch({channel:'chrome',headless:true,chromiumSandbox:true})
  const context=await browser.newContext({viewport:{width:1280,height:900}})
  const page=await context.newPage()
  page.setDefaultTimeout(8000)
  const auth=(path,data)=>page.request.post(origin+'/api/auth/'+path,{headers:{origin},data})
  assert.ok((await auth('sign-up/email',{email,password,name:'OAuth owner'})).ok())
  await db.query('UPDATE "user" SET "emailVerified"=true WHERE email=$1',[email])
  let returned
  await page.route(callback+'**',route=>{returned=new URL(route.request().url());return route.fulfill({body:'Returned'})})
  async function consent(link,{grant=['edit'],deny=false}={}){
    returned=undefined
    await page.goto(link)
    await page.locator('#login:visible, #question').first().waitFor()
    if(await page.isVisible('#login')){
      await page.fill('#email',email)
      await page.fill('#password',password)
      await page.click('#enter')
    }
    await page.waitForSelector('#question:has-text("Connect ")')
    if(deny)await page.click('#prompt [data-act=dismiss]')
    else{
      for(const p of ['edit','record','videos'])await page.setChecked('#prompt [name='+p+']',grant.includes(p))
      await submit(page)
    }
    await page.waitForURL('http://127.0.0.1:47999/**')
    assert.equal(returned.searchParams.get('iss'),origin)
    return returned
  }
  async function connect(provider,grant){
    await assert.rejects(new Client({name:'c',version:'1'}).connect(new StreamableHTTPClientTransport(url,{authProvider:provider})),UnauthorizedError)
    assert.ok(provider.authUrl)
    const back=await consent(provider.authUrl.href,{grant})
    assert.equal(back.searchParams.get('state'),'check-state')
    const transport=new StreamableHTTPClientTransport(url,{authProvider:provider})
    await transport.finishAuth(back.searchParams.get('code'))
    const client=new Client({name:'c',version:'1'})
    await client.connect(new StreamableHTTPClientTransport(url,{authProvider:provider}))
    sessions.push(client)
    return client
  }
  const provider=new Provider('Check assistant')
  const assistant=await connect(provider,['edit'])
  const names=(await assistant.listTools()).tools.map(t=>t.name)
  assert.ok(names.includes('create_scenario')&&!names.includes('request_recording')&&!names.includes('get_recording'))
  assert.equal(provider.saved.scope,'read edit')
  assert.ok(provider.saved.access_token.startsWith('iad_mcp_')&&provider.saved.refresh_token.startsWith('iad_mrt_'))
  assert.ok(provider.saved.expires_in<=3600)
  const listed=(await assistant.callTool({name:'list_scenarios',arguments:{}})).structuredContent
  assert.ok(Array.isArray(listed.scenarios))
  const stored=(await db.query('SELECT * FROM mcp_connections WHERE client IS NOT NULL')).rows
  assert.equal(stored.length,1)
  assert.equal(stored[0].name,'Check assistant')
  assert.ok(!JSON.stringify(stored).includes(provider.saved.access_token)&&!JSON.stringify(stored).includes(provider.saved.refresh_token))
  console.log('Signed-out sign-in, consent, narrowed scopes, PKCE exchange and SDK tool access passed.')

  const bearer=token=>fetch(url,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json',Accept:'application/json, text/event-stream'},
    body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/list',params:{}})})
  const first=provider.saved,client_id=provider.info.client_id
  const rotated=(await post('/oauth/token',{grant_type:'refresh_token',refresh_token:first.refresh_token,client_id,resource:url.href})).body
  assert.ok(rotated.access_token&&rotated.refresh_token!==first.refresh_token)
  assert.equal((await bearer(first.access_token)).status,401)
  assert.equal((await bearer(rotated.access_token)).status,200)
  assert.equal((await post('/oauth/token',{grant_type:'refresh_token',refresh_token:rotated.refresh_token,client_id:native.client_id})).body.error,'invalid_grant')
  assert.equal((await post('/oauth/token',{grant_type:'refresh_token',refresh_token:first.refresh_token,client_id})).body.error,'invalid_grant')
  assert.equal((await bearer(rotated.access_token)).status,401)
  assert.equal((await post('/oauth/token',{grant_type:'refresh_token',refresh_token:rotated.refresh_token,client_id})).body.error,'invalid_grant')
  console.log('Refresh rotation, client binding and stolen refresh token cut-off passed.')

  // A hand-built sign-in: PKCE, single-use codes, loopback ports and denial.
  const verifier=randomBytes(32).toString('base64url')
  const link=(values)=>origin+'/oauth/authorize?'+new URLSearchParams({response_type:'code',client_id:native.client_id,
    redirect_uri:'http://127.0.0.1:47999/cb',code_challenge:createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method:'S256',state:'manual',resource:url.href,scope:'read videos',...values})
  const raw=path=>fetch(path,{redirect:'manual'})
  assert.equal((await raw(origin+'/oauth/authorize?client_id='+randomUUID())).status,400)
  assert.equal((await raw(link({redirect_uri:'http://127.0.0.1:47999/other'}))).status,400)
  for(const bad of [{code_challenge_method:'plain'},{resource:'https://elsewhere.example/mcp'},{response_type:'token'},{scope:'admin'}]){
    const r=await raw(link(bad))
    assert.deepEqual([r.status,r.headers.get('location')],[400,null],JSON.stringify(bad))
  }
  await page.route('http://127.0.0.1:47999/cb**',route=>{returned=new URL(route.request().url());return route.fulfill({body:'Returned'})})
  const manual=await consent(link(),{grant:['videos']})
  assert.equal(manual.searchParams.get('state'),'manual')
  const code=manual.searchParams.get('code')
  const exchange=values=>post('/oauth/token',{grant_type:'authorization_code',code,client_id:native.client_id,redirect_uri:'http://127.0.0.1:47999/cb',...values})
  assert.equal((await exchange({code_verifier:randomBytes(32).toString('base64url')})).body.error,'invalid_grant')
  assert.equal((await exchange({code_verifier:verifier})).body.error,'invalid_grant')
  const denied=await consent(link(),{deny:true})
  assert.deepEqual([denied.searchParams.get('error'),denied.searchParams.get('state'),denied.searchParams.get('code')],['access_denied','manual',null])
  const good=await consent(link(),{grant:['videos']})
  const granted=(await post('/oauth/token',{grant_type:'authorization_code',code:good.searchParams.get('code'),code_verifier:verifier,
    client_id:native.client_id,redirect_uri:'http://127.0.0.1:47999/cb'})).body
  assert.equal(granted.scope,'read videos')
  assert.equal((await bearer(granted.access_token)).status,200)
  assert.equal((await post('/oauth/revoke',{token:granted.refresh_token,client_id:native.client_id})).status,200)
  assert.equal((await bearer(granted.access_token)).status,401)
  console.log('Single-use codes, wrong verifier, loopback ports, wrong resource, denial and revocation passed.')

  // A password reset ends keys and OAuth grants alike.
  const second=new Provider('Reset assistant')
  await connect(second,[])
  const {workspace}=(await db.query(`SELECT workspace FROM mcp_connections WHERE name='Reset assistant'`)).rows[0]
  const project=(await db.query('SELECT id FROM projects WHERE workspace=$1 LIMIT 1',[workspace])).rows[0].id
  const api=async(path,data={})=>{
    const r=await page.request.post(origin+'/v1/'+path,{headers:{origin,'X-Itsademo':'preview','X-Workspace':workspace,'X-Project':project},data})
    assert.ok(r.ok(),path+' '+r.status())
    return r.json()
  }
  const key=(await api('mcp/create',{name:'Key',permissions:[],days:7})).key
  assert.deepEqual((await api('mcp/list')).map(c=>c.oauth).sort(),[false,true])
  assert.equal((await bearer(key)).status,200)
  assert.equal((await bearer(second.saved.access_token)).status,200)
  assert.ok((await auth('request-password-reset',{email})).ok())
  const reset=messages.at(-1).text.match(/#reset=(\S+)/)[1]
  assert.ok((await auth('reset-password',{token:decodeURIComponent(reset),newPassword:randomUUID()})).ok())
  assert.equal((await bearer(key)).status,401)
  assert.equal((await bearer(second.saved.access_token)).status,401)
  assert.equal((await post('/oauth/token',{grant_type:'refresh_token',refresh_token:second.saved.refresh_token,client_id:second.info.client_id})).body.error,'invalid_grant')
  assert.equal((await db.query('SELECT count(*)::int AS n FROM mcp_connections')).rows[0].n,0)
  console.log('Password reset revokes access keys, OAuth tokens and refresh tokens passed.')
} finally {
  for(const session of sessions)await session.close().catch(()=>{})
  await browser?.close()
  await server?.close()
  await close()
  await rm(folder,{recursive:true,force:true})
}
