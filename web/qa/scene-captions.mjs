import { once } from 'node:events'
import { mkdir,mkdtemp,readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { start } from '../server.mjs'
import { sceneLines,projectLines,missingLines,readSubtitles } from '../public/caption-plan.mjs'
import { hashFile } from '../../src/evidence.js'

// Legacy takes can have duplicate names, disabled highlights and a long
// initial page load. Keep a blank middle scene as a genuine subtitle gap.
{
  const draft={scenes:[{line:'One'},{line:''},{line:'Three'}]}
  const report={kind:'run',status:'complete',output:{seconds:12},steps:[
    {scene:'Form',step:1,action:'navigate',ms:25000},
    {scene:'Form',step:2,action:'highlight',status:'skipped',ms:1000},
    {scene:'Form',step:1,action:'pause',ms:2000},
    {scene:'Form',step:1,action:'pause',ms:1000}
  ]}
  const kit={intro:true,ending:true,transition:'fade'}
  const lines=sceneLines(report,draft,kit)
  assert.deepEqual(lines,[{start:72,end:111,text:'One'},{start:189,end:300,text:'Three'}])
  assert.deepEqual(sceneLines({...report,settings:{captions:'burn'}},draft),[])
  assert.deepEqual(sceneLines({...report,kind:'masked'},draft),[])
  assert.throws(()=>sceneLines({...report,sceneTiming:{starts:[0,5,1],end:360}},draft))
  const projected=projectLines([{card:'opening',frames:72},
    {take:'a',first:90,last:99},{take:'a',first:100,last:199,speed:2,freezes:[{frame:105,frames:30}]},
    {take:'other',first:0,last:9},{take:'a',first:90,last:99,speed:.5}],new Map([['a',lines]]))
  assert.deepEqual(projected,[{start:72,end:118,text:'One'},{start:157,end:162,text:'Three'},
    {start:172,end:192,text:'One'}])
  assert.deepEqual(missingLines(projected,[{start:117,end:157}]),projected.slice(1))
  assert.deepEqual(missingLines(projected,Array(500).fill({start:0,end:1})),[])
}

const server=start(0)
await once(server,'listening')
const origin='http://127.0.0.1:'+server.address().port
let browser
try {
  await mkdir('web/.local',{recursive:true})
  const dir=await mkdtemp('web/.local/scene-captions-')
  browser=await chromium.launch({channel:'chrome',headless:true,chromiumSandbox:true})
  const page=await browser.newPage({viewport:{width:1360,height:960}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(12000)
  const click=s=>page.locator(s).click()
  const ready=()=>page.waitForSelector('#cut-render:enabled')
  async function result(label) {
    await page.waitForSelector('#inspect-run:visible,#capture-alert:visible',{timeout:120000})
    assert.equal(await page.textContent('#capture-label'),label,await page.innerText('#capture'))
  }
  async function save(id,name) {
    const pending=page.waitForEvent('download')
    await click(id)
    const file=join(dir,name)
    await (await pending).saveAs(file)
    return file
  }
  await page.goto(origin+'/studio')
  await page.waitForSelector('#timeline button')
  assert.equal(new URL(await page.inputValue('#url')).origin,origin)
  await click('#record')
  await click('#start-run')
  await result('Recording complete')
  const report=JSON.parse(await readFile(await save('#get-report','take.json'),'utf8'))
  await click('#capture .close')
  await page.fill('#line','New draft only. Never use this line.')
  await click('#assemble')
  await click('#cut-add')
  await ready()

  const saved=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('itsademo.studio.v1')).entries[0])
  const track=async()=> (await saved()).subtitles
  const draft=(await saved()).versions[0].draft
  const {starts,end}=report.sceneTiming
  assert.equal(starts.length,3)
  assert.ok(starts[0]===0 && starts[1]>0 && starts[2]>starts[1] && starts[2]<end)
  assert.equal(end,(await saved()).assembly[0].last+1)
  assert.ok(!JSON.stringify(report).includes(draft.scenes[0].line))
  const expected=sceneLines(report,draft)
  assert.deepEqual(expected.map(c=>c.text),draft.scenes.map(s=>s.line))
  await page.fill('#cut-title','Create a project in Forma')
  await click('#cap-tab')
  await page.waitForSelector('#cap-use:visible')
  await click('#cap-preview summary')
  assert.equal(await page.locator('#cap-lines li').count(),3)
  assert.ok((await page.innerText('#cap-lines')).includes(draft.scenes[0].line))
  assert.equal(await track(),undefined)
  await page.screenshot({path:join(dir,'suggestions.png')})
  await page.setViewportSize({width:390,height:844})
  assert.ok(await page.locator('#assembly').evaluate(el=>el.scrollWidth<=el.clientWidth))
  await page.setViewportSize({width:1360,height:960})
  await page.selectOption('#seq-speed','2')
  await page.fill('#cut-frame','10')
  await page.press('#cut-frame','Tab')
  await click('#seq-freeze')
  await click('#cap-use')
  assert.equal((await track()).cues[1].start,Math.ceil(starts[1]/2)+60)
  await click('#cut-undo')
  assert.equal(await track(),undefined)
  await click('#cut-undo')
  await ready()
  await click('#cut-undo')
  await ready()
  await click('#cap-use')
  assert.deepEqual((await track()).cues,expected)
  await page.fill('#cap-text','Keep my edit.')
  await click('#cap-burn')
  await click('#cap-list button:nth-child(2)')
  await click('#cap-remove')
  assert.equal(await page.innerText('#cap-use'),'Add 1 scene caption')
  await click('#cap-use')
  assert.equal((await track()).burn,false)
  assert.deepEqual((await track()).cues,[{...expected[0],text:'Keep my edit.'},...expected.slice(1)])
  await click('#cap-list button:first-child')
  await page.fill('#cap-text',expected[0].text)
  await click('#cap-burn')
  await page.reload()
  await click('#assemble')
  await ready()
  await click('#cap-tab')
  assert.deepEqual((await track()).cues,expected)
  await page.waitForSelector('#cap-stage:visible')
  await page.waitForSelector('.seq-tile canvas[data-loaded=yes]')
  await page.waitForFunction(()=>!document.querySelector('#cut-video').seeking)
  await page.locator('#assembly').evaluate(el=>el.scrollTop=0)
  await page.screenshot({path:join(dir,'editor.png')})
  for (const format of ['srt','vtt']) {
    const file=await save('#cap-'+format,'Forma.'+format)
    assert.deepEqual(readSubtitles(await readFile(file,'utf8')),expected)
  }
  await click('#cut-render')
  await result('Assembly saved')
  const file=await save('#get-movie','Forma.mp4')
  const out=JSON.parse(await readFile(await save('#get-report','Forma.run.json'),'utf8'))
  assert.equal(await hashFile(file),out.output.sha256)
  assert.deepEqual(out.captions.cues,expected)
  await click('#inspect-run')
  await page.waitForSelector('#approve:enabled')
  assert.deepEqual(errors,[])
  console.log(file,out.output.seconds+'s',expected)
} finally {
  await browser?.close()
  server.close()
}
