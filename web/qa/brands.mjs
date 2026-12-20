import { once } from 'node:events'
import { mkdir, mkdtemp, readFile } from 'node:fs/promises'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { start } from '../server.mjs'
import { loadScenario } from '../../src/scenario.js'
import { sample, toScenario } from '../public/model.mjs'

const local = fileURLToPath(new URL('../.local/',import.meta.url))
await mkdir(local,{recursive:true})
const dir = await mkdtemp(join(local,'brands-'))
const server = start(0)
await once(server,'listening')
const base = 'http://127.0.0.1:'+server.address().port
console.log('Brand test output',dir)
let browser
try {
  browser = await chromium.launch({channel:process.env.BROWSER || 'chrome',headless:true,chromiumSandbox:true})
  const page = await browser.newPage({viewport:{width:1440,height:950}})
  const errors = []
  page.on('pageerror',e=>{errors.push(e.message); console.error(e.message)})
  page.setDefaultTimeout(7000)
  const download = async selector => {
    const promise = page.waitForEvent('download')
    await page.click(selector)
    const file = await promise
    const path = join(dir,file.suggestedFilename())
    await file.saveAs(path)
    return path
  }
  const ready = () => page.waitForSelector('#brands[open] .brand-layout:not([inert]) #logo-art[src]')
  await page.goto(base+'/studio')
  await page.click('#brand-link')
  await ready()
  await page.fill('#kit-filter','no such fixture brand')
  assert.equal(await page.locator('#kits button:visible').count(),0)
  await page.press('#kit-filter','Escape')
  assert.ok(await page.isVisible('#brands[open]'))
  assert.ok(await page.locator('#kits button:visible').count())
  await page.fill('#hex-ink','#ffffff')
  assert.ok(await page.isVisible('#contrast-tip'))
  await page.fill('#hex-ink','#202124')
  assert.ok(await page.isHidden('#contrast-tip'))
  await page.click('#duplicate-brand')
  assert.equal(await page.inputValue('#kit-name'),'ItsaDemo! copy')
  page.once('dialog',dialog => dialog.accept())
  await page.click('#new-brand')
  await page.fill('#kit-name','ItsaDemo! Studio')
  await page.click('#save-brand')
  await page.waitForSelector('#brand-status:text("PNG logo")')
  await page.setInputFiles('#logo-file',{name:'invalid.png',mimeType:'image/png',buffer:Buffer.from('not a PNG')})
  await page.waitForSelector('#brand-status:text("valid PNG")')
  for (const [key,asset] of [['logo','logo-full'],['mark','logo-mark']]) {
    await page.setInputFiles('#'+key+'-file',fileURLToPath(new URL('../../images/'+asset+'.png',import.meta.url)))
    await ready()
  }
  await page.fill('#kit-title','Create a project')
  await page.fill('#kit-subtitle','Your app. On cue.')
  await page.check('#kit-ending')
  await page.fill('#kit-outro','itsademo.app')
  await page.selectOption('#kit-font','Inter')
  await page.selectOption('#kit-transition','wipe')
  await page.fill('#hex-background','#f4f7fb')
  await page.fill('#hex-highlight','#ab292a')
  await page.screenshot({path:join(dir,'frame.png')})
  await page.click('#save-brand')
  await page.waitForSelector('#brand-status:text("Saved to library")')
  const brandFile = await download('#export-brand')
  await page.click('#apply-brand')
  await page.waitForSelector('#brands',{state:'hidden'})
  assert.ok(await page.isChecked('#switch-embedded'))
  assert.ok(!await page.isChecked('#switch-voice'))
  assert.equal(await page.textContent('#attached-name'),'ItsaDemo! Studio')
  await page.reload()
  const draftFile = await download('#project-file')
  await page.click('#export')
  const zip = await download('#bundle')
  await page.click('#handoff .close')
  const unpack = process.platform === 'win32' ? ['tar',['-xf',zip,'-C',dir]] : ['unzip',[zip,'-d',dir]]
  await promisify(execFile)(...unpack)
  const script = join(dir,'demo.json')
  const scenario = JSON.parse(await readFile(script,'utf8'))
  const expected = sample(base)
  expected.embedded = true
  assert.match(scenario.brand,/^brand-[a-f0-9]{64}\/brand\.json$/)
  const {brand, ...plain} = scenario
  assert.deepEqual(plain,toScenario(expected))
  const loaded = await loadScenario(script)
  assert.equal(loaded.brand.highlight,'#ab292a')
  assert.equal(loaded.brand.font,'Inter')
  assert.equal(loaded.presentation.outro,'itsademo.app')
  assert.equal(loaded.presentation.transition,'wipe')
  assert.equal(loaded.presentation.title,'Create a project')
  assert.deepEqual(await readFile(loaded.brand.logo),await readFile(new URL('../../images/logo-full.png',import.meta.url)))
  assert.deepEqual(await readFile(loaded.brand.mark),await readFile(new URL('../../images/logo-mark.png',import.meta.url)))
  await page.click('#brand-link')
  await ready()
  await page.fill('#kit-name','Changed kit')
  await page.click('#save-brand')
  await page.waitForSelector('#brand-status:text("Saved to library")')
  await page.click('#brands .close')
  assert.equal(await page.textContent('#attached-name'),'ItsaDemo! Studio')
  assert.deepEqual(JSON.parse(await page.textContent('#json')),scenario)
  await page.click('#detach')
  assert.ok(!JSON.parse(await page.textContent('#json')).brand)
  await page.click('#library')
  await page.waitForSelector('#projects[open]')
  await page.setInputFiles('#import-file',draftFile)
  await page.waitForSelector('#attached-name:text("ItsaDemo! Studio"), #import-status:not([hidden])')
  assert.equal(await page.textContent('#import-status'),'')
  await page.waitForSelector('#projects',{state:'hidden'})
  assert.deepEqual(JSON.parse(await page.textContent('#json')),scenario)
  await page.setViewportSize({width:390,height:844})
  await page.click('#brand-link')
  await ready()
  await page.setInputFiles('#kit-file',brandFile)
  await page.waitForSelector('#brand-status:text("Unsaved changes")')
  await page.click('[data-view="outro"]')
  await page.screenshot({path:join(dir,'mobile.png')})
  assert.equal(await page.evaluate(()=>document.querySelector('#brands').scrollWidth <= innerWidth),true)
  await page.click('#apply-brand')
  await page.waitForSelector('#brands',{state:'hidden'})
  assert.deepEqual(JSON.parse(await page.textContent('#json')),scenario)
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth),true)
  assert.deepEqual(errors,[])
  console.log('Artwork, profile, defaults, ZIP, version isolation, imports and mobile layout passed')
  if (process.argv.includes('--record')) {
    const cli = fileURLToPath(new URL('../../bin/itsademo.js',import.meta.url))
    const movie = join(dir,'brand.mp4')
    console.log((await promisify(execFile)(process.execPath,[cli,'record',script,'--out',movie])).stdout)
    const run = JSON.parse(await readFile(join(dir,'brand.run.json'),'utf8'))
    assert.equal(run.settings.brand,'ItsaDemo! Studio')
    assert.equal(run.status,'complete')
    assert.equal(run.settings.voice,false)
    assert.ok(run.steps.every(s => s.status === 'done'))
    assert.ok(run.output.seconds > 14)
  }
} finally {
  await browser?.close()
  server.close()
}
