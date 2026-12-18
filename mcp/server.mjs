import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { z } from 'zod'
import { tabActions, locators, readTabDraft, toScenario } from '../web/public/model.mjs'
import { guide } from './guide.mjs'

const draft = z.strictObject({
  name:z.string().max(90), url:z.string().max(2048),
  embedded:z.boolean().optional(), zoom:z.boolean().optional(),
  captions:z.boolean().optional(), highlights:z.boolean().optional(),
  voice:z.boolean().optional().describe('Only set true if the author explicitly wants local CLI speech synthesis.'),
  scenes:z.array(z.strictObject({
    name:z.string().max(90), line:z.string().max(180).optional(),
    steps:z.array(z.strictObject({
      action:z.enum(tabActions), by:z.enum(locators).optional(),
      value:z.string().max(512).optional().describe('Accessible target name or selector'),
      input:z.string().max(2048).optional().describe('Demo text or option label. Never a secret.'),
      duration:z.number().int().optional().describe('Pause in milliseconds')
    })).min(1).max(100)
  })).min(1).max(60)
})
const annotations = {readOnlyHint:true, destructiveHint:false, idempotentHint:true, openWorldHint:false}
const result = data => ({ structuredContent:data, content:[{ type:'text', text:JSON.stringify(data) }] })

function tools() {
  const server = new McpServer({ name:'itsademo', version:'0.2.0' })
  server.registerTool('demo_guide', {
    title:'Get the ItsaDemo authoring guide',
    description:'Return supported Workspace actions, a working example and local CLI steps. No input or account required.',
    inputSchema:{}, annotations
  }, () => result(guide))
  server.registerTool('compile_demo', {
    title:'Check and compile an ItsaDemo project',
    description:'Check a Workspace project. Use signIn without input or target for private login in the browser extension. These projects return no CLI script. Use only public test data. Never executes actions or fetches the URL.',
    inputSchema:z.strictObject({project:draft}), annotations
  }, ({project}) => {
    try {
      const normalized = readTabDraft(project)
      const linked = normalized.scenes.some(scene=>scene.steps.some(s=>s.action==='signIn'))
      const script = linked ? null : toScenario(normalized)
      const scenes = (script??normalized).scenes
      const steps = scenes.flatMap(scene => scene.steps)
      return result({
        project:normalized, script,
        review:{
          destination:new URL(normalized.url).origin,
          scenes:scenes.length, steps:steps.length,
          checks:steps.filter(s => s.action === 'assert').length,
          interactions:steps.filter(s => ['click','type','select'].includes(s.action)).map(s => s.action),
          status:linked?'Open the project in Workspace and choose Use browser extension. The author signs in privately and resumes in that tab.':'Compiled only. Validate and review before running locally.'
        }
      })
    } catch (error) {
      return { isError:true, content:[{type:'text', text:error.message}] }
    }
  })
  server.registerTool('prepare_browser_recording', {
    title:'Prepare a scenario for review in Workspace',
    description:'Return a link containing a public test project for the author to review, save and send to a paired browser. Anyone with this link can read the project. Never include private URLs, tokens, passwords or customer data. Does not access an account, save a scenario or start recording.',
    inputSchema:z.strictObject({project:draft}), annotations
  }, ({project})=>{
    try {
      const checked=readTabDraft(project)
      const address=new URL(checked.url)
      if(address.search||address.hash)throw Error('Use a public starting URL without query parameters or a fragment. Edit the address privately in Workspace.')
      const payload=Buffer.from(JSON.stringify(project)).toString('base64url')
      if(payload.length>8000)throw Error('This scenario is too long for a link. Save the compile_demo project as a .itsademo.json file and use Scenarios → Import in Workspace.')
      return result({
        reviewUrl:'https://studio.itsademo.app/workspace#prepare/'+payload,
        destination:address.origin,steps:checked.scenes.flatMap(s=>s.steps).length,
        status:'Anyone with this link can read the draft. Open it to review the steps and choose a workspace. No request has been sent. Approve each take on the recording device.'
      })
    } catch(error) {
      return {isError:true,content:[{type:'text',text:error.message}]}
    }
  })
  return server
}

// One transport per POST. No sessions, cross-request draft store, URL fetching or file tools.
export function endpoint(publicURL) {
  const origin = new URL(publicURL)
  if (!['127.0.0.1','localhost'].includes(origin.hostname) && origin.protocol !== 'https:')
    throw Error('Set an HTTPS public origin behind a TLS proxy.')
  const http = createServer({ requestTimeout:15000, headersTimeout:10000 }, async (req,res) => {
    const end = status => res.writeHead(status).end()
    res.setHeader('Cache-Control','no-store')
    if (req.url === '/healthz' && req.method === 'GET') return end(204)
    if (req.url !== '/mcp') return end(404)
    if (req.headers.host !== origin.host ||
        (req.headers.origin && req.headers.origin !== origin.origin)) return end(403)
    if (req.method !== 'POST') {
      res.setHeader('Allow','POST')
      return end(405)
    }
    if (req.headers['content-type']?.split(';')[0].trim() !== 'application/json') return end(415)
    let size = 0, message
    try {
      const chunks = []
      for await (const chunk of req) {
        size += chunk.length
        if (size > 65536) return end(413)
        chunks.push(chunk)
      }
      message = JSON.parse(Buffer.concat(chunks).toString())
    } catch { return end(400) }
    if (!message || typeof message !== 'object' || Array.isArray(message)) return end(400)
    const server = tools()
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator:undefined, enableJsonResponse:true
    })
    res.once('close', () => { server.close().catch(() => {}) })
    try {
      await server.connect(transport)
      await transport.handleRequest(req,res,message)
    } catch {
      if (!res.headersSent) end(500)
      else res.end()
    }
  })
  if (origin.port === '0') http.once('listening', () => { origin.port = http.address().port })
  return http
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 4180)
  const publicURL = process.env.MCP_ORIGIN || 'http://127.0.0.1:' + port
  const bind = process.env.MCP_BIND || '127.0.0.1'
  if (bind !== '127.0.0.1' && new URL(publicURL).protocol !== 'https:')
    throw Error('External binding requires an HTTPS MCP_ORIGIN.')
  endpoint(publicURL).listen(port,bind, () => console.log(new URL('/mcp',publicURL).href))
}
