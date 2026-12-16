// QA-only entry point. The production server always uses record-worker.mjs.
import assert from 'node:assert/strict'
import { homedir } from 'node:os'
import { copyFile,readFile,writeFile } from 'node:fs/promises'
import { setTimeout as wait } from 'node:timers/promises'
import { chromium } from 'playwright'
import { profilePath } from '../../src/profile.js'
import { describeOutput } from '../../src/evidence.js'
import { controllerEvent } from '../../src/supervise.js'

const site = 'https://gallery.invalid'
assert.equal(homedir(),process.env.ITSADEMO_QA_HOME)
if (process.argv[2] === 'mask') {
  await import('../record-worker.mjs')
} else if (process.argv[2] === 'start-profile') {
  // Serve a synthetic app only in the test page. Reopen real Chrome storage
  // from the separate sign-in fixture, and require the saved marker to pass.
  const launch = chromium.launchPersistentContext.bind(chromium)
  chromium.launchPersistentContext = async (dir,opts) => {
    assert.equal(dir,profilePath(site))
    const home = process.env.ITSADEMO_QA_PREV_HOME
    const context = await launch(dir,{...opts,env:{...process.env,USERPROFILE:home,HOME:home},timeout:9000})
    const page = context.pages()[0]
    await page.route('**/*', route => new URL(route.request().url()).origin !== site ?
      route.abort() : route.fulfill({contentType:'text/html',body:
        '<h1>Signed out</h1><script>if(localStorage.demo==="active")document.querySelector("h1").textContent="Projects"</script>'}))
    return context
  }
  await import('../record-worker.mjs')
} else {
  assert.equal(process.argv[2],'supervise')
  const {url} = JSON.parse(await readFile('site.json','utf8'))
  assert.equal(new URL(url).origin,site)
  const discard = url.endsWith('/discard')
  const events = []
  const cue = (line,at) => { console.error(line); events.push(controllerEvent(line,at)) }
  process.send({phase:'preparing'})
  await wait(100)
  console.log('Capture off. Click in dedicated Chrome, then Record on safe screens only.')
  await wait(1400)
  if (!discard) {
    cue('Recording started.',1.5)
    cue('Window changed: 640x720',1.6)
    await wait(1600)
    cue('Capture paused at 00:01. Refocus Chrome.',3.1)
    await wait(1500)
    await copyFile(new URL('../public/showcase.mp4',import.meta.url),'movie.mp4')
  }
  const report = {kind:'supervised',origin:site,status:discard?'discarded':'complete',
    finishedAt:new Date().toISOString(),events,output:discard?null:await describeOutput('movie.mp4',12)}
  await writeFile('report.json',JSON.stringify(report))
  process.disconnect()
}
