// Prove that a browser edit survives export and produces a real local recording.
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, mkdtemp, readFile, readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { chromium } from 'playwright'
import { start } from '../server.mjs'
import { sample, toScenario } from '../public/model.mjs'

const scratch = fileURLToPath(new URL('../.local/', import.meta.url))
await mkdir(scratch, { recursive:true })
const dir = await mkdtemp(join(scratch, 'record-'))
const script = join(dir, 'demo.json')
const movie = join(dir, 'demo.mp4')
const server = start(0)
await once(server, 'listening')
const origin = 'http://127.0.0.1:' + server.address().port
let browser
try {
  browser = await chromium.launch({ channel:process.env.BROWSER || 'chrome', headless:true, chromiumSandbox:true })
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(origin + '/studio')
  const expected = sample(origin)
  if (!process.argv.includes('--original')) {
    const name = 'Spring launch'
    await page.click('#scenes button:nth-child(2)')
    await page.getByPlaceholder('Text to type').fill(name)
    expected.scenes[1].steps[2].input = name
    await page.click('#scenes button:nth-child(3)')
    for (const index of [2,3]) {
      await page.locator('.step').nth(index).getByPlaceholder('Target').fill(name)
      expected.scenes[2].steps[index].value = name
    }
  }
  await page.click('#export')
  const downloading = page.waitForEvent('download')
  await page.click('#save')
  await (await downloading).saveAs(script)
  await page.click('#handoff .close')

  const actual = JSON.parse(await readFile(script, 'utf8'))
  assert.deepEqual(actual, toScenario(expected))
  const steps = actual.scenes.flatMap(s => s.steps)
  assert.deepEqual(steps.filter(s => s.action === 'navigate'), [{ action:'navigate', url:origin + '/forma.html' }])
  const cli = fileURLToPath(new URL('../../bin/itsademo.js', import.meta.url))
  const { stdout } = await promisify(execFile)(process.execPath, [cli, 'record', script, '--out', movie])
  console.log(stdout)
  const evidence = JSON.parse(await readFile(join(dir, 'demo.run.json'), 'utf8'))
  assert.equal(evidence.status, 'complete')
  assert.equal(evidence.steps.length, steps.length)
  assert.ok(evidence.steps.every(step => step.status === 'done'))
  assert.ok((await stat(movie)).size > 0)
  await page.click('#versions')
  await page.setInputFiles('#run-file', join(dir, 'demo.run.json'))
  await page.waitForSelector('#records p')
  assert.match(await page.locator('#records p').textContent(), /complete/)
  await page.click('#history .close')
  await page.click('.review-link')
  const report = join(dir,'demo.run.json')
  const mismatch = await readFile(movie)
  mismatch[400] ^= 1
  await page.setInputFiles('#media',[{name:'other.mp4',mimeType:'video/mp4',buffer:mismatch},
    {name:'demo.run.json',mimeType:'application/json',buffer:await readFile(report)}])
  await page.waitForFunction(() => document.querySelector('#video-check').textContent === 'Hash mismatch')
  assert.ok(await page.isDisabled('#save-run'))
  assert.equal(await page.locator('#run-steps button:enabled').count(),0)
  await page.setInputFiles('#media',movie)
  await page.waitForSelector('#save-run:enabled')
  assert.equal(await page.textContent('#video-check'),'Hash matches')
  await page.click('#run-steps button:last-child')
  assert.ok(await page.locator('#movie').evaluate(video => video.currentTime > 8))
  await page.fill('#note','Verify the new project')
  await page.click('#note-form button')
  const notes = page.waitForEvent('download')
  await page.click('#download-notes')
  const feedback = JSON.parse(await readFile(await (await notes).path(),'utf8'))
  assert.equal(feedback.videoSha256,evidence.output.sha256)
  assert.equal(feedback.notes[0].text,'Verify the new project')
  await page.click('#save-run')
  await page.click('#review .close')
  await page.click('#versions')
  assert.match(await page.textContent('#records p'), /Video hash matched/)
  await page.click('#history .close')
  await page.click('#library')
  await page.waitForSelector('#list .state')
  assert.equal(await page.locator('#list .state').textContent(), 'complete')
  console.log('Verified Studio → JSON → CLI → MP4 and run evidence')
  if (process.argv.includes('--failure')) {
    await page.click('#projects .close')
    await page.click('#scenes button:first-child')
    await page.getByPlaceholder('Target').fill('Missing heading')
    await page.click('#export')
    const second = page.waitForEvent('download')
    await page.click('#save')
    const invalid = join(dir,'missing.json')
    await (await second).saveAs(invalid)
    await page.click('#handoff .close')
    const invalidScript = JSON.parse(await readFile(invalid,'utf8'))
    assert.equal(invalidScript.scenes[0].steps[0].url,origin + '/forma.html')
    await assert.rejects(promisify(execFile)(process.execPath,
      [cli, 'record', invalid, '--out', join(dir,'missing.mp4')]))
    const failedFile = (await readdir(dir)).find(name => name.startsWith('missing') && name.endsWith('.run.json'))
    assert.ok(failedFile)
    await page.getByPlaceholder('Target').fill('Updated later')
    await page.click('.review-link')
    await page.setInputFiles('#media',join(dir,failedFile))
    await page.waitForSelector('#fix')
    assert.match(await page.textContent('#fix'), /copy/)
    await page.click('#fix')
    assert.equal(await page.getByPlaceholder('Target').inputValue(),'Missing heading')
    assert.equal(await page.evaluate(() => document.activeElement.placeholder),'Target')
    await page.click('#library')
    await page.click('#list>div:first-child button:first-child')
    assert.equal(await page.getByPlaceholder('Target').inputValue(),'Updated later')
    console.log('Verified failed run → correct version copy → exact failed target, newer draft preserved')
  }
  assert.deepEqual(errors,[])
} finally {
  await browser?.close()
  server.close()
}
