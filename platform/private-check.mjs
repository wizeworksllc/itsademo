// No public service or identity provider. Only this test can serve app.example.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdir,mkdtemp,readFile,readdir,writeFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import { blank,step } from '../web/public/model.mjs'
import { recordScript } from '../web/record-script.mjs'
import { customRevision } from './custom.mjs'
import { controlRelay } from './control-relay.mjs'
import { privateStart } from './private-start.mjs'
import { livePage } from './live-sites.mjs'

const site='https://app.example',url=site+'/dashboard'
const popup=process.argv.includes('--popup')
const clientRoute=process.argv.includes('--client-route')
const provider=popup || process.argv.includes('--redirect')?'https://identity.example':undefined
const live={origins:[site],signin:provider?[provider]:undefined}
const password=randomUUID(),cookie=randomUUID(),id=randomUUID()
const draft={...blank(),url,zoom:false}
draft.scenes[0].steps=[step('assert','Signed in','heading'),{action:'pause',duration:900}]
const {id:revision,script}=customRevision(draft)
await mkdir('./platform/.local',{recursive:true})
const folder=await mkdtemp('./platform/.local/private-check-')
console.log(folder)
process.chdir(folder)
await writeFile('demo.json',script)

let verify,approved=false,loads=0,report
const relay=controlRelay({controlRunner:()=>{},controlAuthor:()=>approved?'recording':'preparing'})
const logs=[],log=console.log
console.log=(...args)=>logs.push(args.join(' '))
const clean=data=>{
  for (const value of [password,cookie]) assert.ok(!data.includes(value),'Private data escaped the browser.')
}
async function exchange(packet) {
  clean(JSON.stringify(packet))
  if (packet.done) approved=true
  return relay.publish(null,id,null,packet)
}
const browser=await chromium.launch({channel:'chrome',headless:true,chromiumSandbox:true})
try {
  const phone=await browser.newPage({viewport:{width:390,height:844},hasTouch:true})
  phone.setDefaultTimeout(15000)
  const html=await readFile(new URL('./index.html',import.meta.url),'utf8')
  const css=(await Promise.all(['../web/public/base.css','./style.css'].map(path=>readFile(new URL(path,import.meta.url),'utf8')))).join('\n')
  await phone.route('**/*',async route=>{
    const path=new URL(route.request().url()).pathname
    if (path==='/') return route.fulfill({contentType:'text/html',body:
      '<style>'+css+'</style>'+html.match(/<dialog id="private-panel"[\s\S]*?<\/dialog>/)[0]})
    if (['/private-panel.mjs','/private-channel.mjs'].includes(path))
      return route.fulfill({contentType:'text/javascript',body:await readFile(new URL('.'+path,import.meta.url))})
    return route.abort()
  })
  await phone.exposeFunction('post',async(path,data)=>{
    assert.equal(path,'jobs/'+id+'/control')
    clean(JSON.stringify(data))
    return relay.poll(null,id,data)
  })
  await phone.goto('https://workspace.example/')
  const controller=await phone.evaluate(async({id,revision,site,provider})=>{
    const {endpoint}=await import('/private-channel.mjs')
    const {privatePanel}=await import('/private-panel.mjs')
    const tab=await endpoint()
    window.finished=privatePanel(window.post,{id,revision},tab,site,provider)
    return tab.publicKey
  },{id,revision,site,provider})
  async function signIn(tab) {
    async function select(method='tap') {
      const screen=phone.locator('#private-screen')
      const position=await screen.evaluate(c=>({x:40*c.clientWidth/c.width,y:25*c.clientHeight/c.height}))
      await screen[method]({position})
    }
    await phone.tap('#private-check')
    await phone.getByText(clientRoute?/site returned an error/:provider?/before checking the start page/:/still shows a sign-in field/).waitFor()
    assert.equal(await phone.isVisible('#private-resume'),false)
    if (clientRoute) {
      await phone.tap('#private-home')
      await phone.waitForSelector('#private-home',{state:'hidden'})
    }
    if (provider) {
      assert.equal(await phone.isVisible('#private-text'),false)
      await select()
      await phone.waitForSelector('#private-text:visible')
      assert.equal(await phone.textContent('#private-location'),(popup?'Sign-in window · ':'Current site · ')+provider)
      assert.equal(await phone.isVisible('#private-check'),false)
      assert.equal(await phone.isVisible('#private-popup'),popup)
    }
    if (!provider && !clientRoute) {
      await select('click')
      await phone.waitForSelector('#private-text:focus')
      await phone.waitForSelector('#private-ring:visible')
      await phone.fill('#private-text',password)
      await phone.tap('[data-key=Tab]')
      await phone.getByText(/Send or clear/).waitFor()
      assert.ok(await phone.inputValue('#private-text')===password)
      // A site can replace a focused element without a navigation. The old
      // selection must not authorize a fill on its replacement.
      await tab.locator('input').evaluate(el=>{
        const replacement=el.cloneNode()
        el.replaceWith(replacement)
        replacement.focus()
      })
      await phone.tap('#private-send')
      await phone.waitForFunction(()=>document.querySelector('#private-text').value==='')
      await phone.waitForSelector('#private-send:enabled')
      assert.equal(await tab.locator('input').inputValue(),'')
    }
    await select()
    await phone.waitForSelector('#private-text:focus')
    await phone.getByText('Password field selected',{exact:true}).waitFor()
    await phone.fill('#private-text',password)
    await phone.tap('#private-send')
    await phone.waitForSelector('#private-send:enabled')
    assert.equal(await phone.inputValue('#private-text'),'')
    await phone.tap('[data-key=Enter]')
    await phone.waitForFunction(()=>document.querySelector('canvas').getContext('2d').getImageData(250,100,1,1).data[1]>220)
    if (provider) {
      assert.equal(await phone.isVisible('#private-text'),false)
      assert.equal(await phone.textContent('#private-location'),'Current site · '+site)
    }
    await phone.tap('#private-check')
    if (clientRoute) {
      // An app at the correct URL still needs the expected content. Changing
      // the DOM after approval must also invalidate the preview.
      await phone.getByText(/missing the expected content/).waitFor()
      assert.equal(await phone.isVisible('#private-resume'),false)
      await tab.locator('h1').evaluate(el=>el.textContent='Signed in')
      await phone.tap('#private-check')
      await phone.waitForSelector('#private-resume:visible')
      await tab.locator('h1').evaluate(el=>el.textContent='Session ended')
      await phone.getByText(/first screen changed/).waitFor()
      assert.equal(await phone.isVisible('#private-resume'),false)
      await tab.locator('h1').evaluate(el=>el.textContent='Signed in')
      await phone.tap('#private-check')
    }
    await phone.tap('#private-resume')
    await phone.evaluate(()=>window.finished)
    assert.equal(await phone.evaluate(()=>document.querySelector('canvas').width),0)
  }
  await recordScript('start',(_,data)=>{report=data},()=>assert.ok(approved),{
    launchBrowser:()=>chromium.launch({channel:'chrome',headless:true,chromiumSandbox:true}),
    async restrictPage(context,page) {
      const stats={documents:0,apiResponses:0,blockedResources:0}
      const check=await livePage(context,page,live,()=>assert.fail('Unexpected navigation'),stats)
      const form='<body style="background:red"><form method="post" action="/login"><input style="height:40px" type="password" name="password"></form>'
      const success={contentType:'text/html',headers:{'set-cookie':'sid='+cookie+'; Secure; HttpOnly; Path=/'},
        body:popup?'<script>opener.location.reload(); window.close()</script>':'<script>location.replace("/dashboard")</script>'}
      await context.route('**/*',async route=>{
        const req=route.request()
        const origin=new URL(req.url()).origin
        assert.ok(origin===site || origin===provider)
        if (provider && req.url()===provider+'/authorize') return route.fulfill({contentType:'text/html',body:form})
        if (provider && req.url()===site+'/callback') return route.fulfill(success)
        if (req.url()===(provider??site)+'/login' && req.method()==='POST') {
          assert.ok(new URLSearchParams(req.postData()).get('password')===password)
          if (clientRoute) return route.fulfill({...success,
            body:'<body style="background:lime"><h1>Loading</h1><script>history.replaceState(null,"","/dashboard")</script>'})
          return route.fulfill(provider?{contentType:'text/html',body:'<script>location.replace("'+site+'/callback")</script>'}:success)
        }
        if (clientRoute && req.url()===site+'/') return route.fulfill({contentType:'text/html',body:form})
        if (clientRoute && req.url()===url) return route.fulfill({status:404,contentType:'text/html',
          body:'<body style="background:red"><h1>Signed in</h1>'})
        if (req.url()!==url) return route.fulfill({status:404})
        const signedIn=(await req.headerValue('cookie'))==='sid='+cookie
        if (signedIn) loads++
        if (!signedIn && provider) {
          const open=popup?'window.open':'location.assign'
          return route.fulfill({contentType:'text/html',
            body:`<body style="background:red"><button style="width:200px;height:60px" onclick="${open}('${provider}/authorize')">Continue</button>`})
        }
        return route.fulfill({contentType:'text/html',body:signedIn?
          '<body style="background:lime"><h1>Signed in</h1>':form})
      })
      const [confirmed]=await Promise.all([privateStart(page,{controller,draft,revision,live},exchange,check),signIn(page)])
      verify=confirmed
      return check
    },
    preparedStart:(page,start)=>verify(page,start)
  })
} finally {
  console.log=log
  relay.close()
  await browser.close()
}
assert.ok(approved && report.status==='complete')
assert.equal(loads,clientRoute?0:1,'Keep the signed-in document when the first assertion matches')
clean(JSON.stringify({logs,report}))
for (const file of await readdir('.')) clean(await readFile(file))
// Every decoded frame must be the protected green page, never the red form.
const rgb=execFileSync(process.env.ITSADEMO_FFMPEG || 'ffmpeg',
  ['-v','error','-i','movie.mp4','-vf','scale=1:1','-pix_fmt','rgb24','-f','rawvideo','pipe:1'],{windowsHide:true})
assert.ok(rgb.length>=30)
for (let i=0;i<rgb.length;i+=3) assert.ok(rgb[i]<45 && rgb[i+1]>200 && rgb[i+2]<45,'Unexpected frame '+i/3)
console.log('Verified '+(clientRoute?'client-side route':popup?'popup':provider?'redirect':'same-site')+' sign-in, protected start and '+rgb.length/3+' private-data-free frames.')
