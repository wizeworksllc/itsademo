// Hosted entry point for the API and Studio. It runs behind the cluster
// ingress, which terminates HTTPS and sets X-Client-IP. Settings come from the
// environment, which the deploy fills from the product's Key Vault.
//
// It starts no recording runner and no Docker. Exports go to a separate
// render worker that authenticates with ITSADEMO_RENDER_TOKEN.
import { start } from './dev.mjs'
import { providers } from './mail.mjs'
import { databaseConfig } from './database.mjs'
import { cacheConfig } from './session-cache.mjs'

const env=process.env
function need(name) {
  if (!env[name]) throw Error('Set '+name+'.')
  return env[name]
}

function httpsOrigin(name) {
  const value=need(name),url=new URL(value)
  if (url.protocol!=='https:' || url.origin!==value) throw Error(name+' must be an HTTPS origin without a path.')
  return value
}

const publicOrigin=httpsOrigin('ITSADEMO_PUBLIC_ORIGIN')
// Where assistants connect. Unset, they use /mcp on the public origin.
const mcpOrigin=env.ITSADEMO_MCP_ORIGIN?httpsOrigin('ITSADEMO_MCP_ORIGIN'):undefined
if (mcpOrigin===publicOrigin) throw Error('ITSADEMO_MCP_ORIGIN must be a separate host.')
need('BETTER_AUTH_SECRET')
need('ITSADEMO_DATABASE_URL')
need('AZURE_STORAGE_ACCOUNT')
const authOptions=providers(env)
// Local mail writes links to disk, where nobody could read them in the cluster.
if (!authOptions.send) throw Error('Set RESEND_API_KEY and ITSADEMO_MAIL_FROM.')

const runnerToken=env.ITSADEMO_RUNNER_TOKEN
const runnerTrial=env.ITSADEMO_RECORD_TRIAL
const recording=!!(runnerToken || runnerTrial)
delete env.ITSADEMO_RUNNER_TOKEN
const app=await start({
  host:'0.0.0.0',port:Number(env.PORT || 4175),publicOrigin,mcpOrigin,storeProofs:env.ITSADEMO_STORE_PROOFS,
  internalHost:env.ITSADEMO_INTERNAL_HOST,clientIpHeader:'x-client-ip',
  folder:env.ITSADEMO_DATA_DIR || '/tmp/itsademo',workers:false,
  runnerToken,runnerTrial,publicSites:recording,projectResources:recording,sessionCache:await cacheConfig(env),
  cloudStarts:env.ITSADEMO_CLOUD_STARTS_24H,mediaBytes:env.ITSADEMO_WORKSPACE_MEDIA_BYTES,
  renderToken:need('ITSADEMO_RENDER_TOKEN'),authOptions,
  storage:{...env,ITSADEMO_MEDIA_BACKEND:'azure'},database:await databaseConfig(env)
})
for (const name of ['ITSADEMO_RENDER_TOKEN','ITSADEMO_CACHE_KEY','ITSADEMO_CACHE_URL','GOOGLE_CLIENT_SECRET','RESEND_API_KEY']) delete process.env[name]
console.log('ItsaDemo! API '+app.origin)
for (const signal of ['SIGINT','SIGTERM']) process.once(signal,()=>app.close().then(()=>process.exit(0),()=>process.exit(1)))
