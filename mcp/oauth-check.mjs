// OAuth sign-in for the Workspace MCP endpoint, driven by the real SDK client
// and a real browser: discovery, dynamic registration, sign-in, consent, PKCE,
// refresh, revocation, denial and the password reset cut-off. The platform
// uses Better Auth's OAuth provider and CIMD, the same setup as WizeLens.
import assert from 'node:assert/strict'
import {randomUUID,createHash,randomBytes} from 'node:crypto'
import {mkdtemp,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {createServer} from 'node:net'
import {once} from 'node:events'
import {chromium} from 'playwright'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import {UnauthorizedError} from '@modelcontextprotocol/sdk/client/auth.js'
import {start} from '../platform/dev.mjs'
import {fixture} from '../platform/fixtures.mjs'
import {cleanGrants} from '../platform/oauth.mjs'

const folder=await mkdtemp(join(tmpdir(),'itsademo-mcp-oauth-'))
const {db,config,close}=await fixture()
const messages=[],sessions=[]
const callback='http://127.0.0.1:47999/callback'
// VS Code and ChatGPT name themselves by an HTTPS address. The real fetch only
// reads public addresses, so the test answers this one itself.
const document={client_id:'https://client.example/oauth/client.json',client_name:'Metadata assistant',redirect_uris:[callback],
  grant_types:['authorization_code','refresh_token'],response_types:['code'],token_endpoint_auth_method:'none'}
const site={asked:0,status:200}
const clientMetadata=async input=>{
  if(String(input instanceof Request?input.url:input)!==document.client_id)return new Response('no',{status:404})
  site.asked++
  return site.status===200?Response.json(document,{headers:{'Cache-Control':'no-store'}}):new Response('down',{status:site.status})
}
let server,browser
class Provider {
  constructor(name){this.name=name}
  get redirectUrl(){return callback}
  get clientMetadata(){return {client_name:this.name,redirect_uris:[callback],grant_types:['authorization_code','refresh_token'],
    response_types:['code'],token_endpoint_auth_method:'none'}}
  state(){return 'check*state'}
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
  // As in production, assistants use their own host and sign-in stays on Studio.
  const probe=createServer().listen(0,'127.0.0.1')
  await once(probe,'listening')
  const {port}=probe.address()
  await new Promise(done=>probe.close(done))
  const mcpOrigin='http://localhost:'+port
  const proofs={'openai-apps-challenge':'code-123','glama.json':{maintainers:[]}}
  server=await start({folder,database:config,port,mcpOrigin,storeProofs:JSON.stringify(proofs),workers:false,authOptions:{send:async m=>messages.push(m),clientMetadata}})
  const {origin}=server,url=new URL(mcpOrigin)
  const json=async(path,init)=>{const r=await fetch(origin+path,init);return {status:r.status,body:await r.json().catch(()=>null),headers:r.headers}}
  const form=(path,values)=>json(path,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams(values)})
  const register=body=>json('/api/auth/oauth2/register',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})

  const refused=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})
  const challenge=refused.headers.get('www-authenticate')
  assert.equal(refused.status,401)
  assert.match(challenge,/scope="itsademo:workspace offline_access"/)
  const pointer=/resource_metadata="([^"]+)"/.exec(challenge)?.[1]
  assert.equal(pointer,mcpOrigin+'/.well-known/oauth-protected-resource')
  const withPath=await fetch(mcpOrigin+'/mcp',{method:'POST'})
  assert.ok(withPath.headers.get('www-authenticate').includes(pointer+'/mcp"'))
  assert.equal((await (await fetch(pointer+'/mcp')).json()).resource,mcpOrigin+'/mcp')
  // Each host serves only its own part.
  for(const path of ['/workspace','/desk.mjs','/auth-settings','/api/auth/oauth2/authorize','/api/auth/get-session','/v1/workspace','/?x=1','/mcp/other'])
    assert.equal((await fetch(mcpOrigin+path)).status,404,path)
  for(const path of ['/mcp','/mcp/videos/'+randomUUID(),'/.well-known/oauth-protected-resource','/.well-known/oauth-protected-resource/mcp'])
    assert.equal((await fetch(origin+path)).status,404,path)
  assert.equal((await fetch(mcpOrigin+'/mcp/videos/'+randomUUID())).status,401)
  // AI stores read their code on the assistant host, as text or JSON.
  const proof=await fetch(mcpOrigin+'/.well-known/openai-apps-challenge')
  assert.deepEqual([proof.status,await proof.text()],[200,'code-123'])
  assert.match(proof.headers.get('content-type'),/^text\/plain/)
  assert.deepEqual(await (await fetch(mcpOrigin+'/.well-known/glama.json')).json(),proofs['glama.json'])
  assert.equal((await fetch(mcpOrigin+'/.well-known/google-connected-apps')).status,404)
  assert.ok((await fetch(origin+'/.well-known/openai-apps-challenge')).status>=400)
  assert.equal((await (await fetch(origin+'/auth-settings')).json()).mcp,mcpOrigin)
  assert.equal((await (await fetch(mcpOrigin+'/.well-known/oauth-authorization-server')).json()).issuer,origin+'/api/auth')
  assert.match((await fetch(url,{method:'POST',headers:{Authorization:'Bearer iad_at_'+'x'.repeat(40)}})).headers.get('www-authenticate'),/error="invalid_token"/)
  const found=await fetch(pointer),resource=await found.json()
  assert.deepEqual([resource.resource,resource.authorization_servers],[mcpOrigin,[origin+'/api/auth']])
  assert.equal(found.headers.get('access-control-allow-origin'),'*')
  const meta=(await json('/.well-known/oauth-authorization-server/api/auth')).body
  assert.equal(meta.issuer,origin+'/api/auth')
  assert.deepEqual(meta.code_challenge_methods_supported,['S256'])
  assert.equal(meta.client_id_metadata_document_supported,true)
  for(const [name,path] of [['authorization_endpoint','authorize'],['token_endpoint','token'],['registration_endpoint','register'],['revocation_endpoint','revoke']])
    assert.equal(meta[name],origin+'/api/auth/oauth2/'+path)
  for(const uri of ['javascript:alert(1)','data:text/html,x'])
    assert.ok((await register({client_name:'Bad',redirect_uris:[uri],token_endpoint_auth_method:'none'})).status>=400,uri)
  for(const [method,path] of [['POST','create-client'],['GET','get-clients'],['POST','introspect'],['GET','userinfo']])
    assert.ok([404,405,403].includes((await fetch(origin+'/api/auth/oauth2/'+path,{method,headers:{'Content-Type':'application/json',origin},
      ...(method==='POST'?{body:'{}'}:{})})).status),path)
  console.log('Discovery, CIMD support, registration rules and closed routes passed.')

  const email='oauth-owner@example.com',password=randomUUID()
  browser=await chromium.launch({channel:'chrome',headless:true,chromiumSandbox:true})
  const context=await browser.newContext({viewport:{width:1280,height:900}})
  const page=await context.newPage()
  page.setDefaultTimeout(10000)
  const auth=(path,data)=>page.request.post(origin+'/api/auth/'+path,{headers:{origin},data})
  assert.ok((await auth('sign-up/email',{email,password,name:'OAuth owner'})).ok())
  await db.query('UPDATE "user" SET "emailVerified"=true WHERE email=$1',[email])
  // Later steps make connections look an hour old. The password must be older.
  await db.query(`UPDATE account SET "updatedAt"=now()-interval '2 hours'`)
  assert.ok((await auth('sign-in/email',{email,password})).ok())
  const home=(await (await page.request.post(origin+'/v1/workspace',{headers:{origin,'X-Itsademo':'preview'},data:{}})).json())
  const scope={'X-Workspace':home.active.id,'X-Project':home.selected.id}
  const api=async(path,data={})=>{
    const r=await page.request.post(origin+'/v1/'+path,{headers:{origin,'X-Itsademo':'preview',...scope},data})
    assert.ok(r.ok(),path+' '+r.status())
    return r.json()
  }
  const second=(await api('workspaces/create',{name:'Second workspace'})).workspace
  await context.clearCookies()

  let returned
  await page.route('http://127.0.0.1:47999/**',route=>{returned=new URL(route.request().url());return route.fulfill({body:'Returned'})})
  // Follow the assistant's own link, sign in when asked, then decide.
  async function consent(link,{grant=[],workspace,deny=false,login,before}={}){
    returned=undefined
    await page.goto(link)
    await page.locator('#login:visible, #question').first().waitFor()
    if(login&&await page.isVisible('#question')){
      // A link alone never ends the session.
      assert.match(await page.textContent('#question'),/Sign in again/)
      assert.equal((await (await page.request.get(origin+'/auth-session')).json()).signedIn,true)
      await page.click('#prompt button.primary')
      await page.waitForSelector('#login:visible')
    }
    if(login!==undefined)assert.equal(await page.isVisible('#login'),login)
    if(await page.isVisible('#login')){
      await page.fill('#email',email)
      await page.fill('#password',password)
      await page.click('#enter')
    }
    await page.waitForSelector('#question:has-text("Connect ")')
    await before?.()
    if(workspace)await page.selectOption('#prompt [name=workspace]',workspace)
    for(const p of grant)await page.check('#prompt [name='+p+']')
    await page.click(deny?'#prompt [data-act=dismiss]':'#prompt button.primary')
    await page.waitForURL('http://127.0.0.1:47999/**')
    return returned
  }
  async function connect(provider,options){
    await assert.rejects(new Client({name:'c',version:'1'}).connect(new StreamableHTTPClientTransport(url,{authProvider:provider})),UnauthorizedError)
    const back=await consent(provider.authUrl.href,options)
    assert.equal(back.searchParams.get('state'),'check*state')
    assert.equal(back.searchParams.get('iss'),origin+'/api/auth')
    const transport=new StreamableHTTPClientTransport(url,{authProvider:provider})
    await transport.finishAuth(back.searchParams.get('code'))
    const client=new Client({name:'c',version:'1'})
    await client.connect(new StreamableHTTPClientTransport(url,{authProvider:provider}))
    sessions.push(client)
    return client
  }
  const bearer=token=>fetch(url,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json',Accept:'application/json, text/event-stream'},
    body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/list',params:{}})})

  // Pick the second workspace in the dialog, not the active one.
  const provider=new Provider('Check assistant')
  const assistant=await connect(provider,{grant:['edit'],workspace:second})
  const names=(await assistant.listTools()).tools.map(t=>t.name)
  assert.ok(names.includes('create_scenario')&&!names.includes('request_recording')&&!names.includes('get_recording'))
  assert.equal((await assistant.callTool({name:'list_scenarios',arguments:{}})).structuredContent.workspace,'Second workspace')
  assert.ok(provider.saved.access_token.startsWith('iad_at_')&&provider.saved.refresh_token.startsWith('iad_rt_'))
  assert.ok(provider.saved.expires_in<=3600)
  const stored=(await db.query('SELECT * FROM mcp_connections')).rows
  assert.deepEqual(stored.map(c=>[c.workspace,c.name,c.fingerprint]),[[second,'Check assistant',null]])
  for(const table of ['oauthAccessToken','oauthRefreshToken','oauthClient']){
    const text=JSON.stringify((await db.query(`SELECT * FROM "${table}"`)).rows)
    assert.ok(!text.includes(provider.saved.access_token)&&!text.includes(provider.saved.refresh_token),table)
  }
  console.log('Signed-out sign-in, consent, workspace choice, permissions, PKCE exchange and SDK tool access passed.')

  const client_id=provider.info.client_id
  const refresh=()=>form('/api/auth/oauth2/token',{grant_type:'refresh_token',refresh_token:provider.saved.refresh_token,client_id})
  const renewed=(await refresh()).body
  assert.ok(renewed.access_token&&renewed.access_token!==provider.saved.access_token,JSON.stringify(renewed))
  // The answer got lost and the assistant asks again: same answer, still connected.
  assert.equal((await refresh()).body.refresh_token,renewed.refresh_token)
  assert.equal((await bearer(renewed.access_token)).status,200)
  assert.equal((await form('/api/auth/oauth2/revoke',{token:renewed.access_token,token_type_hint:'access_token',client_id})).status,200)
  assert.equal((await bearer(renewed.access_token)).status,401)
  // Revoking in Settings ends every token, and the assistant must ask again.
  scope['X-Workspace']=second
  scope['X-Project']=(await db.query('SELECT id FROM projects WHERE workspace=$1 LIMIT 1',[second])).rows[0].id
  const [connection]=await api('mcp/list')
  assert.equal(connection.oauth,true)
  assert.equal(connection.keepConnected,false)
  assert.equal(connection.expires,Number(stored[0].created)+30*86400000)
  await api('mcp/revoke',{id:connection.id})
  assert.equal((await bearer(provider.saved.access_token)).status,401)
  assert.ok((await form('/api/auth/oauth2/token',{grant_type:'refresh_token',refresh_token:renewed.refresh_token,client_id})).status>=400)
  assert.equal((await db.query('SELECT count(*)::int AS n FROM "oauthConsent"')).rows[0].n,0)
  console.log('Refresh, token revocation and revocation in Settings passed.')

  // Simulate a nearly idle connection with a trusted tab and a separate
  // one-time approval. Only an authenticated call can renew repeat access.
  const persistent=new Provider('Keep connected test')
  const active=await connect(persistent,{workspace:second,grant:['edit','record','videos'],before:async()=>{
    assert.equal(await page.inputValue('#prompt [name=days]'),'30')
    await page.selectOption('#prompt [name=days]','active')
  }})
  const [saved]=await api('mcp/list')
  assert.ok(saved.keepConnected)
  const draft={name:'Renewal test',url:'https://example.org/',scenes:[{name:'Home',steps:[{action:'pause',duration:1000}]}]}
  const created=await api('projects/create',{draft})
  const original=scope['X-Project']
  scope['X-Project']=created.project
  const until=Date.now()+60000
  await db.query('UPDATE mcp_connections SET expires=$2,last_used=NULL WHERE id=$1',[saved.id,until])
  for(const name of ['Repeat','Once']){
    const key=randomBytes(32).toString('hex')
    const {id}=await api('browsers/pair',{name,hash:createHash('sha256').update(key).digest('hex')})
    await api('browsers/arm',{id,key,nonce:randomUUID(),version:1,connection:saved.id,
      ...(name==='Repeat'?{remember:'device',origin:'https://example.org'}:{})})
  }
  assert.equal((await api('mcp/list'))[0].expires,until)
  const renewedAt=Date.now()
  await active.listTools()
  const [updated]=await api('mcp/list')
  assert.ok(updated.expires>=renewedAt+90*86400000)
  const devices=await api('browsers/list')
  assert.equal(devices.find(d=>d.name==='Repeat').approval.expires,updated.expires)
  assert.equal(devices.find(d=>d.name==='Once').approval.expires,until)
  await db.query('UPDATE mcp_connections SET expires=1,last_used=NULL WHERE id=$1',[saved.id])
  assert.equal((await bearer(persistent.saved.access_token)).status,401)
  await cleanGrants(db)
  assert.ok((await api('browsers/list')).every(d=>!d.trust&&!d.approval))
  scope['X-Project']=original
  console.log('Rolling OAuth expiry, trusted browser renewal, single-use limits and idle expiry passed.')

  // A hand-built sign-in: denial, a tampered consent and PKCE rules.
  const {client_id:manualClient}=(await register({client_name:'Manual client',redirect_uris:['http://127.0.0.1:47999/cb'],token_endpoint_auth_method:'none'})).body
  const verifier=randomBytes(32).toString('base64url')
  const link=values=>origin+'/api/auth/oauth2/authorize?'+new URLSearchParams({response_type:'code',client_id:manualClient,
    redirect_uri:'http://127.0.0.1:47999/cb',code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256',
    state:'manual',resource:url.href,scope:'itsademo:workspace',...values})
  const denied=await consent(link(),{deny:true})
  assert.deepEqual([denied.searchParams.get('error'),denied.searchParams.get('state'),denied.searchParams.get('code')],['access_denied','manual',null])
  assert.equal((await db.query('SELECT count(*)::int AS n FROM mcp_connections')).rows[0].n,0)
  const forged=await page.request.post(origin+'/api/auth/itsademo/oauth-grant',{headers:{origin},
    data:{oauth_query:'client_id='+manualClient+'&sig=forged&exp=9999999999',workspace:home.active.id,permissions:['videos'],days:30}})
  assert.equal(forged.status(),400)
  assert.equal((await page.request.post(origin+'/api/auth/itsademo/oauth-grant',{headers:{origin:'https://evil.example'},data:{}})).status(),403)
  const exchange=(code,code_verifier)=>form('/api/auth/oauth2/token',{grant_type:'authorization_code',code,code_verifier,client_id:manualClient,
    redirect_uri:'http://127.0.0.1:47999/cb',resource:url.href})
  const wrong=(await consent(link(),{grant:['videos']})).searchParams.get('code')
  assert.ok((await exchange(wrong,randomBytes(32).toString('base64url'))).status>=400)
  // The page shows again right after an approval, and prompt=login does not loop.
  const silent=await page.request.get(link({prompt:'none'}),{maxRedirects:0,headers:{accept:'text/html'}})
  const answer=new URL(silent.headers().location)
  assert.deepEqual([answer.searchParams.get('error'),answer.searchParams.get('code')],['consent_required',null])
  const code=(await consent(link({prompt:'login'}),{grant:['videos'],workspace:second,login:true})).searchParams.get('code')
  const granted=await exchange(code,verifier)
  assert.equal(granted.status,200,JSON.stringify(granted.body))
  assert.equal((await bearer(granted.body.access_token)).status,200)
  assert.ok((await exchange(code,verifier)).status>=400)
  // A replayed code may be stolen, so its tokens end too.
  assert.equal((await bearer(granted.body.access_token)).status,401)
  const grants=async client=>(await db.query('SELECT workspace FROM mcp_connections WHERE client=$1 ORDER BY created',[client])).rows.map(r=>r.workspace)
  // Another workspace keeps its connection.
  assert.deepEqual(await grants(manualClient),[home.active.id,second])
  console.log('Denial, forged consent, wrong verifier and single-use codes passed.')

  // A refused link says so. It is not a failed Google sign-in.
  await page.goto(link({client_id:'gone'}))
  await page.waitForSelector('text=Remove the connector in your assistant')
  // A client that registers and asks for too few scopes still gets a working
  // token, also with a body of unknown length and a prompt we have no page for.
  const {client_id:narrow}=(await register({client_name:'Narrow',redirect_uris:['http://127.0.0.1:47999/cb'],
    token_endpoint_auth_method:'none',scope:'offline_access'})).body
  const narrowLink=link({client_id:narrow,scope:'offline_access',prompt:'select_account'})
  const chunked=async code=>{
    const text=new URLSearchParams({grant_type:'authorization_code',code,code_verifier:verifier,client_id:narrow,
      redirect_uri:'http://127.0.0.1:47999/cb',resource:url.href}).toString()
    const r=await fetch(origin+'/api/auth/oauth2/token',{method:'POST',duplex:'half',headers:{'Content-Type':'application/x-www-form-urlencoded'},
      body:new ReadableStream({start(c){c.enqueue(new TextEncoder().encode(text));c.close()}})})
    return {status:r.status,body:await r.json().catch(()=>null)}
  }
  // The dialog survives a reload.
  const first=await chunked((await consent(narrowLink,{login:false,before:async()=>{
    await page.reload()
    await page.waitForSelector('#question:has-text("Connect ")')
  }})).searchParams.get('code'))
  assert.equal(first.status,200,JSON.stringify(first.body))
  assert.equal((await bearer(first.body.access_token)).status,200)
  assert.equal((await fetch(origin+'/api/auth/oauth2/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:'x='+'y'.repeat(70000)})).status,413)
  // Reconnecting keeps the old connection until the new one is approved.
  let failed=0
  await page.route('**/api/auth/oauth2/consent',route=>failed++?route.continue():route.fulfill({status:500,body:'{}'}))
  const next=await consent(narrowLink,{grant:['edit'],before:async()=>{
    await page.waitForSelector('#prompt >> text=already connected')
    await page.check('#prompt [name=edit]')
    await page.click('#prompt button.primary')
    await page.waitForSelector('#prompt .error:has-text("Unable to connect")')
    assert.ok(await page.isChecked('#prompt [name=edit]'))
    assert.equal((await bearer(first.body.access_token)).status,200)
  }})
  await page.unroute('**/api/auth/oauth2/consent')
  const newer=await chunked(next.searchParams.get('code'))
  assert.equal((await bearer(newer.body.access_token)).status,200)
  assert.equal((await bearer(first.body.access_token)).status,401)
  assert.equal((await grants(narrow)).length,1)
  // Failed attempts do not pile up, and Cancel closes even when the server refuses.
  await page.route('**/api/auth/oauth2/consent',route=>route.fulfill({status:500,body:'{}'}))
  await page.goto(narrowLink)
  await page.waitForSelector('#question:has-text("Connect ")')
  for(let i=0;i<3;i++){
    await Promise.all([page.waitForResponse('**/api/auth/oauth2/consent'),page.click('#prompt button.primary')])
    await page.waitForSelector('#prompt .error:has-text("Unable to connect")')
  }
  assert.equal((await grants(narrow)).length,2)
  await Promise.all([page.waitForResponse('**/api/auth/oauth2/consent'),page.click('#prompt [data-act=dismiss]')])
  await page.waitForSelector('#notice:has-text("Not connected")')
  assert.equal(await page.isVisible('#question'),false)
  await page.unroute('**/api/auth/oauth2/consent')
  // The tab keeps only an encrypted request. A changed one does not open.
  await page.goto(narrowLink)
  await page.waitForSelector('#question:has-text("Connect ")')
  const inTab=await page.evaluate(()=>sessionStorage.getItem('assistantRequest'))
  assert.match(inTab,/^[\w-]{100,}$/)
  for(const text of [narrow,'client_id','sig='])assert.ok(!Buffer.from(inTab,'base64url').toString('latin1').includes(text))
  await page.evaluate(()=>{
    const text=sessionStorage.getItem('assistantRequest')
    sessionStorage.setItem('assistantRequest',text.slice(0,60)+(text[60]==='A'?'B':'A')+text.slice(61))
  })
  await page.reload()
  await page.waitForFunction(()=>!sessionStorage.getItem('assistantRequest'))
  assert.equal(await page.isVisible('#question'),false)
  // A wrong computer clock does not matter. The server decides.
  await page.addInitScript(()=>{const now=Date.now;Date.now=()=>now()+(sessionStorage.getItem('fast')?3600000:0)})
  await page.evaluate(()=>sessionStorage.setItem('fast','1'))
  await page.goto(narrowLink)
  await page.waitForSelector('#question:has-text("Connect ")')
  await page.evaluate(()=>sessionStorage.removeItem('fast'))
  // A sign-in in another tab reloads this one. The question comes back.
  await page.goto(narrowLink)
  await page.waitForSelector('#question:has-text("Connect ")')
  const other=await context.newPage()
  await other.goto(origin+'/auth-settings')
  await Promise.all([page.waitForEvent('load'),other.evaluate(()=>new BroadcastChannel('itsademo-platform').postMessage('session'))])
  await page.waitForSelector('#question:has-text("Connect ")')
  await other.close()
  // Another open dialog delays the question. It does not refuse the assistant.
  await page.route('**/api/auth/itsademo/oauth-review',async route=>{
    await page.evaluate(()=>document.querySelector('#prompt').showModal())
    await route.continue()
  })
  await page.goto(narrowLink)
  await page.waitForResponse('**/api/auth/itsademo/oauth-review').catch(()=>{})
  await page.waitForTimeout(500)
  assert.ok(page.url().startsWith(origin))
  await page.evaluate(()=>document.querySelector('#prompt').close())
  await page.waitForSelector('#question:has-text("Connect ")')
  await page.unroute('**/api/auth/itsademo/oauth-review')
  // Two assistants at once: each consent gets its own choice.
  const signed=async address=>{
    const r=await page.request.get(address,{maxRedirects:0,headers:{accept:'text/html'}})
    return r.headers().location.split('?').slice(1).join('?')
  }
  const [a,b]=[await signed(narrowLink),await signed(link())]
  const choose=oauth_query=>auth('itsademo/oauth-grant',{oauth_query,workspace:home.active.id,permissions:[],days:90})
  assert.ok((await choose(a)).ok()&&(await choose(b)).ok())
  const done=await (await auth('oauth2/consent',{accept:true,oauth_query:a})).json()
  // The same client on another computer does not remove a choice that waits here.
  assert.ok((await choose(a)).ok())
  const waiting=async()=>(await db.query(`SELECT count(*)::int AS n FROM mcp_connections c WHERE client=$1
    AND NOT EXISTS(SELECT 1 FROM "oauthConsent" k WHERE k."referenceId"=c.id)`,[narrow])).rows[0].n
  assert.equal(await waiting(),1)
  await db.query(`UPDATE mcp_connections c SET session_id='other-computer' WHERE client=$1
    AND NOT EXISTS(SELECT 1 FROM "oauthConsent" k WHERE k."referenceId"=c.id)`,[narrow])
  assert.ok((await choose(a)).ok())
  assert.equal(await waiting(),2)
  const both=await chunked(new URL(done.url??done.redirect_uri).searchParams.get('code'))
  assert.equal((await bearer(both.body.access_token)).status,200)
  console.log('Refused links, narrow clients, reload, retry, busy dialogs and parallel sign-ins passed.')

  const named=new Provider('Metadata assistant')
  named.clientMetadataUrl=document.client_id
  await connect(named,{workspace:home.active.id})
  assert.equal(named.info.client_id,document.client_id)
  assert.equal((await db.query('SELECT name FROM mcp_connections WHERE client=$1',[document.client_id])).rows[0].name,'Metadata assistant')
  // Its document says no-store, but each call does not ask for it again.
  const asked=site.asked
  for(let i=0;i<3;i++)assert.equal((await bearer(named.saved.access_token)).status,200)
  assert.equal(site.asked,asked)
  // Its site goes down. The last good document counts for a day. After that
  // the answer is "try again", never "bad token", which drops the connection.
  // The server's clock moves, because its cache is in memory. The token's end moves too.
  const realNow=Date.now
  const later=async hours=>{
    Date.now=()=>realNow()+hours*3600000
    try{return (await bearer(named.saved.access_token)).status}
    finally{Date.now=realNow}
  }
  await db.query(`UPDATE "oauthAccessToken" SET "expiresAt"=now()+interval '3 days' WHERE "clientId"=$1`,[document.client_id])
  site.status=503
  assert.equal(await later(2),200)
  assert.ok(site.asked>asked)
  assert.equal(await later(30),503)
  site.status=200
  assert.equal(await later(31),200)
  assert.equal((await bearer('iad_at_'+'x'.repeat(40))).status,401)
  await db.query(`UPDATE "oauthAccessToken" SET "expiresAt"=now()+interval '1 hour' WHERE "clientId"=$1`,[document.client_id])
  console.log('Sign-in of a client named by its metadata address, also while its site is down, passed.')

  // Cleanup removes a stranger's old client, not one a person connected.
  const {client_id:unused}=(await register({client_name:'Unused',redirect_uris:['http://127.0.0.1:47999/cb'],token_endpoint_auth_method:'none'})).body
  await db.query(`UPDATE "oauthClient" SET "createdAt"=now()-interval '2 days'`)
  // The end of a 90-day connection leaves the client time to ask again.
  await db.query('UPDATE "oauthClient" SET last_grant=$2 WHERE "clientId"=$1',[narrow,Date.now()-91*86400000])
  await db.query('UPDATE mcp_connections SET expires=1 WHERE client=$1',[narrow])
  await cleanGrants(db)
  const kept=(await db.query('SELECT "clientId" AS id FROM "oauthClient"')).rows.map(r=>r.id)
  assert.ok(!kept.includes(unused)&&kept.includes(manualClient)&&kept.includes(client_id)&&kept.includes(narrow))
  assert.deepEqual(await grants(narrow),[])
  // A connection without any live token leaves Settings. No refresh answer stays behind.
  assert.ok((await grants(manualClient)).includes(second))
  await db.query('UPDATE mcp_connections SET created=created-3600000 WHERE client=ANY($1)',[[manualClient,document.client_id]])
  // Halfway through a refresh, the old token is revoked and the new one is not saved yet.
  await db.query('UPDATE "oauthAccessToken" SET "expiresAt"=now() WHERE "clientId"=$1',[document.client_id])
  await db.query('UPDATE "oauthRefreshToken" SET revoked=now() WHERE "clientId"=$1',[document.client_id])
  await db.query(`UPDATE "oauthRefreshToken" SET "rotationReplayExpiresAt"=now()-interval '1 second' WHERE "rotationReplayExpiresAt" IS NOT NULL`)
  await cleanGrants(db)
  assert.deepEqual(await grants(manualClient),[])
  assert.equal((await grants(document.client_id)).length,1)
  await db.query('UPDATE "oauthRefreshToken" SET revoked=NULL WHERE "clientId"=$1',[document.client_id])
  assert.equal((await db.query('SELECT count(*)::int AS n FROM "oauthRefreshToken" WHERE "rotationReplayResponse" IS NOT NULL')).rows[0].n,0)
  console.log('Cleanup of unused clients passed.')

  // A password reset ends keys and OAuth grants alike.
  scope['X-Workspace']=home.active.id
  scope['X-Project']=home.selected.id
  const again=new Provider('Reset assistant')
  await connect(again,{workspace:home.active.id})
  // Clients from before the endpoint moved have no link to its new address.
  // They can still sign in, and refresh below.
  await db.query('DELETE FROM "oauthClientResource"')
  const {sealed,query}=await (await auth('itsademo/oauth-review',{oauth_query:await signed(link())})).json()
  assert.equal((await (await auth('itsademo/oauth-review',{sealed})).json()).query,query)
  // Signing out of the browser does not disconnect an assistant.
  assert.ok((await auth('sign-out',{})).ok())
  for(const p of [named,again]){
    p.saved=(await form('/api/auth/oauth2/token',{grant_type:'refresh_token',refresh_token:p.saved.refresh_token,client_id:p.info.client_id})).body
    assert.equal((await bearer(p.saved.access_token)).status,200)
  }
  const signIn=async who=>{
    let r=await auth('sign-in/email',{email:who,password})
    if(r.status()===429){
      // Three sign-ins per ten seconds is the ordinary limit.
      await page.waitForTimeout(11000)
      r=await auth('sign-in/email',{email:who,password})
    }
    assert.equal(r.status(),200)
  }
  // The next person in this browser cannot open this person's request.
  const nextPerson='oauth-next@example.com'
  assert.ok((await auth('sign-up/email',{email:nextPerson,password,name:'Next person'})).ok())
  await db.query('UPDATE "user" SET "emailVerified"=true WHERE email=$1',[nextPerson])
  await signIn(nextPerson)
  assert.equal((await auth('itsademo/oauth-review',{sealed})).status(),400)
  assert.ok((await auth('sign-out',{})).ok())
  await signIn(email)
  const key=(await api('mcp/create',{name:'Key',permissions:[],days:7})).key
  assert.deepEqual((await api('mcp/list')).map(c=>c.oauth).sort(),[false,true,true])
  assert.equal((await bearer(key)).status,200)
  await cleanGrants(db)
  assert.equal((await bearer(again.saved.access_token)).status,200)
  // The reset time alone cuts off older connections, if the cleanup fails.
  const changed=async()=>(await db.query(`SELECT a."updatedAt" AS at FROM account a JOIN "user" u ON u.id=a."userId" WHERE u.email=$1`,[email])).rows[0].at
  const old=await changed()
  await db.query('UPDATE account SET "updatedAt"=now()')
  assert.equal((await bearer(key)).status,401)
  assert.equal((await bearer(again.saved.access_token)).status,401)
  assert.deepEqual(await api('mcp/list'),[])
  await db.query('UPDATE account SET "updatedAt"=$1',[old])
  assert.equal((await bearer(key)).status,200)
  assert.ok((await auth('request-password-reset',{email})).ok())
  const reset=decodeURIComponent(messages.at(-1).text.match(/#reset=(\S+)/)[1])
  assert.ok((await auth('reset-password',{token:reset,newPassword:randomUUID()})).ok())
  assert.ok(await changed()>old)
  assert.equal((await bearer(key)).status,401)
  for(const p of [again,named])assert.equal((await bearer(p.saved.access_token)).status,401)
  assert.ok((await form('/api/auth/oauth2/token',{grant_type:'refresh_token',refresh_token:again.saved.refresh_token,client_id:again.info.client_id})).status>=400)
  for(const table of ['mcp_connections','"oauthAccessToken"','"oauthRefreshToken"','"oauthConsent"'])
    assert.equal((await db.query('SELECT count(*)::int AS n FROM '+table)).rows[0].n,0,table)
  console.log('Password reset ends access keys, OAuth tokens and consents passed.')
} finally {
  for(const session of sessions)await session.close().catch(()=>{})
  await browser?.close()
  await server?.close()
  await close()
  await rm(folder,{recursive:true,force:true})
}
