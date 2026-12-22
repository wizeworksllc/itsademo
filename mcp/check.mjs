import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { once } from 'node:events'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { endpoint } from './server.mjs'
import { loadScenario } from '../src/scenario.js'
import { storeReady } from './store-check.mjs'

const server = endpoint('http://127.0.0.1:0')
server.listen(0,'127.0.0.1')
await once(server,'listening')
const client = new Client({name:'itsademo-check',version:'1.0'})
const url = new URL('http://127.0.0.1:' + server.address().port + '/mcp')
try {
  const response = await fetch(url,{ method:'POST', headers:{Origin:'https://foreign.example'} })
  assert.equal(response.status,403)
  assert.equal((await fetch(url)).status,405)
  assert.equal((await fetch(new URL('/',url))).status,405)
  assert.equal((await fetch(new URL('/other',url))).status,404)
  await client.connect(new StreamableHTTPClientTransport(url))
  const list = await client.listTools()
  assert.deepEqual(list.tools.map(t=>t.name),['demo_guide','compile_demo','prepare_browser_recording'])
  storeReady(list.tools)
  const about = client.getServerVersion()
  assert.equal(about.title,'ItsaDemo!')
  assert.ok(about.websiteUrl && about.icons.length)
  const guide = await client.callTool({name:'demo_guide',arguments:{}})
  const project = guide.structuredContent.example
  const compile = project => client.callTool({name:'compile_demo',arguments:{project}})
  const {script, review} = (await compile(project)).structuredContent
  assert.equal(review.steps,12)
  const file = join(await mkdtemp(join(tmpdir(),'itsademo-mcp-')),'demo.json')
  await writeFile(file,JSON.stringify(script))
  assert.equal((await loadScenario(file)).steps.length,12)
  assert.ok((await compile({...project,url:'file:///x'})).isError)
  assert.ok((await compile({...project,review:'bad'})).isError)
  assert.ok((await compile({...project,scenes:[]})).isError)
  assert.equal((await compile({...project,captions:true})).structuredContent.script.captions,'burn')
  const gated=structuredClone(project)
  gated.scenes[0].steps.unshift({action:'signIn'})
  const tab=(await compile(gated)).structuredContent
  assert.equal(tab.script,null)
  assert.equal(tab.project.scenes[0].steps[0].action,'signIn')
  assert.match(tab.review.status,/browser extension/)
  const prepare=project=>client.callTool({name:'prepare_browser_recording',arguments:{project}})
  const handed=await prepare({...gated,name:'Démo 日本語'})
  const link=new URL(handed.structuredContent.reviewUrl)
  assert.equal(link.origin+link.pathname,'https://studio.itsademo.app/workspace')
  assert.equal(link.search,'')
  assert.deepEqual(JSON.parse(Buffer.from(link.hash.split('/')[1],'base64url')),{...gated,name:'Démo 日本語'})
  for(const url of ['https://user:pass@example.org','https://example.org/?auth=secret','https://example.org/#token','file:///x']){
    assert.ok((await prepare({...project,url})).isError)
  }
  assert.ok((await prepare({...project,scenes:Array(30).fill(project.scenes[1])})).isError)
  gated.scenes[0].steps[0].input='unexpected'
  assert.ok((await compile(gated)).isError)
  console.log('HTTP MCP discovery, guide, compilation, CLI parsing, invalid input and origin checks passed')
} finally {
  await client.close()
  server.close()
}
