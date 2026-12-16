// Opt-in connectivity check against public discovery metadata only.
import assert from 'node:assert/strict'
import { PassThrough } from 'node:stream'
import { chromium } from 'playwright'
import { liveNetwork } from './live-network.mjs'
import { liveProxy } from './live-proxy.mjs'
import { microsoftPolicy,sitePolicies } from './live-sites.mjs'

const policy=microsoftPolicy(sitePolicies({'https://app.example':[]})[0])
const input=new PassThrough(),output=new PassThrough()
const proxy=await liveProxy([...policy.origins,...policy.signin],output,input)
const wire=Array.fromAsync(liveNetwork(input,output,policy,AbortSignal.timeout(40000),undefined,undefined,async()=>({})))
let browser
try {
  browser=await chromium.launch({channel:'chrome',headless:true,chromiumSandbox:true,
    proxy:{server:proxy.server},args:['--disable-quic']})
  const page=await browser.newPage()
  const url=policy.signin[0]+'/common/v2.0/.well-known/openid-configuration'
  const response=await page.goto(url,{timeout:12000})
  assert.equal(response.status(),200)
  assert.equal(new URL((await response.json()).authorization_endpoint).origin,policy.signin[0])
  await proxy.exchange({done:true})
  const second=await browser.newPage()
  await assert.rejects(second.goto(url,{timeout:7000}),/net::ERR_/)
  console.log('Microsoft discovery verified through the relay. Provider access stopped before recording.')
} finally {
  await browser?.close()
  await proxy.close()
  input.end()
  await wire
}
